import {
  approvalError,
  canBeApprover,
  canSetApprovalLevels,
  isPercent,
  nextApprovalStep,
  purchaseTotals,
  type Actor,
  type ApprovalLevelRecord,
  type PurchaseRecord,
} from '@knazawy/shared';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { AuditService } from '../audit/audit.service';
import { assertCan } from '../auth/permissions';
import { requireBranch } from '../common/branch';
import { formatIsoDate, parseIsoDate } from '../common/date';
import { parseNonNegativeDecimal, parsePositiveDecimal } from '../common/decimal';
import { nextDocumentNumber } from '../common/document-number';
import { rethrowUnique } from '../common/prisma-error';
import { PrismaService } from '../prisma/prisma.service';

import type {
  CreateApprovalLevelDto,
  CreatePurchaseDto,
  PurchaseLineDto,
  UpdateApprovalLevelDto,
  UpdatePurchaseDto,
} from './purchases.dto';

const purchaseInclude = {
  supplier: true,
  requestedBy: { select: { name: true } },
  orderedBy: { select: { name: true } },
  lines: { include: { item: true }, orderBy: { id: 'asc' as const } },
  approvals: { include: { approvedBy: true }, orderBy: { levelNumber: 'asc' as const } },
} satisfies Prisma.PurchaseInclude;

type PurchaseRow = Prisma.PurchaseGetPayload<{ include: typeof purchaseInclude }>;

@Injectable()
export class PurchasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: Actor): Promise<PurchaseRecord[]> {
    assertCan(actor, 'purchases', 'R', 'view purchases');
    const rows = await this.prisma.purchase.findMany({
      where: { organisationId: actor.organisationId, branchId: requireBranch(actor) },
      include: purchaseInclude,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toPurchase);
  }

  async get(actor: Actor, id: string): Promise<PurchaseRecord> {
    assertCan(actor, 'purchases', 'R', 'view purchases');
    return toPurchase(await this.requirePurchase(actor, id));
  }

  async create(actor: Actor, input: CreatePurchaseDto): Promise<PurchaseRecord> {
    assertCan(actor, 'purchases', 'C', 'add purchases');
    const branchId = requireBranch(actor);
    const orderedOn = parseIsoDate(input.orderedOn);
    await this.requireSupplier(actor.organisationId, input.supplierId);
    const lines = await this.pricedLines(actor.organisationId, input.lines);
    const discount = parseMoney(input.discount ?? '0');
    const vatPercent = parsePercent(input.vatPercent ?? '15');
    assertTotals(lines, discount, vatPercent);

    const created = await this.prisma.$transaction(async (tx) => {
      const number = await nextDocumentNumber(tx, actor.organisationId, 'PURCHASE');
      const requestNumber = await nextDocumentNumber(tx, actor.organisationId, 'PURCHASE_REQUEST');
      const purchase = await tx.purchase.create({
        data: {
          organisationId: actor.organisationId,
          branchId,
          number,
          supplierId: input.supplierId,
          orderMethod: input.orderMethod ?? 'PRINT_OUT',
          orderedOn,
          requestNumber,
          requestedById: actor.id,
          department: input.department?.trim() || null,
          discount,
          vatPercent,
          lines: { create: lines },
        },
        include: purchaseInclude,
      });
      await this.audit.record(tx, {
        userId: actor.id,
        entity: 'Purchase',
        entityId: purchase.id,
        action: 'create',
        after: toPurchase(purchase),
      });
      return purchase;
    });
    return toPurchase(created);
  }

