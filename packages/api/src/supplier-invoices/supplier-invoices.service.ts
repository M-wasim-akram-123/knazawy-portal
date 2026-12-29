import {
  canEnterSupplierInvoice,
  canPostSupplierInvoice,
  matchSupplierInvoice,
  type Actor,
  type InvoiceMatch,
  type ReceiptToInvoiceRecord,
  type SupplierInvoiceRecord,
} from '@knazawy/shared';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type SupplierInvoiceStatus } from '@prisma/client';

import { AuditService } from '../audit/audit.service';
import { assertCan } from '../auth/permissions';
import { requireBranch } from '../common/branch';
import { formatIsoDate, parseIsoDate } from '../common/date';
import { parseNonNegativeDecimal } from '../common/decimal';
import { lockRow } from '../common/row-lock';
import { PrismaService } from '../prisma/prisma.service';

import type { CreateSupplierInvoiceDto } from './supplier-invoices.dto';

const receiptInclude = {
  supplier: { select: { name: true } },
  purchase: { include: { lines: true } },
  lines: { include: { item: true, purchaseLine: true }, orderBy: { id: 'asc' as const } },
} satisfies Prisma.GoodsReceiptInclude;

const invoiceInclude = {
  supplier: { select: { name: true } },
  purchase: { include: { lines: true } },
  receipt: { select: { number: true } },
  enteredBy: { select: { name: true } },
  approvedBy: { select: { name: true } },
  postedBy: { select: { name: true } },
  lines: {
    include: { item: true, receiptLine: { include: { purchaseLine: true } } },
    orderBy: { id: 'asc' as const },
  },
} satisfies Prisma.SupplierInvoiceInclude;

type ReceiptRow = Prisma.GoodsReceiptGetPayload<{ include: typeof receiptInclude }>;
type InvoiceRow = Prisma.SupplierInvoiceGetPayload<{ include: typeof invoiceInclude }>;

@Injectable()
export class SupplierInvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: Actor): Promise<SupplierInvoiceRecord[]> {
    assertCan(actor, 'purchases', 'R', 'view supplier invoices');
    const rows = await this.prisma.supplierInvoice.findMany({
      where: { organisationId: actor.organisationId, branchId: requireBranch(actor) },
      include: invoiceInclude,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toInvoice);
  }

  /** Goods received on an order with no invoice entered yet. */
  async waiting(actor: Actor): Promise<ReceiptToInvoiceRecord[]> {
    assertCan(actor, 'purchases', 'R', 'view supplier invoices');
    const rows = await this.prisma.goodsReceipt.findMany({
      where: {
        organisationId: actor.organisationId,
        purchase: { branchId: requireBranch(actor) },
        payable: null,
        invoices: { none: { status: { not: 'CANCELLED' } } },
        lines: { some: { quantity: { gt: 0 } } },
      },
      include: receiptInclude,
      orderBy: { receivedOn: 'asc' },
    });
    return rows.map(toWaiting);
  }

  async create(actor: Actor, input: CreateSupplierInvoiceDto): Promise<SupplierInvoiceRecord> {
    if (!canEnterSupplierInvoice(actor.role)) {
      throw new ForbiddenException('You cannot enter supplier invoices.');
    }
    const invoiceNumber = input.invoiceNumber.trim();
    if (!invoiceNumber) throw new BadRequestException("Enter the supplier's invoice number.");
    const invoiceDate = parseIsoDate(input.invoiceDate);
    const discount = money(input.discount, 'Enter the discount as zero or more, in SAR.');
    const vat = money(input.vat, 'Enter the VAT as zero or more, in SAR.');

    return this.prisma.$transaction(async (tx) => {
      await lockRow(tx, 'goods_receipts', input.receiptId);
      const receipt = await tx.goodsReceipt.findFirst({
        where: {
          id: input.receiptId,
          organisationId: actor.organisationId,
          purchase: { branchId: requireBranch(actor) },
        },
        include: { ...receiptInclude, payable: true, invoices: true },
      });
      if (!receipt?.purchase) throw new NotFoundException('Those goods received were not found.');
      if (receipt.payable || receipt.invoices.some((row) => row.status !== 'CANCELLED')) {
        throw new BadRequestException(`${receipt.number} already has an invoice.`);
      }
      // Two receipts from one supplier must not both use the same invoice number.
      await lockRow(tx, 'suppliers', receipt.supplierId);
      const used = await tx.supplierInvoice.findFirst({
        where: {
          organisationId: actor.organisationId,
          supplierId: receipt.supplierId,
          invoiceNumber: { equals: invoiceNumber, mode: 'insensitive' },
          status: { not: 'CANCELLED' },
        },
      });
      if (used) throw new BadRequestException('That invoice number is already entered.');

      const lines = receipt.lines
        .filter((line) => line.quantity.gt(0))
        .map((line) => {
          const typed = input.lines.filter((entry) => entry.receiptLineId === line.id);
          if (typed.length !== 1) {
            throw new BadRequestException(`Enter ${line.item.name} as the invoice shows it.`);
          }
          const quantity = parseNonNegativeDecimal(typed[0]!.quantity, 'Enter the quantity.');
          const unitPrice = money(typed[0]!.unitPrice, 'Enter the price in SAR.');
          if (quantity.decimalPlaces() > 3) {
            throw new BadRequestException('A quantity has up to 3 decimals.');
          }
          return { receiptLineId: line.id, itemId: line.itemId, quantity, unitPrice };
        });
      if (lines.length !== input.lines.length) {
        throw new BadRequestException('Choose lines from these goods received.');
      }
      const subtotal = lines.reduce(
        (sum, line) => sum.plus(line.quantity.mul(line.unitPrice).toDecimalPlaces(2)),
        new Prisma.Decimal(0),
      );
      if (discount.gt(subtotal)) {
        throw new BadRequestException('The discount is larger than the invoice.');
      }
      const total = subtotal.minus(discount).plus(vat);
      if (total.lte(0)) throw new BadRequestException('The invoice comes to nothing.');

      const row = await tx.supplierInvoice.create({
        data: {
          organisationId: actor.organisationId,
          branchId: receipt.purchase.branchId,
          supplierId: receipt.supplierId,
          purchaseId: receipt.purchase.id,
          receiptId: receipt.id,
          invoiceNumber,
          invoiceDate,
          discount,
          vat,
          total,
          enteredById: actor.id,
          lines: { create: lines },
        },
        include: invoiceInclude,
      });
      return this.record(tx, actor, row, 'create');
    });
  }

