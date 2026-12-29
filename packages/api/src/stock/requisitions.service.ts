import {
  can,
  canRequestStock,
  stockApprovalError,
  type Actor,
  type RequisitionRecord,
} from '@knazawy/shared';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type RequisitionStatus } from '@prisma/client';

import { AuditService } from '../audit/audit.service';
import { assertCan } from '../auth/permissions';
import { requireBranch } from '../common/branch';
import { formatIsoDate, parseIsoDate } from '../common/date';
import { parseNonNegativeDecimal } from '../common/decimal';
import { knownDepartments, requireDepartment } from '../common/department';
import { nextDocumentNumber } from '../common/document-number';
import { lockRow } from '../common/row-lock';
import { PrismaService } from '../prisma/prisma.service';

import type {
  CreateRequisitionDto,
  DecideRequisitionDto,
  IssueRequisitionDto,
  RequisitionQuantityDto,
} from './requisitions.dto';
import { StockAlertsService } from './stock-alerts.service';
import { readItemLines, takeStock } from './stock-out';

const include = {
  requestedBy: { select: { name: true } },
  decidedBy: { select: { name: true } },
  lines: { include: { item: true }, orderBy: { id: 'asc' as const } },
  issues: { select: { number: true, issuedOn: true }, orderBy: { createdAt: 'asc' as const } },
} satisfies Prisma.RequisitionInclude;

type Row = Prisma.RequisitionGetPayload<{ include: typeof include }>;

@Injectable()
export class RequisitionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly alerts: StockAlertsService,
  ) {}

  async list(actor: Actor): Promise<RequisitionRecord[]> {
    assertCanRequest(actor);
    const rows = await this.prisma.requisition.findMany({
      where: {
        organisationId: actor.organisationId,
        branchId: requireBranch(actor),
        // The store and managers see every request; a chef sees the ones they made.
        ...(can(actor.role, 'stock', 'R') ? {} : { requestedById: actor.id }),
      },
      include,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toRequisition);
  }

  async departments(actor: Actor): Promise<string[]> {
    if (!can(actor.role, 'purchases', 'R')) assertCanRequest(actor);
    return knownDepartments(this.prisma, requireBranch(actor));
  }

  async create(actor: Actor, input: CreateRequisitionDto): Promise<RequisitionRecord> {
    assertCanRequest(actor);
    const branchId = requireBranch(actor);
    const requestedOn = parseIsoDate(input.requestedOn);
    return this.prisma.$transaction(async (tx) => {
      const lines = await readItemLines(tx, actor.organisationId, input.lines);
      const row = await tx.requisition.create({
        data: {
          organisationId: actor.organisationId,
          branchId,
          number: await nextDocumentNumber(tx, actor.organisationId, 'REQUISITION'),
          department: await requireDepartment(tx, branchId, input.department),
          requestedOn,
          note: input.note?.trim() || null,
          requestedById: actor.id,
          lines: {
            create: lines.map((line) => ({
              itemId: line.item.id,
              quantity: line.quantity,
              unitCode: line.unitCode,
              requestedBase: line.quantityBase,
            })),
          },
        },
        include,
      });
      return this.record(tx, actor, row, 'create');
    });
  }

  async decide(actor: Actor, id: string, input: DecideRequisitionDto): Promise<RequisitionRecord> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await this.load(tx, actor, id, ['SUBMITTED']);
      const problem = stockApprovalError(actor, existing.requestedById);
      if (problem) throw new ForbiddenException(problem);
      const note = input.note?.trim() || null;
      if (!input.approve && !note) throw new BadRequestException('Say why it is rejected.');

      if (input.approve) {
        const quantities = readQuantities(existing, input.lines ?? []);
        let approved = new Prisma.Decimal(0);
        for (const line of existing.lines) {
          const quantity = quantities.get(line.id) ?? line.requestedBase;
          if (quantity.gt(line.requestedBase)) {
            throw new BadRequestException(`Approve at most what was asked for ${line.item.name}.`);
          }
          approved = approved.plus(quantity);
          await tx.requisitionLine.update({
            where: { id: line.id },
            data: { approvedBase: quantity },
          });
        }
        if (approved.isZero()) throw new BadRequestException('Approve something, or reject it.');
      }
      const row = await tx.requisition.update({
        where: { id },
        data: {
          status: input.approve ? 'APPROVED' : 'REJECTED',
          decidedById: actor.id,
          decidedAt: new Date(),
          decisionNote: note,
        },
        include,
      });
      return this.record(tx, actor, row, input.approve ? 'approve' : 'reject', existing);
    });
  }

  /** Withdraws a request, or stops waiting for the rest of a part-issued one. */
  async cancel(actor: Actor, id: string): Promise<RequisitionRecord> {
    assertCanRequest(actor);
    return this.prisma.$transaction(async (tx) => {
      const existing = await this.load(tx, actor, id, ['SUBMITTED', 'APPROVED', 'PART_ISSUED']);
      if (existing.requestedById !== actor.id && !can(actor.role, 'stock', 'A')) {
        throw new ForbiddenException('Only the person who asked, or a manager, can cancel it.');
      }
      const row = await tx.requisition.update({
        where: { id },
        data: { status: 'CANCELLED' },
        include,
      });
      return this.record(tx, actor, row, 'cancel', existing);
    });
  }

  /** Hands goods over against an approved request. What is left can be issued later. */
  async issue(actor: Actor, id: string, input: IssueRequisitionDto): Promise<RequisitionRecord> {
    assertCan(actor, 'stock', 'C', 'issue stock');
    const issuedOn = parseIsoDate(input.issuedOn);
    const receivedByName = input.receivedByName.trim();
    if (!receivedByName) throw new BadRequestException('Enter who received the goods.');
    return this.prisma.$transaction(async (tx) => {
      const existing = await this.load(tx, actor, id, ['APPROVED', 'PART_ISSUED']);
      const location = await tx.stockLocation.findFirst({
        where: {
          id: input.locationId,
          organisationId: actor.organisationId,
          branchId: existing.branchId,
          active: true,
        },
      });
      if (!location) throw new BadRequestException('Choose an open location.');

      const quantities = readQuantities(existing, input.lines);
      const issuing = existing.lines.filter((line) => quantities.get(line.id)?.gt(0));
      if (issuing.length === 0) throw new BadRequestException('Enter a quantity above zero.');

      const issue = await tx.stockIssue.create({
        data: {
          organisationId: actor.organisationId,
          number: await nextDocumentNumber(tx, actor.organisationId, 'STOCK_ISSUE'),
          locationId: location.id,
          issuedOn,
          reason: 'KITCHEN_USE',
          department: existing.department,
          requisitionId: existing.id,
          issuedById: actor.id,
          receivedByName,
        },
      });
      const before = await this.alerts.levels(
        tx,
        actor.organisationId,
        existing.branchId,
        issuing.map((line) => line.itemId),
      );
      for (const line of issuing) {
        const quantity = quantities.get(line.id)!;
        const left = (line.approvedBase ?? new Prisma.Decimal(0)).minus(line.issuedBase);
        if (quantity.gt(left)) {
          throw new BadRequestException(
            `Only ${left.toString()} of ${line.item.name} is still approved.`,
          );
        }
        const issueLine = await tx.stockIssueLine.create({
          data: {
            issueId: issue.id,
            itemId: line.itemId,
            requisitionLineId: line.id,
            quantityBase: quantity,
            cost: 0,
          },
        });
        const { cost } = await takeStock(tx, {
          organisationId: actor.organisationId,
          item: line.item,
          location,
          quantity,
          movement: { type: 'ISSUE', issueId: issue.id, issueLineId: issueLine.id },
        });
        await tx.stockIssueLine.update({ where: { id: issueLine.id }, data: { cost } });
        await tx.requisitionLine.update({
          where: { id: line.id },
          data: { issuedBase: { increment: quantity } },
        });
      }
      await this.alerts.notifyCrossed(tx, {
        organisationId: actor.organisationId,
        branchId: existing.branchId,
        before,
      });

      const lines = await tx.requisitionLine.findMany({ where: { requisitionId: id } });
      const complete = lines.every((line) => line.issuedBase.gte(line.approvedBase ?? 0));
      const row = await tx.requisition.update({
        where: { id },
        data: { status: complete ? 'ISSUED' : 'PART_ISSUED' },
        include,
      });
      return this.record(tx, actor, row, 'issue', existing);
    });
  }

  private async load(
    tx: Prisma.TransactionClient,
    actor: Actor,
    id: string,
    allowed: readonly RequisitionStatus[],
  ): Promise<Row> {
    await lockRow(tx, 'requisitions', id);
    const row = await tx.requisition.findFirst({
      where: { id, organisationId: actor.organisationId, branchId: requireBranch(actor) },
      include,
    });
    if (!row) throw new NotFoundException('That request was not found.');
    if (!allowed.includes(row.status)) {
      throw new BadRequestException('This request has already moved on. Reload it.');
    }
    return row;
  }

  private async record(
    tx: Prisma.TransactionClient,
    actor: Actor,
    row: Row,
    action: string,
    before?: Row,
  ): Promise<RequisitionRecord> {
    const after = toRequisition(row);
    await this.audit.record(tx, {
      userId: actor.id,
      entity: 'Requisition',
      entityId: row.id,
      action,
      ...(before ? { before: toRequisition(before) } : {}),
      after,
    });
    return after;
  }
}