  async update(actor: Actor, id: string, input: UpdatePurchaseDto): Promise<PurchaseRecord> {
    assertCan(actor, 'purchases', 'U', 'change purchases');
    if (input.supplierId !== undefined) {
      await this.requireSupplier(actor.organisationId, input.supplierId);
    }
    const data = {
      ...(input.supplierId === undefined ? {} : { supplierId: input.supplierId }),
      ...(input.orderedOn === undefined ? {} : { orderedOn: parseIsoDate(input.orderedOn) }),
      ...(input.orderMethod === undefined ? {} : { orderMethod: input.orderMethod }),
      ...(input.department === undefined ? {} : { department: input.department.trim() || null }),
      ...(input.discount === undefined ? {} : { discount: parseMoney(input.discount) }),
      ...(input.vatPercent === undefined ? {} : { vatPercent: parsePercent(input.vatPercent) }),
    };
    return this.changeDraft(actor, id, 'update', async (tx) => {
      await tx.purchase.update({ where: { id }, data });
    });
  }

  async addLine(actor: Actor, id: string, input: PurchaseLineDto): Promise<PurchaseRecord> {
    assertCan(actor, 'purchases', 'U', 'change purchases');
    const [line] = await this.pricedLines(actor.organisationId, [input]);
    if (!line) throw new BadRequestException('Choose an item that exists.');
    return this.changeDraft(actor, id, 'add-line', async (tx) => {
      await tx.purchaseLine.create({ data: { purchaseId: id, ...line } });
    });
  }

  async removeLine(actor: Actor, id: string, lineId: string): Promise<PurchaseRecord> {
    assertCan(actor, 'purchases', 'U', 'change purchases');
    return this.changeDraft(actor, id, 'remove-line', async (tx, existing) => {
      if (!existing.lines.some((line) => line.id === lineId)) {
        throw new NotFoundException('That line was not found.');
      }
      if (existing.lines.length === 1) {
        throw new BadRequestException('A purchase needs at least one item. Cancel it instead.');
      }
      await tx.purchaseLine.delete({ where: { id: lineId } });
    });
  }