  /** A mismatch can be approved, but only with a reason that stays on the invoice. */
  async approve(actor: Actor, id: string, note?: string): Promise<SupplierInvoiceRecord> {
    assertCanPost(actor);
    return this.change(actor, id, ['ENTERED'], 'approve', async (existing) => {
      if (existing.enteredById === actor.id) {
        throw new ForbiddenException('Someone else must approve what you entered.');
      }
      const reason = note?.trim() || null;
      if (!matchOf(existing).matches && !reason) {
        throw new BadRequestException(
          'This invoice does not match the order and goods received. Say why it is accepted.',
        );
      }
      return {
        status: 'APPROVED',
        approvedById: actor.id,
        approvedAt: new Date(),
        decisionNote: reason,
      };
    });
  }

  /** Posting makes it owed to the supplier. After that it is never edited or removed. */
  async post(actor: Actor, id: string): Promise<SupplierInvoiceRecord> {
    assertCanPost(actor);
    return this.change(actor, id, ['APPROVED'], 'post', async (existing, tx) => {
      await tx.supplierPayable.create({
        data: {
          organisationId: existing.organisationId,
          supplierId: existing.supplierId,
          receiptId: existing.receiptId,
          amount: existing.total,
        },
      });
      return { status: 'POSTED', postedById: actor.id, postedAt: new Date() };
    });
  }

  async cancel(actor: Actor, id: string, note?: string): Promise<SupplierInvoiceRecord> {
    if (!canEnterSupplierInvoice(actor.role)) {
      throw new ForbiddenException('You cannot cancel supplier invoices.');
    }
    const reason = note?.trim();
    if (!reason) throw new BadRequestException('Say why the invoice is cancelled.');
    return this.change(actor, id, ['ENTERED', 'APPROVED'], 'cancel', async (existing) => {
      if (existing.enteredById !== actor.id && !canPostSupplierInvoice(actor.role)) {
        throw new ForbiddenException('Only the person who entered it, or an approver, can cancel.');
      }
      return { status: 'CANCELLED', decisionNote: reason };
    });
  }

  private async change(
    actor: Actor,
    id: string,
    allowed: readonly SupplierInvoiceStatus[],
    action: string,
    next: (
      existing: InvoiceRow,
      tx: Prisma.TransactionClient,
    ) => Promise<Prisma.SupplierInvoiceUncheckedUpdateInput>,
  ): Promise<SupplierInvoiceRecord> {
    return this.prisma.$transaction(async (tx) => {
      await lockRow(tx, 'supplier_invoices', id);
      const existing = await tx.supplierInvoice.findFirst({
        where: { id, organisationId: actor.organisationId, branchId: requireBranch(actor) },
        include: invoiceInclude,
      });
      if (!existing) throw new NotFoundException('That invoice was not found.');
      if (!allowed.includes(existing.status)) {
        throw new BadRequestException(
          existing.status === 'POSTED'
            ? 'A posted invoice cannot be changed.'
            : 'This invoice has already moved on. Reload it.',
        );
      }
      const data = await next(existing, tx);
      const row = await tx.supplierInvoice.update({ where: { id }, data, include: invoiceInclude });
      return this.record(tx, actor, row, action, existing);
    });
  }

