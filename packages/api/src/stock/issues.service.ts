import { BASE_UNIT_LABELS, type Actor, type StockIssueRecord } from '@knazawy/shared';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { AuditService } from '../audit/audit.service';
import { assertCan } from '../auth/permissions';
import { requireBranch } from '../common/branch';
import { formatIsoDate, parseIsoDate } from '../common/date';
import { requireDepartment } from '../common/department';
import { nextDocumentNumber } from '../common/document-number';
import { PrismaService } from '../prisma/prisma.service';

import { drawFifo } from './fifo';
import type { CreateIssueDto } from './issues.dto';
import { StockAlertsService } from './stock-alerts.service';
import { readItemLines } from './stock-out';

const issueInclude = {
  location: true,
  issuedBy: { select: { name: true } },
  requisition: { select: { number: true } },
  lines: { include: { item: true } },
} satisfies Prisma.StockIssueInclude;

type IssueRow = Prisma.StockIssueGetPayload<{ include: typeof issueInclude }>;

@Injectable()
export class IssuesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly alerts: StockAlertsService,
  ) {}

  async list(actor: Actor): Promise<StockIssueRecord[]> {
    assertCan(actor, 'stock', 'R', 'view stock issues');
    const rows = await this.prisma.stockIssue.findMany({
      where: { organisationId: actor.organisationId, location: { branchId: requireBranch(actor) } },
      include: issueInclude,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toIssue);
  }

  async create(actor: Actor, input: CreateIssueDto): Promise<StockIssueRecord> {
    assertCan(actor, 'stock', 'C', 'issue stock');
    const issuedOn = parseIsoDate(input.issuedOn);
    if (input.reason !== 'KITCHEN_USE') {
      throw new BadRequestException(
        'Report waste, damage and expired goods as a stock adjustment, so someone approves them.',
      );
    }
    const itemIds = input.lines.map((line) => line.itemId);
    const note = input.note?.trim() || null;

    const issueId = await this.prisma.$transaction(async (tx) => {
      const location = await tx.stockLocation.findFirst({
        where: {
          id: input.locationId,
          organisationId: actor.organisationId,
          branchId: requireBranch(actor),
          active: true,
        },
      });
      if (!location) throw new BadRequestException('Choose an open location.');

      const requested = await readItemLines(tx, actor.organisationId, input.lines);
      const department = input.department?.trim()
        ? await requireDepartment(tx, location.branchId, input.department)
        : null;

      const number = await nextDocumentNumber(tx, actor.organisationId, 'STOCK_ISSUE');
      const issue = await tx.stockIssue.create({
        data: {
          organisationId: actor.organisationId,
          number,
          locationId: location.id,
          issuedOn,
          reason: input.reason,
          note,
          department,
          issuedById: actor.id,
          receivedByName: input.receivedByName?.trim() || null,
        },
      });

      const before = await this.alerts.levels(tx, actor.organisationId, location.branchId, itemIds);

      for (const line of requested) {
        const { item, quantityBase } = line;
        const layers = await tx.stockLayer.findMany({
          where: {
            organisationId: actor.organisationId,
            itemId: item.id,
            locationId: location.id,
            quantityBase: { gt: 0 },
          },
          orderBy: [{ receivedOn: 'asc' }, { createdAt: 'asc' }],
        });
        const plan = drawFifo(layers, quantityBase, {
          item: item.name,
          location: location.name,
          unit: BASE_UNIT_LABELS[item.baseUnit],
        });

        const issueLine = await tx.stockIssueLine.create({
          data: {
            issueId: issue.id,
            itemId: item.id,
            quantityBase,
            cost: plan.cost,
          },
        });

        for (const draw of plan.draws) {
          const taken = await tx.stockLayer.updateMany({
            where: { id: draw.layerId, quantityBase: { gte: draw.quantityBase } },
            data: { quantityBase: { decrement: draw.quantityBase } },
          });
          if (taken.count !== 1) {
            throw new ConflictException(
              'Stock changed while you were issuing. Check the quantity and try again.',
            );
          }
          await tx.stockMovement.create({
            data: {
              organisationId: actor.organisationId,
              itemId: item.id,
              locationId: location.id,
              layerId: draw.layerId,
              issueId: issue.id,
              issueLineId: issueLine.id,
              type: 'ISSUE',
              quantityBase: draw.quantityBase.neg(),
              unitCost: draw.unitCost,
            },
          });
        }
      }

      await this.alerts.notifyCrossed(tx, {
        organisationId: actor.organisationId,
        branchId: location.branchId,
        before,
      });

      const full = await tx.stockIssue.findUnique({
        where: { id: issue.id },
        include: issueInclude,
      });
      if (!full) throw new NotFoundException('That issue was not found.');
      await this.audit.record(tx, {
        userId: actor.id,
        entity: 'StockIssue',
        entityId: issue.id,
        action: 'create',
        after: toIssue(full),
      });
      return issue.id;
    });

    const row = await this.prisma.stockIssue.findUnique({
      where: { id: issueId },
      include: issueInclude,
    });
    if (!row) throw new NotFoundException('That issue was not found.');
    return toIssue(row);
  }
}

function toIssue(row: IssueRow): StockIssueRecord {
  return {
    id: row.id,
    number: row.number,
    locationId: row.locationId,
    locationName: row.location.name,
    issuedOn: formatIsoDate(row.issuedOn),
    reason: row.reason,
    note: row.note,
    department: row.department,
    issuedByName: row.issuedBy?.name ?? null,
    receivedByName: row.receivedByName,
    requisitionNumber: row.requisition?.number ?? null,
    lines: row.lines.map((line) => ({
      itemName: line.item.name,
      baseUnit: line.item.baseUnit,
      quantityBase: line.quantityBase.toString(),
      cost: line.cost.toString(),
    })),
  };
}