  /**
   * Changes a draft. Whoever approved it approved something else, so every approval is taken
   * back; the audit trail keeps who had approved.
   */
  private async changeDraft(
    actor: Actor,
    id: string,
    action: string,
    change: (tx: Prisma.TransactionClient, existing: PurchaseRow) => Promise<void>,
  ): Promise<PurchaseRecord> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await this.lockPurchase(tx, actor, id);
      if (existing.status !== 'DRAFT') {
        throw new BadRequestException('Only a draft purchase can be changed.');
      }
      await change(tx, existing);
      await tx.purchaseApproval.deleteMany({ where: { purchaseId: id } });
      const purchase = await tx.purchase.findUniqueOrThrow({
        where: { id },
        include: purchaseInclude,
      });
      assertTotals(purchase.lines, purchase.discount, purchase.vatPercent);
      await this.audit.record(tx, {
        userId: actor.id,
        entity: 'Purchase',
        entityId: id,
        action,
        before: toPurchase(existing),
        after: toPurchase(purchase),
      });
      return purchase;
    });
    return toPurchase(updated);
  }

  async listApprovalLevels(actor: Actor, includeArchived: boolean): Promise<ApprovalLevelRecord[]> {
    assertCan(actor, 'purchases', 'R', 'view approval levels');
    const rows = await this.prisma.approvalLevel.findMany({
      where: {
        organisationId: actor.organisationId,
        documentType: 'PR',
        ...(includeArchived ? {} : { active: true }),
      },
      orderBy: { levelNumber: 'asc' },
    });
    return rows.map(toApprovalLevel);
  }

  async createApprovalLevel(
    actor: Actor,
    input: CreateApprovalLevelDto,
  ): Promise<ApprovalLevelRecord> {
    assertCanSetLevels(actor);
    const approver = await this.approverFor(actor.organisationId, input.approverId);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.approvalLevel.create({
          data: {
            organisationId: actor.organisationId,
            documentType: (input.documentType ?? 'PR').trim().toUpperCase(),
            levelNumber: input.levelNumber,
            title: requiredText(input.title, 'Enter a title.'),
            approverName: requiredText(input.approverName, 'Enter who approves.'),
            approverId: approver,
          },
        });
        const record = toApprovalLevel(created);
        await this.audit.record(tx, {
          userId: actor.id,
          entity: 'ApprovalLevel',
          entityId: created.id,
          action: 'create',
          after: record,
        });
        return record;
      });
    } catch (error) {
      rethrowUnique(error, 'That approval level number is already configured.');
    }
  }

  async updateApprovalLevel(
    actor: Actor,
    id: string,
    input: UpdateApprovalLevelDto,
  ): Promise<ApprovalLevelRecord> {
    assertCanSetLevels(actor);
    const existing = await this.prisma.approvalLevel.findFirst({
      where: { id, organisationId: actor.organisationId },
    });
    if (!existing) throw new NotFoundException('That approval level was not found.');
    const approver =
      input.approverId === undefined
        ? undefined
        : await this.approverFor(actor.organisationId, input.approverId);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const updated = await tx.approvalLevel.update({
          where: { id: existing.id },
          data: {
            ...(input.levelNumber === undefined ? {} : { levelNumber: input.levelNumber }),
            ...(input.title === undefined
              ? {}
              : { title: requiredText(input.title, 'Enter a title.') }),
            ...(input.approverName === undefined
              ? {}
              : { approverName: requiredText(input.approverName, 'Enter who approves.') }),
            ...(approver === undefined ? {} : { approverId: approver }),
            ...(input.active === undefined ? {} : { active: input.active }),
          },
        });
        const record = toApprovalLevel(updated);
        await this.audit.record(tx, {
          userId: actor.id,
          entity: 'ApprovalLevel',
          entityId: updated.id,
          action: 'update',
          before: toApprovalLevel(existing),
          after: record,
        });
        return record;
      });
    } catch (error) {
      rethrowUnique(error, 'That approval level number is already configured.');
    }
  }

  async approve(actor: Actor, id: string): Promise<PurchaseRecord> {
    assertCan(actor, 'purchases', 'R', 'approve purchases');
    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await this.lockPurchase(tx, actor, id);
      if (existing.status !== 'DRAFT') {
        throw new BadRequestException('Only a draft purchase can be approved.');
      }
      const step = nextApprovalStep(
        await activeLevels(tx, actor.organisationId),
        existing.approvals,
      );
      if (!step) throw new BadRequestException('All approval levels are already completed.');
      const problem = approvalError({
        step,
        done: existing.approvals,
        requestedById: existing.requestedById,
        actor,
      });
      if (problem) throw new ForbiddenException(problem);
      await tx.purchaseApproval.create({
        data: {
          purchaseId: existing.id,
          levelNumber: step.levelNumber,
          title: step.title,
          approverName: step.approverName,
          approvedById: actor.id,
        },
      });
      const purchase = await tx.purchase.findUniqueOrThrow({
        where: { id: existing.id },
        include: purchaseInclude,
      });
      await this.audit.record(tx, {
        userId: actor.id,
        entity: 'Purchase',
        entityId: purchase.id,
        action: `approve-level-${step.levelNumber}`,
        after: toPurchase(purchase),
      });
      return purchase;
    });
    return toPurchase(updated);
  }

  async send(actor: Actor, id: string): Promise<PurchaseRecord> {
    assertCan(actor, 'purchases', 'U', 'send purchases');
    return this.changeStatus(actor, id, 'SENT', 'send', async (tx, existing) => {
      if (existing.status !== 'DRAFT') {
        throw new BadRequestException('Only a draft purchase can be sent.');
      }
      const pending = nextApprovalStep(
        await activeLevels(tx, actor.organisationId),
        existing.approvals,
      );
      if (pending) {
        throw new BadRequestException(
          `Approval level ${pending.levelNumber} (${pending.title}) is required before sending.`,
        );
      }
    });
  }

  async cancel(actor: Actor, id: string): Promise<PurchaseRecord> {
    assertCan(actor, 'purchases', 'U', 'cancel purchases');
    return this.changeStatus(actor, id, 'CANCELLED', 'cancel', async (_tx, existing) => {
      if (existing.lines.some((line) => line.receivedQuantity.gt(0))) {
        throw new BadRequestException('Goods have already been received on this purchase.');
      }
      if (existing.status !== 'DRAFT' && existing.status !== 'SENT') {
        throw new BadRequestException('This purchase cannot be cancelled.');
      }
    });
  }

  private async changeStatus(
    actor: Actor,
    id: string,
    status: 'SENT' | 'CANCELLED',
    action: string,
    check: (tx: Prisma.TransactionClient, existing: PurchaseRow) => Promise<void>,
  ): Promise<PurchaseRecord> {
    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await this.lockPurchase(tx, actor, id);
      await check(tx, existing);
      const purchase = await tx.purchase.update({
        where: { id: existing.id },
        data: {
          status,
          ...(status === 'SENT' ? { orderedById: actor.id, orderedAt: new Date() } : {}),
        },
        include: purchaseInclude,
      });
      await this.audit.record(tx, {
        userId: actor.id,
        entity: 'Purchase',
        entityId: purchase.id,
        action,
        before: toPurchase(existing),
        after: toPurchase(purchase),
      });
      return purchase;
    });
    return toPurchase(updated);
  }

  /** Holds the purchase until the transaction ends, so approving, changing and sending take turns. */
  private async lockPurchase(
    tx: Prisma.TransactionClient,
    actor: Actor,
    id: string,
  ): Promise<PurchaseRow> {
    await tx.$queryRaw`SELECT "id" FROM "purchases" WHERE "id" = ${id} FOR UPDATE`;
    const purchase = await tx.purchase.findFirst({
      where: { id, organisationId: actor.organisationId, branchId: requireBranch(actor) },
      include: purchaseInclude,
    });
    if (!purchase) throw new NotFoundException('That purchase was not found.');
    return purchase;
  }

  /** The account named for a level, or null for none. It must be active Karam staff. */
  private async approverFor(
    organisationId: string,
    approverId: string | undefined,
  ): Promise<string | null> {
    if (!approverId) return null;
    const user = await this.prisma.user.findFirst({
      where: { id: approverId, organisationId, status: 'ACTIVE' },
      select: { id: true, role: true },
    });
    if (!user || !canBeApprover(user.role)) {
      throw new BadRequestException('Choose an active account that can open purchases.');
    }
    return user.id;
  }

  private async requirePurchase(actor: Actor, id: string): Promise<PurchaseRow> {
    const purchase = await this.prisma.purchase.findFirst({
      where: { id, organisationId: actor.organisationId, branchId: requireBranch(actor) },
      include: purchaseInclude,
    });
    if (!purchase) throw new NotFoundException('That purchase was not found.');
    return purchase;
  }

  private async requireSupplier(organisationId: string, supplierId: string): Promise<void> {
    const supplier = await this.prisma.supplier.findFirst({
      where: { id: supplierId, organisationId, active: true },
    });
    if (!supplier) throw new BadRequestException('Choose a supplier that exists.');
  }

  private async pricedLines(
    organisationId: string,
    lines: PurchaseLineDto[],
  ): Promise<Array<{ itemId: string; quantity: Prisma.Decimal; unitPrice: Prisma.Decimal }>> {
    const itemIds = [...new Set(lines.map((line) => line.itemId))];
    const items = await this.prisma.item.findMany({
      where: { organisationId, active: true, id: { in: itemIds } },
      select: { id: true },
    });
    if (items.length !== itemIds.length) {
      throw new BadRequestException('Choose an item that exists.');
    }
    return lines.map((line) => {
      const quantity = parsePositiveDecimal(line.quantity, 'Enter a quantity above zero.');
      const unitPrice = parseNonNegativeDecimal(line.unitPrice, 'Enter a price of zero or more.');
      if (quantity.decimalPlaces() > 3) {
        throw new BadRequestException('A quantity has up to 3 decimals.');
      }
      if (unitPrice.decimalPlaces() > 2) {
        throw new BadRequestException('A price has up to 2 decimals.');
      }
      return { itemId: line.itemId, quantity, unitPrice };
    });
  }
}