  private async record(
    tx: Prisma.TransactionClient,
    actor: Actor,
    row: InvoiceRow,
    action: string,
    before?: InvoiceRow,
  ): Promise<SupplierInvoiceRecord> {
    const after = toInvoice(row);
    await this.audit.record(tx, {
      userId: actor.id,
      entity: 'SupplierInvoice',
      entityId: row.id,
      action,
      ...(before ? { before: toInvoice(before) } : {}),
      after,
    });
    return after;
  }
}

function assertCanPost(actor: Actor): void {
  if (!canPostSupplierInvoice(actor.role)) {
    throw new ForbiddenException('You cannot approve or post supplier invoices.');
  }
}

function money(value: string, message: string): Prisma.Decimal {
  const amount = parseNonNegativeDecimal(value, message);
  if (amount.decimalPlaces() > 2) throw new BadRequestException(message);
  return amount;
}

function orderSubtotal(
  lines: ReadonlyArray<{ quantity: Prisma.Decimal; unitPrice: Prisma.Decimal }>,
): string {
  return lines
    .reduce(
      (sum, line) => sum.plus(line.quantity.mul(line.unitPrice).toDecimalPlaces(2)),
      new Prisma.Decimal(0),
    )
    .toFixed(2);
}

function toWaiting(row: ReceiptRow): ReceiptToInvoiceRecord {
  const purchase = row.purchase!;
  return {
    receiptId: row.id,
    receiptNumber: row.number,
    receivedOn: formatIsoDate(row.receivedOn),
    purchaseNumber: purchase.number,
    supplierName: row.supplier.name,
    vatPercent: purchase.vatPercent.toFixed(2),
    orderSubtotal: orderSubtotal(purchase.lines),
    orderDiscount: purchase.discount.toFixed(2),
    lines: row.lines
      .filter((line) => line.quantity.gt(0))
      .map((line) => ({
        receiptLineId: line.id,
        itemCode: line.item.code,
        itemName: line.item.name,
        purchaseUnit: line.item.purchaseUnit,
        orderedQuantity: line.purchaseLine?.quantity.toFixed() ?? '0',
        receivedQuantity: line.quantity.toFixed(),
        orderPrice: line.purchaseLine?.unitPrice.toFixed(2) ?? '0.00',
      })),
  };
}

export function matchOf(
  row: Pick<InvoiceRow, 'purchase' | 'lines' | 'discount' | 'vat'>,
): InvoiceMatch {
  const match = matchSupplierInvoice({
    lines: row.lines.map((line) => ({
      key: line.id,
      orderedQuantity: line.receiptLine.purchaseLine?.quantity.toFixed() ?? '0',
      receivedQuantity: line.receiptLine.quantity.toFixed(),
      invoicedQuantity: line.quantity.toFixed(),
      orderPrice: line.receiptLine.purchaseLine?.unitPrice.toFixed(2) ?? '0.00',
      invoicePrice: line.unitPrice.toFixed(2),
    })),
    orderSubtotal: orderSubtotal(row.purchase.lines),
    orderDiscount: row.purchase.discount.toFixed(2),
    vatPercent: row.purchase.vatPercent.toFixed(2),
    discount: row.discount.toFixed(2),
    vat: row.vat.toFixed(2),
  });
  if (!match) throw new BadRequestException('An amount on this invoice is not valid.');
  return match;
}

function toInvoice(row: InvoiceRow): SupplierInvoiceRecord {
  const { lines: matched, ...match } = matchOf(row);
  return {
    id: row.id,
    invoiceNumber: row.invoiceNumber,
    invoiceDate: formatIsoDate(row.invoiceDate),
    supplierName: row.supplier.name,
    purchaseNumber: row.purchase.number,
    receiptNumber: row.receipt.number,
    status: row.status,
    discount: row.discount.toFixed(2),
    vat: row.vat.toFixed(2),
    match,
    lines: row.lines.map((line, index) => ({
      ...matched[index]!,
      itemCode: line.item.code,
      itemName: line.item.name,
      purchaseUnit: line.item.purchaseUnit,
      orderedQuantity: line.receiptLine.purchaseLine?.quantity.toFixed() ?? '0',
      receivedQuantity: line.receiptLine.quantity.toFixed(),
      invoicedQuantity: line.quantity.toFixed(),
      orderPrice: line.receiptLine.purchaseLine?.unitPrice.toFixed(2) ?? '0.00',
      invoicePrice: line.unitPrice.toFixed(2),
    })),
    enteredById: row.enteredById,
    enteredByName: row.enteredBy.name,
    approvedByName: row.approvedBy?.name ?? null,
    approvedAt: row.approvedAt?.toISOString() ?? null,
    decisionNote: row.decisionNote,
    postedByName: row.postedBy?.name ?? null,
    postedAt: row.postedAt?.toISOString() ?? null,
  };
}
