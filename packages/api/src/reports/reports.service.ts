import {
  canSeeStockReports,
  type Actor,
  type CountVarianceRow,
  type InventoryDashboardSummary,
  type IssueReportRow,
  type PurchaseReportRow,
  type ReceivingReportRow,
  type StockValuationRow,
  type TransferReportRow,
} from '@knazawy/shared';
import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { requireBranch } from '../common/branch';
import { formatIsoDate, parseIsoDate } from '../common/date';
import { PrismaService } from '../prisma/prisma.service';

export interface DateRangeFilter {
  from?: string;
  to?: string;
}

function assertCanSeeReports(actor: Actor, action: string): void {
  if (!canSeeStockReports(actor.role)) throw new ForbiddenException(`You cannot ${action}.`);
}

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  private dateRange(filter: DateRangeFilter): { gte?: Date; lte?: Date } | undefined {
    const out: { gte?: Date; lte?: Date } = {};
    if (filter.from) out.gte = parseIsoDate(filter.from);
    if (filter.to) out.lte = parseIsoDate(filter.to);
    return out.gte || out.lte ? out : undefined;
  }

  async inventoryDashboard(
    actor: Actor,
    filter: DateRangeFilter,
  ): Promise<InventoryDashboardSummary> {
    assertCanSeeReports(actor, 'view inventory dashboard');
    const branchId = requireBranch(actor);
    const range = this.dateRange(filter);

    const [purchases, receipts, layers, issues, transfers] = await Promise.all([
      this.prisma.purchase.findMany({
        where: {
          organisationId: actor.organisationId,
          branchId,
          ...(range ? { orderedOn: range } : {}),
        },
        include: { lines: true },
      }),
      this.prisma.goodsReceipt.findMany({
        where: {
          organisationId: actor.organisationId,
          location: { branchId },
          ...(range ? { receivedOn: range } : {}),
        },
        include: { lines: true },
      }),
      this.prisma.stockLayer.findMany({
        where: {
          organisationId: actor.organisationId,
          location: { branchId },
          quantityBase: { gt: 0 },
        },
        include: { item: true },
      }),
      this.prisma.stockIssue.findMany({
        where: {
          organisationId: actor.organisationId,
          location: { branchId },
          ...(range ? { issuedOn: range } : {}),
        },
        include: { lines: true },
      }),
      this.prisma.stockTransfer.findMany({
        where: {
          organisationId: actor.organisationId,
          OR: [{ fromLocation: { branchId } }, { toLocation: { branchId } }],
          ...(range ? { sentOn: range } : {}),
        },
      }),
    ]);

    let totalPurchaseValue = new Prisma.Decimal(0);
    let pendingPurchaseOrders = 0;
    for (const p of purchases) {
      if (p.status === 'DRAFT' || p.status === 'SENT' || p.status === 'PART_RECEIVED') {
        pendingPurchaseOrders += 1;
      }
      if (p.status !== 'CANCELLED') {
        for (const l of p.lines) {
          totalPurchaseValue = totalPurchaseValue.add(l.quantity.mul(l.unitPrice));
        }
      }
    }

    let totalGoodsReceivedValue = new Prisma.Decimal(0);
    for (const r of receipts) {
      for (const l of r.lines) {
        totalGoodsReceivedValue = totalGoodsReceivedValue.add(l.quantityBase.mul(l.unitCost));
      }
    }

    let currentStockValue = new Prisma.Decimal(0);
    const qtyByItem = new Map<string, { qty: Prisma.Decimal; reorder: Prisma.Decimal }>();
    for (const layer of layers) {
      currentStockValue = currentStockValue.add(layer.quantityBase.mul(layer.unitCost));
      const existing = qtyByItem.get(layer.itemId) ?? {
        qty: new Prisma.Decimal(0),
        reorder: layer.item.reorderLevel,
      };
      existing.qty = existing.qty.add(layer.quantityBase);
      qtyByItem.set(layer.itemId, existing);
    }

    let belowReorderCount = 0;
    for (const entry of qtyByItem.values()) {
      if (entry.reorder.gt(0) && entry.qty.lte(entry.reorder)) {
        belowReorderCount += 1;
      }
    }

    let totalIssueValue = new Prisma.Decimal(0);
    let wastageValue = new Prisma.Decimal(0);
    for (const issue of issues) {
      for (const l of issue.lines) {
        totalIssueValue = totalIssueValue.add(l.cost);
        if (issue.reason !== 'KITCHEN_USE') {
          wastageValue = wastageValue.add(l.cost);
        }
      }
    }

    const pendingTransfers = transfers.filter((tr) => tr.status === 'SENT').length;

    return {
      totalPurchaseValue: totalPurchaseValue.toFixed(2),
      totalGoodsReceivedValue: totalGoodsReceivedValue.toFixed(2),
      pendingPurchaseOrders,
      currentStockValue: currentStockValue.toFixed(2),
      totalIssueValue: totalIssueValue.toFixed(2),
      wastageValue: wastageValue.toFixed(2),
      totalTransfers: transfers.length,
      pendingTransfers,
      belowReorderCount,
    };
  }

  async purchaseReport(
    actor: Actor,
    filter: DateRangeFilter & { supplierId?: string },
  ): Promise<PurchaseReportRow[]> {
    assertCanSeeReports(actor, 'view purchase report');
    const branchId = requireBranch(actor);
    const range = this.dateRange(filter);

    const rows = await this.prisma.purchase.findMany({
      where: {
        organisationId: actor.organisationId,
        branchId,
        ...(filter.supplierId ? { supplierId: filter.supplierId } : {}),
        ...(range ? { orderedOn: range } : {}),
      },
      include: {
        supplier: true,
        lines: { include: { item: true } },
      },
      orderBy: [{ orderedOn: 'desc' }, { number: 'desc' }],
    });

    const out: PurchaseReportRow[] = [];
    for (const p of rows) {
      for (const l of p.lines) {
        out.push({
          number: p.number,
          orderedOn: formatIsoDate(p.orderedOn),
          supplierName: p.supplier.name,
          status: p.status,
          orderMethod: p.orderMethod,
          itemCode: l.item.code,
          itemName: l.item.name,
          category: l.item.category,
          purchaseUnit: l.item.purchaseUnit,
          orderedQty: l.quantity.toString(),
          receivedQty: l.receivedQuantity.toString(),
          unitPrice: l.unitPrice.toFixed(2),
          lineTotal: l.quantity.mul(l.unitPrice).toFixed(2),
        });
      }
    }
    return out;
  }

  async receivingReport(
    actor: Actor,
    filter: DateRangeFilter & { supplierId?: string },
  ): Promise<ReceivingReportRow[]> {
    assertCanSeeReports(actor, 'view receiving report');
    const branchId = requireBranch(actor);
    const range = this.dateRange(filter);

    const rows = await this.prisma.goodsReceipt.findMany({
      where: {
        organisationId: actor.organisationId,
        location: { branchId },
        ...(filter.supplierId ? { supplierId: filter.supplierId } : {}),
        ...(range ? { receivedOn: range } : {}),
      },
      include: {
        supplier: true,
        purchase: true,
        location: true,
        lines: { include: { item: true } },
      },
      orderBy: [{ receivedOn: 'desc' }, { number: 'desc' }],
    });

    const out: ReceivingReportRow[] = [];
    for (const r of rows) {
      for (const l of r.lines) {
        out.push({
          number: r.number,
          receivedOn: formatIsoDate(r.receivedOn),
          purchaseNumber: r.purchase?.number ?? null,
          supplierName: r.supplier.name,
          billNumber: r.billNumber ?? null,
          locationName: r.location.name,
          itemCode: l.item.code,
          itemName: l.item.name,
          quantity: l.quantity.toString(),
          quantityBase: l.quantityBase.toString(),
          unitCost: l.unitCost.toFixed(2),
          lineValue: l.quantityBase.mul(l.unitCost).toFixed(2),
        });
      }
    }
    return out;
  }

  async stockValuationReport(actor: Actor, locationId?: string): Promise<StockValuationRow[]> {
    assertCanSeeReports(actor, 'view stock valuation report');
    const branchId = requireBranch(actor);

    const layers = await this.prisma.stockLayer.findMany({
      where: {
        organisationId: actor.organisationId,
        location: { branchId },
        ...(locationId ? { locationId } : {}),
        quantityBase: { gt: 0 },
      },
      include: { item: true, location: true },
    });

    const grouped = new Map<
      string,
      {
        itemCode: string;
        itemName: string;
        category: string;
        locationName: string;
        baseUnit: StockValuationRow['baseUnit'];
        onHandQty: Prisma.Decimal;
        reorderLevel: Prisma.Decimal;
        stockValue: Prisma.Decimal;
      }
    >();

    for (const l of layers) {
      const key = `${l.itemId}:${l.locationId}`;
      const existing = grouped.get(key) ?? {
        itemCode: l.item.code,
        itemName: l.item.name,
        category: l.item.category,
        locationName: l.location.name,
        baseUnit: l.item.baseUnit,
        onHandQty: new Prisma.Decimal(0),
        reorderLevel: l.item.reorderLevel,
        stockValue: new Prisma.Decimal(0),
      };
      existing.onHandQty = existing.onHandQty.add(l.quantityBase);
      existing.stockValue = existing.stockValue.add(l.quantityBase.mul(l.unitCost));
      grouped.set(key, existing);
    }

    return [...grouped.values()]
      .sort((a, b) => a.itemName.localeCompare(b.itemName))
      .map((g) => ({
        itemCode: g.itemCode,
        itemName: g.itemName,
        category: g.category,
        locationName: g.locationName,
        baseUnit: g.baseUnit,
        onHandQty: g.onHandQty.toDecimalPlaces(3).toString(),
        reorderLevel: g.reorderLevel.toString(),
        stockValue: g.stockValue.toFixed(2),
        belowReorder: g.reorderLevel.gt(0) && g.onHandQty.lte(g.reorderLevel),
      }));
  }

  async issueReport(actor: Actor, filter: DateRangeFilter): Promise<IssueReportRow[]> {
    assertCanSeeReports(actor, 'view issue report');
    const branchId = requireBranch(actor);
    const range = this.dateRange(filter);

    const rows = await this.prisma.stockIssue.findMany({
      where: {
        organisationId: actor.organisationId,
        location: { branchId },
        ...(range ? { issuedOn: range } : {}),
      },
      include: {
        location: true,
        lines: { include: { item: true } },
      },
      orderBy: [{ issuedOn: 'desc' }, { number: 'desc' }],
    });

    const out: IssueReportRow[] = [];
    for (const issue of rows) {
      for (const l of issue.lines) {
        out.push({
          number: issue.number,
          issuedOn: formatIsoDate(issue.issuedOn),
          locationName: issue.location.name,
          reason: issue.reason,
          itemCode: l.item.code,
          itemName: l.item.name,
          baseUnit: l.item.baseUnit,
          quantityBase: l.quantityBase.toString(),
          totalCost: l.cost.toFixed(2),
        });
      }
    }
    return out;
  }

  async transferReport(actor: Actor, filter: DateRangeFilter): Promise<TransferReportRow[]> {
    assertCanSeeReports(actor, 'view transfer report');
    const branchId = requireBranch(actor);
    const range = this.dateRange(filter);

    const rows = await this.prisma.stockTransfer.findMany({
      where: {
        organisationId: actor.organisationId,
        OR: [{ fromLocation: { branchId } }, { toLocation: { branchId } }],
        ...(range ? { sentOn: range } : {}),
      },
      include: {
        fromLocation: true,
        toLocation: true,
        lines: { include: { item: true } },
      },
      orderBy: [{ sentOn: 'desc' }, { number: 'desc' }],
    });

    const out: TransferReportRow[] = [];
    for (const tr of rows) {
      for (const l of tr.lines) {
        out.push({
          number: tr.number,
          sentOn: formatIsoDate(tr.sentOn),
          receivedOn: tr.receivedOn ? formatIsoDate(tr.receivedOn) : null,
          fromLocation: tr.fromLocation.name,
          toLocation: tr.toLocation.name,
          status: tr.status,
          itemCode: l.item.code,
          itemName: l.item.name,
          baseUnit: l.item.baseUnit,
          quantityBase: l.quantityBase.toString(),
        });
      }
    }
    return out;
  }

  async countVarianceReport(actor: Actor, filter: DateRangeFilter): Promise<CountVarianceRow[]> {
    assertCanSeeReports(actor, 'view stock count variance report');
    const branchId = requireBranch(actor);
    const range = this.dateRange(filter);

    const rows = await this.prisma.stockCount.findMany({
      where: {
        organisationId: actor.organisationId,
        location: { branchId },
        ...(range ? { countedOn: range } : {}),
      },
      include: {
        location: true,
        lines: { include: { item: true } },
      },
      orderBy: [{ countedOn: 'desc' }, { number: 'desc' }],
    });

    const out: CountVarianceRow[] = [];
    for (const c of rows) {
      for (const l of c.lines) {
        const counted = l.countedQuantity ?? l.bookQuantity;
        const variance = counted.sub(l.bookQuantity);
        out.push({
          number: c.number,
          countedOn: formatIsoDate(c.countedOn),
          locationName: c.location.name,
          status: c.status,
          itemCode: l.item.code,
          itemName: l.item.name,
          baseUnit: l.item.baseUnit,
          systemQty: l.bookQuantity.toString(),
          countedQty: counted.toString(),
          varianceQty: variance.toString(),
        });
      }
    }
    return out;
  }
}