function assertCanRequest(actor: Actor): void {
  if (!canRequestStock(actor.role)) {
    throw new ForbiddenException('You cannot use store requests.');
  }
}

function readQuantities(
  row: Row,
  lines: readonly RequisitionQuantityDto[],
): Map<string, Prisma.Decimal> {
  const known = new Set(row.lines.map((line) => line.id));
  const quantities = new Map<string, Prisma.Decimal>();
  for (const line of lines) {
    if (!known.has(line.lineId) || quantities.has(line.lineId)) {
      throw new BadRequestException('Choose each line of this request once.');
    }
    const quantity = parseNonNegativeDecimal(line.quantity, 'Enter a quantity of zero or more.');
    if (quantity.decimalPlaces() > 4) {
      throw new BadRequestException('Enter the quantity with up to 4 decimal places.');
    }
    quantities.set(line.lineId, quantity);
  }
  return quantities;
}

function toRequisition(row: Row): RequisitionRecord {
  return {
    id: row.id,
    number: row.number,
    department: row.department,
    requestedOn: formatIsoDate(row.requestedOn),
    status: row.status,
    note: row.note,
    requestedById: row.requestedById,
    requestedByName: row.requestedBy.name,
    decidedByName: row.decidedBy?.name ?? null,
    decidedAt: row.decidedAt?.toISOString() ?? null,
    decisionNote: row.decisionNote,
    lines: row.lines.map((line) => ({
      id: line.id,
      itemId: line.itemId,
      itemCode: line.item.code,
      itemName: line.item.name,
      baseUnit: line.item.baseUnit,
      quantity: line.quantity.toString(),
      unitCode: line.unitCode,
      requestedBase: line.requestedBase.toString(),
      approvedBase: line.approvedBase?.toString() ?? null,
      issuedBase: line.issuedBase.toString(),
    })),
    issues: row.issues.map((issue) => ({
      number: issue.number,
      issuedOn: formatIsoDate(issue.issuedOn),
    })),
  };
}