function assertCanSetLevels(actor: Actor): void {
  if (!canSetApprovalLevels(actor.role)) {
    throw new ForbiddenException('Only an administrator sets the approval levels.');
  }
}

function activeLevels(tx: Prisma.TransactionClient, organisationId: string) {
  return tx.approvalLevel.findMany({
    where: { organisationId, documentType: 'PR', active: true },
    orderBy: { levelNumber: 'asc' },
  });
}

function requiredText(value: string, message: string): string {
  const text = value.trim();
  if (!text) throw new BadRequestException(message);
  return text;
}

function parseMoney(value: string): Prisma.Decimal {
  const message = 'Enter the discount as zero or more, in SAR.';
  const amount = parseNonNegativeDecimal(value, message);
  if (amount.decimalPlaces() > 2) throw new BadRequestException(message);
  return amount;
}

function parsePercent(value: string): Prisma.Decimal {
  if (!isPercent(value)) throw new BadRequestException('VAT must be a percentage from 0 to 100.');
  return new Prisma.Decimal(value.trim());
}

function totalsFor(
  lines: ReadonlyArray<{ quantity: Prisma.Decimal; unitPrice: Prisma.Decimal }>,
  discount: Prisma.Decimal,
  vatPercent: Prisma.Decimal,
) {
  return purchaseTotals({
    lines: lines.map((line) => ({
      quantity: line.quantity.toFixed(),
      unitPrice: line.unitPrice.toFixed(),
    })),
    discount: discount.toFixed(),
    vatPercent: vatPercent.toFixed(),
  });
}

