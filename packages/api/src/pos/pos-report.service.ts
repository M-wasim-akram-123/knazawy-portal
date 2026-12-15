import {
  riyadhDayRange,
  salesRangeError,
  summariseSales,
  todayInRiyadh,
  type Actor,
  type SalesReport,
} from '@knazawy/shared';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import { assertCan } from '../auth/permissions';
import { requireBranch } from '../common/branch';
import { PrismaService } from '../prisma/prisma.service';

/**
 * What an outlet's till sold over a range of Riyadh days: paid bills only, with the kitchen
 * ingredients those sales drew from stock. Read-only; anyone who can see the till can read it.
 */
@Injectable()
export class PosReportService {
  constructor(private readonly prisma: PrismaService) {}

  async report(
    actor: Actor,
    query: { outletId: string; from?: string; to?: string },
  ): Promise<SalesReport> {
    assertCan(actor, 'pos', 'R', 'view restaurant sales');
    const from = query.from ?? todayInRiyadh();
    const to = query.to ?? from;
    const problem = salesRangeError(from, to);
    if (problem) throw new BadRequestException(problem);

    const outlet = await this.prisma.outlet.findFirst({
      where: {
        id: query.outletId,
        organisationId: actor.organisationId,
        branchId: requireBranch(actor),
      },
      select: { id: true },
    });
    if (!outlet) throw new NotFoundException('That outlet was not found in this branch.');

    const { start, end } = riyadhDayRange(from, to);
    const bills = await this.prisma.posCheck.findMany({
      where: { outletId: outlet.id, status: 'SETTLED', settledAt: { gte: start, lt: end } },
      include: {
        table: { select: { name: true } },
        waiter: { select: { name: true } },
        lines: { where: { status: { not: 'VOIDED' } } },
        payments: true,
      },
      orderBy: { settledAt: 'asc' },
    });
    const lineIds = bills.flatMap((bill) => bill.lines.map((line) => line.id));
    const movements =
      lineIds.length === 0
        ? []
        : await this.prisma.stockMovement.findMany({
            where: { posCheckLineId: { in: lineIds } },
            include: { item: { select: { name: true, baseUnit: true } } },
          });

    return summariseSales({
      from,
      to,
      bills: bills.map((bill) => ({
        id: bill.id,
        number: bill.number,
        settledAt: (bill.settledAt ?? bill.updatedAt).toISOString(),
        total: bill.total.toFixed(2),
        vat: bill.vat.toFixed(2),
        discount: bill.discount.toFixed(2),
        covers: bill.covers,
        waiterName: bill.waiter?.name ?? null,
        tableName: bill.table?.name ?? null,
        lines: bill.lines.map((line) => ({
          name: line.name,
          category: line.category,
          quantity: line.quantity,
          amount: line.unitPrice.mul(line.quantity).toFixed(2),
          cost: line.cost ? line.cost.toFixed(2) : null,
        })),
        payments: bill.payments.map((payment) => ({
          tender: payment.tender,
          amount: payment.amount.toFixed(2),
        })),
      })),
      stock: movements.map((move) => ({
        itemId: move.itemId,
        itemName: move.item.name,
        baseUnit: move.item.baseUnit,
        quantity: move.quantityBase.toFixed(4),
        cost: move.quantityBase.mul(move.unitCost).toFixed(2),
      })),
    });
  }
}
