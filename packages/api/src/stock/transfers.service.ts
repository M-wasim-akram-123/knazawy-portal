import { stockApprovalError, type Actor, type StockTransferRecord } from '@knazawy/shared';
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
import { parseNonNegativeDecimal } from '../common/decimal';
import { nextDocumentNumber } from '../common/document-number';
import { lockRow } from '../common/row-lock';
import { PrismaService } from '../prisma/prisma.service';

import type { DecisionDto } from './requisitions.dto';
import { readItemLines, takeStock } from './stock-out';
import type { CreateTransferDto, ReceiveTransferDto } from './transfers.dto';

const person = { select: { name: true } };

const transferInclude = {
  fromLocation: true,
  toLocation: true,
  requestedBy: person,
  decidedBy: person,
  dispatchedBy: person,
  receivedBy: person,
  lines: {
    include: {
      item: true,
      // Oldest cost first, so what arrives keeps its place in the queue.
      draws: { orderBy: [{ receivedOn: 'asc' as const }, { id: 'asc' as const }] },
    },
    orderBy: { id: 'asc' as const },
  },
} satisfies Prisma.StockTransferInclude;

type TransferRow = Prisma.StockTransferGetPayload<{ include: typeof transferInclude }>;

/** Requested, approved by someone else, dispatched (stock leaves), then received (stock arrives). */
@Injectable()
export class TransfersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: Actor): Promise<StockTransferRecord[]> {
    assertCan(actor, 'stock', 'R', 'view stock transfers');
    const branchId = requireBranch(actor);
    const rows = await this.prisma.stockTransfer.findMany({
      where: {
        organisationId: actor.organisationId,
        OR: [{ fromLocation: { branchId } }, { toLocation: { branchId } }],
      },
      include: transferInclude,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toTransfer);
  }

  async create(actor: Actor, input: CreateTransferDto): Promise<StockTransferRecord> {
    assertCan(actor, 'stock', 'C', 'request a stock transfer');
    if (input.fromLocationId === input.toLocationId) {
      throw new BadRequestException('Choose two different locations.');
    }
    const sentOn = parseIsoDate(input.sentOn);
    return this.prisma.$transaction(async (tx) => {
      const from = await openLocation(
        tx,
        actor.organisationId,
        input.fromLocationId,
        requireBranch(actor),
      );
      const to = await openLocation(tx, actor.organisationId, input.toLocationId);
      const lines = await readItemLines(tx, actor.organisationId, input.lines);
      const row = await tx.stockTransfer.create({
        data: {
          organisationId: actor.organisationId,
          number: await nextDocumentNumber(tx, actor.organisationId, 'STOCK_TRANSFER'),
          fromLocationId: from.id,
          toLocationId: to.id,
          sentOn,
          status: 'REQUESTED',
          requestedById: actor.id,
          lines: {
            create: lines.map((line) => ({
              itemId: line.item.id,
              quantityBase: line.quantityBase,
              cost: 0,
            })),
          },
        },
        include: transferInclude,
      });
      return this.record(tx, actor, row, 'create');
    });
  }