function assertTotals(
  lines: ReadonlyArray<{ quantity: Prisma.Decimal; unitPrice: Prisma.Decimal }>,
  discount: Prisma.Decimal,
  vatPercent: Prisma.Decimal,
): void {
  if (!totalsFor(lines, discount, vatPercent)) {
    throw new BadRequestException('The discount is larger than the order.');
  }
}

function toApprovalLevel(row: {
  id: string;
  levelNumber: number;
  title: string;
  approverName: string;
  approverId: string | null;
  documentType: string;
  active: boolean;
}): ApprovalLevelRecord {
  return {
    id: row.id,
    levelNumber: row.levelNumber,
    title: row.title,
    approverName: row.approverName,
    approverId: row.approverId,
    documentType: row.documentType,
    active: row.active,
  };
}

function toPurchase(row: PurchaseRow): PurchaseRecord {
  return {
    id: row.id,
    number: row.number,
    supplierId: row.supplierId,
    supplierName: row.supplier.name,
    supplierEmail: row.supplier.email,
    supplierPhone: row.supplier.phone,
    supplierTaxNumber: row.supplier.taxNumber,
    requestNumber: row.requestNumber,
    department: row.department,
    requestedById: row.requestedById,
    requestedByName: row.requestedBy?.name ?? null,
    orderedByName: row.orderedBy?.name ?? null,
    orderedAt: row.orderedAt?.toISOString() ?? null,
    vatPercent: row.vatPercent.toFixed(2),
    totals: totalsFor(row.lines, row.discount, row.vatPercent) ?? {
      subtotal: '0.00',
      discount: '0.00',
      vat: '0.00',
      total: '0.00',
    },
    status: row.status,
    orderMethod: row.orderMethod,
    orderedOn: formatIsoDate(row.orderedOn),
    lines: row.lines.map((line) => ({
      id: line.id,
      itemId: line.itemId,
      itemName: line.item.name,
      purchaseUnit: line.item.purchaseUnit,
      baseUnit: line.item.baseUnit,
      quantity: line.quantity.toString(),
      unitPrice: line.unitPrice.toString(),
      receivedQuantity: line.receivedQuantity.toString(),
    })),
    approvals: row.approvals.map((a) => ({
      id: a.id,
      levelNumber: a.levelNumber,
      title: a.title,
      approverName: a.approverName,
      approvedById: a.approvedById,
      approvedByName: a.approvedBy.name,
      approvedAt: a.approvedAt.toISOString(),
    })),
  };
}
