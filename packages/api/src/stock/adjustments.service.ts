import { stockApprovalError, type Actor, type AdjustmentRecord } from '@knazawy/shared';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { AuditService } from '../audit/audit.service';
import { assertCan } from '../auth/permissions';
import { requireBranch } from '../common/branch';
import { formatIsoDate, parseIsoDate } from '../common/date';
import { nextDocumentNumber } from '../common/document-number';
import { lockRow } from '../common/row-lock';
import { PrismaService } from '../prisma/prisma.service';

import { latestUnitCost } from './latest-cost';
import type { CreateAdjustmentDto, DecisionDto } from './requisitions.dto';
import { StockAlertsService } from './stock-alerts.service';
import { readItemLines, takeStock } from './stock-out';

const include = {
  location: true,
  reportedBy: { select: { name: true } },
  decidedBy: { select: { name: true } },
  lines: { include: { item: true }, orderBy: { id: 'asc' as const } },
} satisfies Prisma.StockAdjustmentInclude;

type Row = Prisma.StockAdjustmentGetPayload<{ include: typeof include }>;

/** Losses and corrections. One person reports them; stock moves when another approves. */
@Injectable()
export class AdjustmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly alerts: StockAlertsService,
  ) {}

  async list(actor: Actor): Promise<AdjustmentRecord[]> {
    assertCan(actor, 'stock', 'R', 'view stock adjustments');
    const rows = await this.prisma.stockAdjustment.findMany({
      where: { organisationId: actor.organisationId, location: { branchId: requireBranch(actor) } },
      include,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toAdjustment);
  }

  async create(actor: Actor, input: CreateAdjustmentDto): Promise<AdjustmentRecord> {
    assertCan(actor, 'stock', 'C', 'report a stock adjustment');
    const adjustedOn = parseIsoDate(input.adjustedOn);
    const reason = input.reason.trim();
    if (!reason) throw new BadRequestException('Say why the stock is being adjusted.');
    return this.prisma.$transaction(async (tx) => {
      const location = await tx.stockLocation.findFirst({
        where: {
          id: input.locationId,
          organisationId: actor.organisationId,
          branchId: requireBranch(actor),
          active: true,
        },
      });
      if (!location) throw new BadRequestException('Choose an open location.');
      const lines = await readItemLines(tx, actor.organisationId, input.lines);
      const row = await tx.stockAdjustment.create({
        data: {
          organisationId: actor.organisationId,
          number: await nextDocumentNumber(tx, actor.organisationId, 'ADJUSTMENT'),
          locationId: location.id,
          adjustedOn,
          type: input.type,
          reason,
          reference: input.reference?.trim() || null,
          reportedById: actor.id,
          lines: {
            create: lines.map((line) => ({
              itemId: line.item.id,
              quantityBase: line.quantityBase,
            })),
          },
        },
        include,
      });
      const record = toAdjustment(row);
      await this.audit.record(tx, {
        userId: actor.id,
        entity: 'StockAdjustment',
        entityId: row.id,
        action: 'create',
        after: record,
      });
      return record;
    });
  }

  async decide(actor: Actor, id: string, input: DecisionDto): Promise<AdjustmentRecord> {
    return this.prisma.$transaction(async (tx) => {
      await lockRow(tx, 'stock_adjustments', id);
      const existing = await tx.stockAdjustment.findFirst({
        where: {
          id,
          organisationId: actor.organisationId,
          location: { branchId: requireBranch(actor) },
        },
        include,
      });
      if (!existing) throw new NotFoundException('That adjustment was not found.');
      if (existing.status !== 'WAITING') {
        throw new BadRequestException('This adjustment has already been decided.');
      }
      const problem = stockApprovalError(actor, existing.reportedById);
      if (problem) throw new ForbiddenException(problem);
      const note = input.note?.trim() || null;
      if (!input.approve && !note) throw new BadRequestException('Say why it is rejected.');
      if (input.approve) await this.post(tx, existing);

      const row = await tx.stockAdjustment.update({
        where: { id },
        data: {
          status: input.approve ? 'POSTED' : 'REJECTED',
          decidedById: actor.id,
          decidedAt: new Date(),
          decisionNote: note,
        },
        include,
      });
      const record = toAdjustment(row);
      await this.audit.record(tx, {
        userId: actor.id,
        entity: 'StockAdjustment',
        entityId: id,
        action: input.approve ? 'approve' : 'reject',
        before: toAdjustment(existing),
        after: record,
      });
      return record;
    });
  }

  private async post(tx: Prisma.TransactionClient, row: Row): Promise<void> {
    const { organisationId, location } = row;
    if (row.type === 'CORRECTION_IN') {
      for (const line of row.lines) {
        const unitCost = await latestUnitCost(tx, organisationId, location.id, line);
        const layer = await tx.stockLayer.create({
          data: {
            organisationId,
            itemId: line.itemId,
            locationId: location.id,
            adjustmentLineId: line.id,
            quantityBase: line.quantityBase,
            unitCost,
            receivedOn: row.adjustedOn,
          },
        });
        await tx.stockMovement.create({
          data: {
            organisationId,
            itemId: line.itemId,
            locationId: location.id,
            layerId: layer.id,
            adjustmentLineId: line.id,
            type: 'ADJUSTMENT',
            quantityBase: line.quantityBase,
            unitCost,
          },
        });
        await tx.stockAdjustmentLine.update({
          where: { id: line.id },
          data: { cost: line.quantityBase.mul(unitCost).toDecimalPlaces(2) },
        });
      }
      return;
    }
    const before = await this.alerts.levels(
      tx,
      organisationId,
      location.branchId,
      row.lines.map((line) => line.itemId),
    );
    for (const line of row.lines) {
      const { cost } = await takeStock(tx, {
        organisationId,
        item: line.item,
        location,
        quantity: line.quantityBase,
        movement: { type: 'ADJUSTMENT', adjustmentLineId: line.id },
        ...(row.type === 'EXPIRED' ? { expiredBefore: row.adjustedOn } : {}),
      });
      await tx.stockAdjustmentLine.update({ where: { id: line.id }, data: { cost } });
    }
    await this.alerts.notifyCrossed(tx, { organisationId, branchId: location.branchId, before });
  }
}

function toAdjustment(row: Row): AdjustmentRecord {
  return {
    id: row.id,
    number: row.number,
    locationId: row.locationId,
    locationName: row.location.name,
    adjustedOn: formatIsoDate(row.adjustedOn),
    type: row.type,
    status: row.status,
    reason: row.reason,
    reference: row.reference,
    reportedById: row.reportedById,
    reportedByName: row.reportedBy.name,
    decidedByName: row.decidedBy?.name ?? null,
    decidedAt: row.decidedAt?.toISOString() ?? null,
    decisionNote: row.decisionNote,
    lines: row.lines.map((line) => ({
      itemCode: line.item.code,
      itemName: line.item.name,
      baseUnit: line.item.baseUnit,
      quantityBase: line.quantityBase.toString(),
      cost: line.cost?.toFixed(2) ?? null,
    })),
  };
}