  /** Approves or refuses. The person who asked can also withdraw their own request. */
  async decide(actor: Actor, id: string, input: DecisionDto): Promise<StockTransferRecord> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await this.load(tx, actor, id);
      requireFrom(actor, existing);
      if (existing.status !== 'REQUESTED') {
        throw new BadRequestException('This transfer has already been decided.');
      }
      const withdrawing = !input.approve && existing.requestedById === actor.id;
      const problem = withdrawing ? null : stockApprovalError(actor, existing.requestedById);
      if (problem) throw new ForbiddenException(problem);
      const note = input.note?.trim() || null;
      if (!input.approve && !note) throw new BadRequestException('Say why it is rejected.');
      const row = await tx.stockTransfer.update({
        where: { id },
        data: {
          status: input.approve ? 'APPROVED' : 'REJECTED',
          decidedById: actor.id,
          decidedAt: new Date(),
          decisionNote: note,
        },
        include: transferInclude,
      });
      return this.record(tx, actor, row, input.approve ? 'approve' : 'reject', existing);
    });
  }

  /** The goods leave the sending location, oldest cost first. */
  async dispatch(actor: Actor, id: string): Promise<StockTransferRecord> {
    assertCan(actor, 'stock', 'U', 'send a stock transfer');
    return this.prisma.$transaction(async (tx) => {
      const existing = await this.load(tx, actor, id);
      requireFrom(actor, existing);
      if (existing.status !== 'APPROVED') {
        throw new BadRequestException('Only an approved transfer can be sent.');
      }
      for (const line of existing.lines) {
        const { cost, draws } = await takeStock(tx, {
          organisationId: actor.organisationId,
          item: line.item,
          location: existing.fromLocation,
          quantity: line.quantityBase,
          movement: { type: 'TRANSFER_OUT', transferId: id },
        });
        for (const { source, quantityBase, unitCost } of draws) {
          await tx.stockTransferDraw.create({
            data: {
              lineId: line.id,
              quantityBase,
              unitCost,
              receivedOn: source.receivedOn,
              batchNumber: source.batchNumber,
              expiresOn: source.expiresOn,
            },
          });
        }
        await tx.stockTransferLine.update({ where: { id: line.id }, data: { cost } });
      }
      const row = await tx.stockTransfer.update({
        where: { id },
        data: { status: 'SENT', dispatchedById: actor.id, dispatchedAt: new Date() },
        include: transferInclude,
      });
      return this.record(tx, actor, row, 'dispatch', existing);
    });
  }

  /** What arrives enters the destination at the cost it left with. A shortfall needs a reason. */
  async receive(actor: Actor, id: string, input: ReceiveTransferDto): Promise<StockTransferRecord> {
    assertCan(actor, 'stock', 'U', 'receive a stock transfer');
    const receivedOn = parseIsoDate(input.receivedOn);
    const note = input.differenceNote?.trim() || null;

    return this.prisma.$transaction(async (tx) => {
      const transfer = await this.load(tx, actor, id);
      if (transfer.status === 'RECEIVED') {
        throw new BadRequestException('This transfer has already been received.');
      }
      if (transfer.status !== 'SENT') {
        throw new BadRequestException('This transfer has not been sent yet.');
      }
      const destination = await openLocation(
        tx,
        actor.organisationId,
        transfer.toLocationId,
        requireBranch(actor),
      );
      const arrived = readArrived(transfer, input.lines ?? []);

      for (const line of transfer.lines) {
        const received = arrived.get(line.id)!;
        if (received.lt(line.quantityBase) && !note) {
          throw new BadRequestException(`Say why less ${line.item.name} arrived than was sent.`);
        }
        let left = received;
        let missingCost = new Prisma.Decimal(0);
        for (const draw of line.draws) {
          const quantityBase = Prisma.Decimal.min(left, draw.quantityBase);
          left = left.minus(quantityBase);
          missingCost = missingCost.plus(draw.quantityBase.minus(quantityBase).mul(draw.unitCost));
          if (quantityBase.lte(0)) continue;
          const layer = await tx.stockLayer.create({
            data: {
              organisationId: actor.organisationId,
              itemId: line.itemId,
              locationId: destination.id,
              transferDrawId: draw.id,
              quantityBase,
              unitCost: draw.unitCost,
              receivedOn: draw.receivedOn,
              batchNumber: draw.batchNumber,
              expiresOn: draw.expiresOn,
            },
          });
          await tx.stockMovement.create({
            data: {
              organisationId: actor.organisationId,
              itemId: line.itemId,
              locationId: destination.id,
              layerId: layer.id,
              transferId: id,
              type: 'TRANSFER_IN',
              quantityBase,
              unitCost: draw.unitCost,
            },
          });
        }
        await tx.stockTransferLine.update({
          where: { id: line.id },
          data: { receivedBase: received, differenceCost: missingCost.toDecimalPlaces(2) },
        });
      }

      const row = await tx.stockTransfer.update({
        where: { id },
        data: {
          status: 'RECEIVED',
          receivedOn,
          receivedById: actor.id,
          receivedAt: new Date(),
          differenceNote: note,
        },
        include: transferInclude,
      });
      return this.record(tx, actor, row, 'receive', transfer);
    });
  }

  private async load(tx: Prisma.TransactionClient, actor: Actor, id: string): Promise<TransferRow> {
    await lockRow(tx, 'stock_transfers', id);
    const branchId = requireBranch(actor);
    const row = await tx.stockTransfer.findFirst({
      where: {
        id,
        organisationId: actor.organisationId,
        OR: [{ fromLocation: { branchId } }, { toLocation: { branchId } }],
      },
      include: transferInclude,
    });
    if (!row) throw new NotFoundException('That transfer was not found.');
    return row;
  }

  private async record(
    tx: Prisma.TransactionClient,
    actor: Actor,
    row: TransferRow,
    action: string,
    before?: TransferRow,
  ): Promise<StockTransferRecord> {
    const after = toTransfer(row);
    await this.audit.record(tx, {
      userId: actor.id,
      entity: 'StockTransfer',
      entityId: row.id,
      action,
      ...(before ? { before: toTransfer(before) } : {}),
      after,
    });
    return after;
  }
}

/** Only the branch the goods leave from decides on them and sends them. */
function requireFrom(actor: Actor, row: TransferRow): void {
  if (row.fromLocation.branchId !== requireBranch(actor)) {
    throw new ForbiddenException('The sending branch does this step.');
  }
}

/** What arrived on each line. A line left out arrived in full. */
function readArrived(
  transfer: TransferRow,
  lines: NonNullable<ReceiveTransferDto['lines']>,
): Map<string, Prisma.Decimal> {
  const arrived = new Map(transfer.lines.map((line) => [line.id, line.quantityBase]));
  for (const entry of lines) {
    const line = transfer.lines.find((row) => row.id === entry.lineId);
    if (!line) throw new BadRequestException('Choose lines from this transfer.');
    const quantity = parseNonNegativeDecimal(entry.quantity, 'Enter the quantity that arrived.');
    if (quantity.decimalPlaces() > 4) {
      throw new BadRequestException('Enter the quantity with up to 4 decimal places.');
    }
    if (quantity.gt(line.quantityBase)) {
      throw new BadRequestException(`More ${line.item.name} cannot arrive than was sent.`);
    }
    arrived.set(line.id, quantity);
  }
  return arrived;
}

async function openLocation(
  tx: Prisma.TransactionClient,
  organisationId: string,
  id: string,
  branchId?: string,
): Promise<{ id: string; name: string }> {
  const location = await tx.stockLocation.findFirst({
    where: { id, organisationId, active: true, ...(branchId ? { branchId } : {}) },
  });
  if (!location) throw new BadRequestException('Choose an open location.');
  return location;
}

function toTransfer(row: TransferRow): StockTransferRecord {
  return {
    id: row.id,
    number: row.number,
    fromLocationId: row.fromLocationId,
    fromLocationName: row.fromLocation.name,
    fromBranchId: row.fromLocation.branchId,
    toLocationId: row.toLocationId,
    toLocationName: row.toLocation.name,
    toBranchId: row.toLocation.branchId,
    status: row.status,
    sentOn: formatIsoDate(row.sentOn),
    receivedOn: row.receivedOn ? formatIsoDate(row.receivedOn) : null,
    requestedById: row.requestedById,
    requestedByName: row.requestedBy?.name ?? null,
    decidedByName: row.decidedBy?.name ?? null,
    decisionNote: row.decisionNote,
    dispatchedByName: row.dispatchedBy?.name ?? null,
    dispatchedAt: row.dispatchedAt?.toISOString() ?? null,
    receivedByName: row.receivedBy?.name ?? null,
    differenceNote: row.differenceNote,
    lines: row.lines.map((line) => ({
      id: line.id,
      itemName: line.item.name,
      baseUnit: line.item.baseUnit,
      quantityBase: line.quantityBase.toString(),
      receivedBase: line.receivedBase?.toString() ?? null,
      cost: line.cost.toString(),
      differenceCost: line.differenceCost?.toFixed(2) ?? null,
    })),
  };
}
