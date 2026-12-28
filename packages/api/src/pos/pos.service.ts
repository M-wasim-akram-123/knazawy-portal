import {
  BASE_UNIT_LABELS,
  DEFAULT_POS_SETTINGS,
  POS_APPROVAL_NEEDED,
  canApprovePos,
  checkClosedError,
  checkVoidNeedsApproval,
  coversError,
  isPercent,
  lineQuantityError,
  paymentCover,
  posCheckNumber,
  posCheckPosting,
  posDiscountDecision,
  posTotals,
  recipeIngredientQuantity,
  riyadhClock,
  sessionAt,
  statusAfterChange,
  voidNeedsApproval,
  type Actor,
  type PosCheckRecord,
  type PosCheckStatus,
  type PosCheckSummary,
  type PosCheckWithTickets,
  type PosDiscountInput,
  type PosFloorRecord,
  type PosKotRecord,
  type PosOpenStayRecord,
  type PosReasonKind,
  type PosSettingsInput,
  type PosTableStatus,
  type PosTotals,
  type RoundOffStep,
} from '@knazawy/shared';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';

import { AuditService } from '../audit/audit.service';
import { assertCan } from '../auth/permissions';
import { requireBranch } from '../common/branch';
import { LedgerService } from '../ledger/ledger.service';
import { PrismaService } from '../prisma/prisma.service';
import { drawFifo } from '../stock/fifo';
import { StockAlertsService } from '../stock/stock-alerts.service';

import type {
  AddDiscountDto,
  AddLineDto,
  ApprovalDto,
  ListChecksQueryDto,
  OpenCheckDto,
  SettleDto,
  TransferDto,
  UpdateLineDto,
  VoidDto,
} from './pos.dto';

type Tx = Prisma.TransactionClient;

/** Compared when the approver's email is unknown, so a miss costs as long as a wrong password. */
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

const OPEN_STATUSES: PosCheckStatus[] = ['OPEN', 'BILLED'];

const summaryInclude = {
  table: { select: { name: true } },
  waiter: { select: { name: true } },
  lines: { select: { status: true, quantity: true } },
} satisfies Prisma.PosCheckInclude;

type SummaryRow = Prisma.PosCheckGetPayload<{ include: typeof summaryInclude }>;

const checkInclude = {
  outlet: { select: { name: true, nameAr: true } },
  table: { select: { name: true } },
  waiter: { select: { name: true } },
  session: { select: { name: true } },
  openedBy: { select: { name: true } },
  settledBy: { select: { name: true } },
  voidReason: { select: { label: true } },
  lines: {
    include: {
      menuItem: { select: { code: true, nameAr: true, station: { select: { name: true } } } },
      kot: { select: { number: true } },
      voidReason: { select: { label: true } },
    },
    orderBy: { createdAt: 'asc' },
  },
  discounts: {
    where: { removedAt: null },
    include: {
      reason: { select: { label: true } },
      appliedBy: { select: { name: true } },
      approvedBy: { select: { name: true } },
    },
    orderBy: { createdAt: 'asc' },
  },
  kots: {
    include: {
      station: { select: { name: true } },
      createdBy: { select: { name: true } },
      lines: {
        select: { name: true, quantity: true, note: true, menuItem: { select: { nameAr: true } } },
        orderBy: { createdAt: 'asc' },
      },
    },
    orderBy: { number: 'asc' },
  },
  payments: {
    include: { roomStay: { select: { hotelRoom: { select: { name: true } } } } },
    orderBy: { createdAt: 'asc' },
  },
} satisfies Prisma.PosCheckInclude;

type CheckRow = Prisma.PosCheckGetPayload<{ include: typeof checkInclude }>;

/** What a write needs from a locked check. */
const lockInclude = {
  outlet: { select: { code: true, branchId: true, kitchenLocationId: true } },
  lines: {
    include: { menuItem: { select: { stationId: true, recipeId: true } } },
    orderBy: { createdAt: 'asc' },
  },
  discounts: { where: { removedAt: null }, orderBy: { createdAt: 'asc' } },
} satisfies Prisma.PosCheckInclude;

type LockedCheck = Prisma.PosCheckGetPayload<{ include: typeof lockInclude }>;

const kotInclude = {
  station: { select: { name: true } },
  createdBy: { select: { name: true } },
  lines: {
    select: { name: true, quantity: true, note: true, menuItem: { select: { nameAr: true } } },
    orderBy: { createdAt: 'asc' },
  },
} satisfies Prisma.KotInclude;

type KotRow = Prisma.KotGetPayload<{ include: typeof kotInclude }>;

interface TotalsLine {
  id: string;
  category: string;
  quantity: number;
  unitPrice: Prisma.Decimal;
  status: string;
}

interface TotalsDiscount {
  scope: PosDiscountInput['scope'];
  kind: PosDiscountInput['kind'];
  value: Prisma.Decimal;
  category: string | null;
  lineId: string | null;
}

interface Shortfall {
  item: string;
  needed: string;
  drawn: string;
}

/**
 * The restaurant till. Every money rule is decided here, on the server: the screen shows what
 * these answers say. A check is never deleted; a mistake is voided with a reason, and a void
 * after the kitchen ticket or a big discount needs a manager's own email and password.
 */
@Injectable()
export class PosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly ledger: LedgerService,
    private readonly alerts: StockAlertsService,
  ) {}

  // -------------------------------------------------------------------------------------------
  // Reading

  async floor(actor: Actor, outletId: string): Promise<PosFloorRecord> {
    assertCan(actor, 'pos', 'R', 'use the till');
    await this.requireOutlet(actor, outletId);
    const [tables, checks] = await Promise.all([
      this.prisma.diningTable.findMany({
        where: { outletId, active: true },
        orderBy: [{ area: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.posCheck.findMany({
        where: { outletId, status: { in: OPEN_STATUSES } },
        include: summaryInclude,
        orderBy: { openedAt: 'asc' },
      }),
    ]);
    const summaries = checks.map(toSummary);
    const byTable = new Map(
      summaries.filter((row) => row.tableId).map((row) => [row.tableId!, row]),
    );
    return {
      outletId,
      tables: tables
        .map((table) => {
          const check = byTable.get(table.id) ?? null;
          return {
            id: table.id,
            outletId: table.outletId,
            area: table.area,
            name: table.name,
            seats: table.seats,
            active: table.active,
            status: tableStatus(check),
            check,
          };
        })
        .sort((a, b) => a.area.localeCompare(b.area) || naturalCompare(a.name, b.name)),
      openChecks: summaries,
    };
  }

  async list(actor: Actor, query: ListChecksQueryDto): Promise<PosCheckSummary[]> {
    assertCan(actor, 'pos', 'R', 'use the till');
    if (query.outletId) await this.requireOutlet(actor, query.outletId);
    const rows = await this.prisma.posCheck.findMany({
      where: {
        organisationId: actor.organisationId,
        outlet: { branchId: requireBranch(actor) },
        ...(query.outletId ? { outletId: query.outletId } : {}),
        ...(query.status ? { status: query.status } : {}),
      },
      include: summaryInclude,
      orderBy: { openedAt: 'desc' },
      take: 100,
    });
    return rows.map(toSummary);
  }

  async get(actor: Actor, id: string): Promise<PosCheckRecord> {
    assertCan(actor, 'pos', 'R', 'use the till');
    const row = await this.prisma.posCheck.findFirst({
      where: {
        id,
        organisationId: actor.organisationId,
        outlet: { branchId: requireBranch(actor) },
      },
      include: checkInclude,
    });
    if (!row) throw new NotFoundException('That bill was not found.');
    return toRecord(row, await this.settings(this.prisma, actor.organisationId));
  }

  /** Rooms with a guest in them now, in this branch, for a room charge. */
  async openStays(actor: Actor): Promise<PosOpenStayRecord[]> {
    assertCan(actor, 'pos', 'R', 'use the till');
    const stays = await this.prisma.roomStay.findMany({
      where: {
        organisationId: actor.organisationId,
        checkedOutAt: null,
        hotelRoom: { floor: { branchId: requireBranch(actor) } },
      },
      include: { hotelRoom: { include: { floor: { select: { name: true, sortOrder: true } } } } },
      orderBy: { checkedInAt: 'asc' },
    });
    return stays
      .map((stay) => ({
        stayId: stay.id,
        roomName: stay.hotelRoom.name,
        floorName: stay.hotelRoom.floor.name,
        guests: stay.guestsMale + stay.guestsFemale + stay.guestsChildren,
        checkedInAt: stay.checkedInAt.toISOString(),
      }))
      .sort((a, b) => naturalCompare(a.roomName, b.roomName));
  }

  // -------------------------------------------------------------------------------------------
  // Opening and ordering

  async open(actor: Actor, input: OpenCheckDto): Promise<PosCheckRecord> {
    assertCan(actor, 'pos', 'C', 'open a bill');
    const outlet = await this.requireOutlet(actor, input.outletId);
    const coverProblem = coversError(input.covers);
    if (coverProblem) throw new BadRequestException(coverProblem);
    if (input.mode === 'DINE_IN' && !input.tableId) {
      throw new BadRequestException('Choose a table for a dine-in bill.');
    }
    if (input.mode === 'DIRECT' && input.tableId) {
      throw new BadRequestException('A direct sale has no table.');
    }
    if (input.waiterId) {
      const waiter = await this.prisma.posWaiter.findFirst({
        where: { id: input.waiterId, outletId: outlet.id, active: true },
      });
      if (!waiter) throw new BadRequestException('Choose a waiter from this outlet.');
    }
    const sessions = await this.prisma.mealSession.findMany({ where: { outletId: outlet.id } });
    const session = sessionAt(sessions, riyadhClock(new Date()));

    const id = await this.prisma.$transaction(async (tx) => {
      let tableId: string | null = null;
      if (input.tableId) {
        await tx.$executeRaw`SELECT 1 FROM dining_tables WHERE id = ${input.tableId} FOR UPDATE`;
        const table = await tx.diningTable.findFirst({
          where: { id: input.tableId, outletId: outlet.id, active: true },
        });
        if (!table) throw new BadRequestException('Choose a table at this outlet.');
        await assertTableFree(tx, table.id, table.name);
        tableId = table.id;
      }
      const sequence = await nextSequence(tx, actor.organisationId, `POS_CHECK:${outlet.code}`);
      const check = await tx.posCheck.create({
        data: {
          organisationId: actor.organisationId,
          outletId: outlet.id,
          number: posCheckNumber(outlet.code, sequence),
          mode: input.mode,
          tableId,
          waiterId: input.waiterId ?? null,
          covers: input.covers,
          sessionId: session?.id ?? null,
          openedById: actor.id,
        },
      });
      await this.audit.record(tx, {
        userId: actor.id,
        entity: 'PosCheck',
        entityId: check.id,
        action: 'open',
        after: { number: check.number, mode: check.mode, tableId, covers: check.covers },
      });
      return check.id;
    });
    return this.get(actor, id);
  }

  async addLine(actor: Actor, checkId: string, input: AddLineDto): Promise<PosCheckRecord> {
    assertCan(actor, 'pos', 'U', 'add to a bill');
    const quantityProblem = lineQuantityError(input.quantity);
    if (quantityProblem) throw new BadRequestException(quantityProblem);
    const note = input.note?.trim() || null;
    const settings = await this.settings(this.prisma, actor.organisationId);
    await this.prisma.$transaction(async (tx) => {
      const check = await this.lockCheck(tx, actor, checkId);
      const item = await tx.posMenuItem.findFirst({
        where: { id: input.menuItemId, outletId: check.outletId, active: true },
      });
      if (!item) throw new BadRequestException('Choose something on this outlet’s menu.');
      // The same dish again, not yet sent and with no note, adds to the line already there.
      const same = check.lines.find(
        (line) =>
          line.status === 'PENDING' &&
          line.menuItemId === item.id &&
          line.note === null &&
          note === null &&
          line.unitPrice.equals(item.price),
      );
      if (same && same.quantity + input.quantity > 999) {
        throw new BadRequestException('A quantity must be a whole number from 1 to 999.');
      }
      const line = same
        ? await tx.posCheckLine.update({
            where: { id: same.id },
            data: { quantity: same.quantity + input.quantity },
          })
        : await tx.posCheckLine.create({
            data: {
              checkId: check.id,
              menuItemId: item.id,
              name: item.name,
              category: item.category,
              unitPrice: item.price,
              quantity: input.quantity,
              note,
            },
          });
      await this.refreshTotals(tx, check.id, settings, statusAfterChange(check.status));
      await this.audit.record(tx, {
        userId: actor.id,
        entity: 'PosCheck',
        entityId: check.id,
        action: 'add-line',
        after: { lineId: line.id, item: item.code, quantity: line.quantity, note },
      });
    });
    return this.get(actor, checkId);
  }

  async updateLine(
    actor: Actor,
    checkId: string,
    lineId: string,
    input: UpdateLineDto,
  ): Promise<PosCheckRecord> {
    assertCan(actor, 'pos', 'U', 'change a bill');
    if (input.quantity !== undefined) {
      const problem = lineQuantityError(input.quantity);
      if (problem) throw new BadRequestException(problem);
    }
    const settings = await this.settings(this.prisma, actor.organisationId);
    await this.prisma.$transaction(async (tx) => {
      const check = await this.lockCheck(tx, actor, checkId);
      const line = check.lines.find((row) => row.id === lineId);
      if (!line) throw new NotFoundException('That line is not on this bill.');
      if (line.status !== 'PENDING') {
        throw new BadRequestException(
          'This line has gone to the kitchen. Void it with a reason instead.',
        );
      }
      const data = {
        ...(input.quantity === undefined ? {} : { quantity: input.quantity }),
        ...(input.note === undefined ? {} : { note: input.note.trim() || null }),
      };
      await tx.posCheckLine.update({ where: { id: line.id }, data });
      await this.pruneDiscounts(tx, actor, check, settings);
      await this.refreshTotals(tx, check.id, settings, statusAfterChange(check.status));
      await this.audit.record(tx, {
        userId: actor.id,
        entity: 'PosCheck',
        entityId: check.id,
        action: 'change-line',
        before: { lineId, quantity: line.quantity, note: line.note },
        after: { lineId, ...data },
      });
    });
    return this.get(actor, checkId);
  }

  async voidLine(
    actor: Actor,
    checkId: string,
    lineId: string,
    input: VoidDto,
  ): Promise<PosCheckRecord> {
    assertCan(actor, 'pos', 'U', 'void a line');
    const settings = await this.settings(this.prisma, actor.organisationId);
    const reason = await this.requireReason(actor, input.reasonId, ['VOID']);
    await this.prisma.$transaction(async (tx) => {
      const check = await this.lockCheck(tx, actor, checkId);
      const line = check.lines.find((row) => row.id === lineId);
      if (!line) throw new NotFoundException('That line is not on this bill.');
      if (line.status === 'VOIDED') throw new BadRequestException('This line is already voided.');
      const needsManager = voidNeedsApproval({
        settings,
        sentToKitchen: line.status === 'SENT',
        role: actor.role,
      });
      const approverId = needsManager
        ? await this.approverId(tx, actor, input.approval, 'void a line sent to the kitchen')
        : null;
      await tx.posCheckLine.update({
        where: { id: line.id },
        data: {
          status: 'VOIDED',
          voidReasonId: reason.id,
          voidedById: actor.id,
          voidApprovedById: approverId,
          voidedAt: new Date(),
        },
      });
      line.status = 'VOIDED';
      await this.pruneDiscounts(tx, actor, check, settings);
      await this.refreshTotals(tx, check.id, settings, statusAfterChange(check.status));
      await this.audit.record(tx, {
        userId: actor.id,
        entity: 'PosCheck',
        entityId: check.id,
        action: 'void-line',
        after: {
          lineId,
          name: line.name,
          quantity: line.quantity,
          wasSent: line.kotId !== null,
          reason: reason.label,
          approvedById: approverId,
        },
      });
    });
    return this.get(actor, checkId);
  }

  /** One kitchen ticket per station for everything not yet sent. */
  async send(actor: Actor, checkId: string): Promise<PosCheckWithTickets> {
    assertCan(actor, 'pos', 'U', 'send to the kitchen');
    const kotIds = await this.prisma.$transaction(async (tx) => {
      const check = await this.lockCheck(tx, actor, checkId);
      const ids = await this.sendPending(tx, actor, check);
      if (ids.length === 0) throw new BadRequestException('Nothing new to send to the kitchen.');
      return ids;
    });
    return { check: await this.get(actor, checkId), kots: await this.kots(kotIds) };
  }

  // -------------------------------------------------------------------------------------------
  // Discounts

  async addDiscount(actor: Actor, checkId: string, input: AddDiscountDto): Promise<PosCheckRecord> {
    assertCan(actor, 'pos', 'U', 'give a discount');
    const settings = await this.settings(this.prisma, actor.organisationId);
    const reason = await this.requireReason(actor, input.reasonId, ['DISCOUNT', 'COMPLIMENTARY']);
    if (input.kind === 'PERCENT' && !isPercent(input.value)) {
      throw new BadRequestException('A discount percentage must be from 0 to 100.');
    }
    if (new Prisma.Decimal(input.value).lte(0)) {
      throw new BadRequestException('Enter a discount above zero.');
    }
    await this.prisma.$transaction(async (tx) => {
      const check = await this.lockCheck(tx, actor, checkId);
      const live = check.lines.filter((line) => line.status !== 'VOIDED');
      if (live.length === 0) throw new BadRequestException('Add something to the bill first.');
      const category = input.scope === 'CATEGORY' ? input.category?.trim() || '' : null;
      const lineId = input.scope === 'ITEM' ? input.lineId || '' : null;
      if (category !== null && !live.some((line) => line.category === category)) {
        throw new BadRequestException('Choose a category that is on this bill.');
      }
      if (lineId !== null && !live.some((line) => line.id === lineId)) {
        throw new BadRequestException('Choose a line that is on this bill.');
      }
      const next: TotalsDiscount = {
        scope: input.scope,
        kind: input.kind,
        value: new Prisma.Decimal(input.value),
        category,
        lineId,
      };
      const totals = computeTotals(check.lines, [...check.discounts, next], settings);
      const decision = posDiscountDecision({
        settings,
        discountPercent: totals.discountPercent,
        role: actor.role,
        complimentary: reason.kind === 'COMPLIMENTARY',
      });
      if (decision === 'TOO_HIGH') {
        throw new BadRequestException(
          `The bill's discount would be ${totals.discountPercent}%. No one can give more than ${settings.maxDiscountPercent}%.`,
        );
      }
      const approverId =
        decision === 'NEEDS_APPROVAL'
          ? await this.approverId(
              tx,
              actor,
              input.approval,
              `give a ${totals.discountPercent}% discount (your limit is ${settings.cashierDiscountLimitPercent}%)`,
            )
          : null;
      const discount = await tx.posDiscount.create({
        data: {
          checkId: check.id,
          scope: input.scope,
          kind: input.kind,
          value: next.value,
          category,
          lineId,
          reasonId: reason.id,
          appliedById: actor.id,
          approvedById: approverId,
        },
      });
      await this.refreshTotals(tx, check.id, settings, statusAfterChange(check.status));
      await this.audit.record(tx, {
        userId: actor.id,
        entity: 'PosCheck',
        entityId: check.id,
        action: 'add-discount',
        after: {
          discountId: discount.id,
          scope: input.scope,
          kind: input.kind,
          value: input.value,
          category,
          lineId,
          reason: reason.label,
          billDiscountPercent: totals.discountPercent,
          approvedById: approverId,
        },
      });
    });
    return this.get(actor, checkId);
  }

  async removeDiscount(actor: Actor, checkId: string, discountId: string): Promise<PosCheckRecord> {
    assertCan(actor, 'pos', 'U', 'take off a discount');
    const settings = await this.settings(this.prisma, actor.organisationId);
    await this.prisma.$transaction(async (tx) => {
      const check = await this.lockCheck(tx, actor, checkId);
      const discount = check.discounts.find((row) => row.id === discountId);
      if (!discount) throw new NotFoundException('That discount is not on this bill.');
      await tx.posDiscount.update({
        where: { id: discount.id },
        data: { removedAt: new Date(), removedById: actor.id },
      });
      await this.refreshTotals(tx, check.id, settings, statusAfterChange(check.status));
      await this.audit.record(tx, {
        userId: actor.id,
        entity: 'PosCheck',
        entityId: check.id,
        action: 'remove-discount',
        before: { discountId, scope: discount.scope, kind: discount.kind, value: discount.value },
      });
    });
    return this.get(actor, checkId);
  }

  // -------------------------------------------------------------------------------------------
  // Bill, payment, void, move

  /** Prints the bill. Anything not yet sent goes to the kitchen first. */
  async bill(actor: Actor, checkId: string): Promise<PosCheckWithTickets> {
    assertCan(actor, 'pos', 'U', 'print a bill');
    const settings = await this.settings(this.prisma, actor.organisationId);
    const kotIds = await this.prisma.$transaction(async (tx) => {
      const check = await this.lockCheck(tx, actor, checkId);
      if (!check.lines.some((line) => line.status !== 'VOIDED')) {
        throw new BadRequestException('There is nothing on this bill.');
      }
      const ids = await this.sendPending(tx, actor, check);
      const totals = await this.refreshTotals(tx, check.id, settings, 'BILLED');
      await tx.posCheck.update({ where: { id: check.id }, data: { billedAt: new Date() } });
      await this.audit.record(tx, {
        userId: actor.id,
        entity: 'PosCheck',
        entityId: check.id,
        action: 'bill',
        after: { total: totals.total },
      });
      return ids;
    });
    return { check: await this.get(actor, checkId), kots: await this.kots(kotIds) };
  }

  /**
   * Takes payment and closes the bill, all in one transaction: the payments, the stock the food
   * used (FIFO from the outlet's kitchen), each line's cost, and one balanced journal entry.
   * Food already served is never refused for want of stock; a shortfall is recorded instead.
   */
  async settle(actor: Actor, checkId: string, input: SettleDto): Promise<PosCheckWithTickets> {
    assertCan(actor, 'pos', 'U', 'take payment');
    const settings = await this.settings(this.prisma, actor.organisationId);
    const branchId = requireBranch(actor);
    const kotIds = await this.prisma.$transaction(async (tx) => {
      const check = await this.lockCheck(tx, actor, checkId);
      const live = check.lines.filter((line) => line.status !== 'VOIDED');
      if (live.length === 0) throw new BadRequestException('There is nothing on this bill.');

      const totals = computeTotals(check.lines, check.discounts, settings);
      const cover = paymentCover({
        total: totals.total,
        cashPayable: totals.cashPayable,
        payments: input.payments.map((payment) => ({
          tender: payment.tender,
          amount: payment.amount,
          tendered: payment.tendered,
        })),
      });
      if (!cover.ok) throw new BadRequestException(cover.error);

      // Check every payment before anything is written.
      const rows: Prisma.PosPaymentCreateManyInput[] = [];
      for (const payment of input.payments) {
        const base = {
          checkId: check.id,
          tender: payment.tender,
          amount: new Prisma.Decimal(payment.amount),
          reference: payment.reference?.trim() || null,
        };
        if (payment.tender === 'CASH') {
          const tendered = payment.tendered ? new Prisma.Decimal(payment.tendered) : base.amount;
          rows.push({ ...base, tendered, change: tendered.minus(base.amount) });
        } else if (payment.tender === 'CARD') {
          if (!payment.cardLast4) {
            throw new BadRequestException('Enter the last 4 digits of the card.');
          }
          rows.push({ ...base, cardLast4: payment.cardLast4 });
        } else if (payment.tender === 'ONLINE' || payment.tender === 'OTHER') {
          if (!base.reference) {
            throw new BadRequestException('Enter the payment reference.');
          }
          rows.push(base);
        } else {
          const guestName = payment.guestName?.trim();
          if (!payment.roomStayId) throw new BadRequestException('Choose the guest’s room.');
          if (!guestName)
            throw new BadRequestException('Enter the guest’s name for a room charge.');
          const stay = await tx.roomStay.findFirst({
            where: {
              id: payment.roomStayId,
              organisationId: actor.organisationId,
              checkedOutAt: null,
              hotelRoom: { floor: { branchId } },
            },
          });
          if (!stay) {
            throw new BadRequestException(
              'That room has no guest checked in now. Choose another way to pay.',
            );
          }
          rows.push({ ...base, roomStayId: stay.id, guestName });
        }
      }

      const ids = await this.sendPending(tx, actor, check);
      await tx.posPayment.createMany({ data: rows });

      const shortfalls = await this.drawStock(tx, actor, check, live);

      await this.ledger.postFromDocument(tx, actor, {
        organisationId: actor.organisationId,
        karamOrganisationId: actor.organisationId,
        sourceType: 'POS_CHECK',
        sourceId: check.id,
        memo: `Till bill ${check.number}`,
        lines: posCheckPosting({
          taxable: totals.taxable,
          vat: totals.vat,
          roundOff: cover.roundOff,
          payments: input.payments.map((payment) => ({
            tender: payment.tender,
            amount: payment.amount,
          })),
        }),
      });

      await tx.posCheck.update({
        where: { id: check.id },
        data: {
          status: 'SETTLED',
          subtotal: new Prisma.Decimal(totals.subtotal),
          discount: new Prisma.Decimal(totals.discount),
          vat: new Prisma.Decimal(totals.vat),
          total: new Prisma.Decimal(totals.total),
          roundOff: new Prisma.Decimal(cover.roundOff),
          settledAt: new Date(),
          settledById: actor.id,
        },
      });
      await this.audit.record(tx, {
        userId: actor.id,
        entity: 'PosCheck',
        entityId: check.id,
        action: 'settle',
        after: {
          number: check.number,
          total: totals.total,
          roundOff: cover.roundOff,
          change: cover.change,
          payments: input.payments.map((payment) => ({
            tender: payment.tender,
            amount: payment.amount,
          })),
          stockShortfalls: shortfalls,
        },
      });
      return ids;
    });
    return { check: await this.get(actor, checkId), kots: await this.kots(kotIds) };
  }

  async voidCheck(actor: Actor, checkId: string, input: VoidDto): Promise<PosCheckRecord> {
    assertCan(actor, 'pos', 'U', 'void a bill');
    const settings = await this.settings(this.prisma, actor.organisationId);
    const reason = await this.requireReason(actor, input.reasonId, ['VOID']);
    await this.prisma.$transaction(async (tx) => {
      const check = await this.lockCheck(tx, actor, checkId);
      const needsManager = checkVoidNeedsApproval({
        settings,
        lineStatuses: check.lines.map((line) => line.status),
        role: actor.role,
      });
      const approverId = needsManager
        ? await this.approverId(
            tx,
            actor,
            input.approval,
            'void a bill already sent to the kitchen',
          )
        : null;
      await tx.posCheck.update({
        where: { id: check.id },
        data: {
          status: 'VOIDED',
          voidReasonId: reason.id,
          voidedAt: new Date(),
          voidedById: actor.id,
          voidApprovedById: approverId,
        },
      });
      await this.audit.record(tx, {
        userId: actor.id,
        entity: 'PosCheck',
        entityId: check.id,
        action: 'void',
        before: { status: check.status, total: check.total.toFixed(2) },
        after: { status: 'VOIDED', reason: reason.label, approvedById: approverId },
      });
    });
    return this.get(actor, checkId);
  }

  async transfer(actor: Actor, checkId: string, input: TransferDto): Promise<PosCheckRecord> {
    assertCan(actor, 'pos', 'U', 'move a bill');
    await this.prisma.$transaction(async (tx) => {
      const check = await this.lockCheck(tx, actor, checkId);
      if (check.tableId === input.tableId) {
        throw new BadRequestException('The bill is already at that table.');
      }
      await tx.$executeRaw`SELECT 1 FROM dining_tables WHERE id = ${input.tableId} FOR UPDATE`;
      const table = await tx.diningTable.findFirst({
        where: { id: input.tableId, outletId: check.outletId, active: true },
      });
      if (!table) throw new BadRequestException('Choose a table at this outlet.');
      await assertTableFree(tx, table.id, table.name);
      await tx.posCheck.update({
        where: { id: check.id },
        data: { tableId: table.id, mode: 'DINE_IN' },
      });
      await this.audit.record(tx, {
        userId: actor.id,
        entity: 'PosCheck',
        entityId: check.id,
        action: 'transfer',
        before: { tableId: check.tableId },
        after: { tableId: table.id },
      });
    });
    return this.get(actor, checkId);
  }

  // -------------------------------------------------------------------------------------------
  // Helpers

  private async requireOutlet(actor: Actor, outletId: string) {
    const outlet = await this.prisma.outlet.findFirst({
      where: {
        id: outletId,
        organisationId: actor.organisationId,
        branchId: requireBranch(actor),
        active: true,
      },
    });
    if (!outlet) throw new NotFoundException('That outlet was not found in your branch.');
    return outlet;
  }

  private async requireReason(actor: Actor, id: string, kinds: PosReasonKind[]) {
    const reason = await this.prisma.posReason.findFirst({
      where: { id, organisationId: actor.organisationId, active: true, kind: { in: kinds } },
    });
    if (!reason) throw new BadRequestException('Choose a reason from the list.');
    return reason;
  }

  /** Locks the check row until the transaction ends, and refuses one already closed. */
  private async lockCheck(tx: Tx, actor: Actor, id: string): Promise<LockedCheck> {
    await tx.$executeRaw`SELECT 1 FROM pos_checks WHERE id = ${id} FOR UPDATE`;
    const check = await tx.posCheck.findFirst({
      where: {
        id,
        organisationId: actor.organisationId,
        outlet: { branchId: requireBranch(actor) },
      },
      include: lockInclude,
    });
    if (!check) throw new NotFoundException('That bill was not found.');
    const closed = checkClosedError(check.status);
    if (closed) throw new ConflictException(closed);
    return check;
  }

  /**
   * The manager who approved, checked against their own password. The server decides whether
   * approval is needed; a cashier can never skip it.
   */
  private async approverId(
    tx: Tx,
    actor: Actor,
    approval: ApprovalDto | undefined,
    action: string,
  ): Promise<string> {
    if (!approval?.email || !approval.password) {
      throw new ForbiddenException(`${POS_APPROVAL_NEEDED} before you can ${action}.`);
    }
    const user = await tx.user.findUnique({
      where: { email: approval.email.trim().toLowerCase() },
    });
    const matches = await bcrypt.compare(approval.password, user?.passwordHash ?? DUMMY_HASH);
    if (
      !user ||
      !matches ||
      user.status !== 'ACTIVE' ||
      user.organisationId !== actor.organisationId ||
      !canApprovePos(user.role)
    ) {
      throw new ForbiddenException(
        `${POS_APPROVAL_NEEDED}: that email and password are not an outlet manager's.`,
      );
    }
    return user.id;
  }

  private async settings(client: Tx | PrismaService, organisationId: string) {
    const row = await client.posSettings.findUnique({ where: { organisationId } });
    if (!row) return DEFAULT_POS_SETTINGS;
    return {
      vatRatePercent: row.vatRatePercent.toFixed(2),
      pricesIncludeVat: row.pricesIncludeVat,
      cashierDiscountLimitPercent: row.cashierDiscountLimitPercent.toFixed(2),
      maxDiscountPercent: row.maxDiscountPercent.toFixed(2),
      voidAfterKotNeedsApproval: row.voidAfterKotNeedsApproval,
      complimentaryNeedsApproval: row.complimentaryNeedsApproval,
      roundOffStep: row.roundOffStep.toFixed(2) as RoundOffStep,
      sellerName: row.sellerName,
      sellerNameAr: row.sellerNameAr,
      vatNumber: row.vatNumber,
      receiptFooter: row.receiptFooter,
    } satisfies PosSettingsInput;
  }

  /** Recomputes and stores the totals, and the status the check moves to. */
  private async refreshTotals(
    tx: Tx,
    checkId: string,
    settings: PosSettingsInput,
    status: PosCheckStatus,
  ): Promise<PosTotals> {
    const [lines, discounts] = await Promise.all([
      tx.posCheckLine.findMany({ where: { checkId } }),
      tx.posDiscount.findMany({ where: { checkId, removedAt: null } }),
    ]);
    const totals = computeTotals(lines, discounts, settings);
    await tx.posCheck.update({
      where: { id: checkId },
      data: {
        status,
        subtotal: new Prisma.Decimal(totals.subtotal),
        discount: new Prisma.Decimal(totals.discount),
        vat: new Prisma.Decimal(totals.vat),
        total: new Prisma.Decimal(totals.total),
        roundOff: new Prisma.Decimal(totals.roundOff),
      },
    });
    return totals;
  }

  /**
   * After a line is voided or made smaller, a discount can point at nothing or be worth more
   * than what is left. Those discounts come off (recorded), and the cashier gives them again.
   */
  private async pruneDiscounts(
    tx: Tx,
    actor: Actor,
    check: LockedCheck,
    settings: PosSettingsInput,
  ): Promise<void> {
    const lines = await tx.posCheckLine.findMany({ where: { checkId: check.id } });
    const live = lines.filter((line) => line.status !== 'VOIDED');
    const kept: typeof check.discounts = [];
    const dropped: typeof check.discounts = [];
    for (const discount of check.discounts) {
      const points =
        discount.scope === 'BILL'
          ? live.length > 0
          : discount.scope === 'CATEGORY'
            ? live.some((line) => line.category === discount.category)
            : live.some((line) => line.id === discount.lineId);
      (points ? kept : dropped).push(discount);
    }
    if (!tryTotals(lines, kept, settings)) {
      dropped.push(...kept.splice(0));
    }
    if (dropped.length === 0) return;
    await tx.posDiscount.updateMany({
      where: { id: { in: dropped.map((row) => row.id) } },
      data: { removedAt: new Date(), removedById: actor.id },
    });
    await this.audit.record(tx, {
      userId: actor.id,
      entity: 'PosCheck',
      entityId: check.id,
      action: 'remove-discount',
      before: {
        discountIds: dropped.map((row) => row.id),
        why: 'The lines it applied to changed.',
      },
    });
  }

  /** Sends every line not yet sent, one ticket per kitchen station. Returns the ticket ids. */
  private async sendPending(tx: Tx, actor: Actor, check: LockedCheck): Promise<string[]> {
    const pending = check.lines.filter((line) => line.status === 'PENDING');
    if (pending.length === 0) return [];
    const byStation = new Map<string, typeof pending>();
    for (const line of pending) {
      const key = line.menuItem.stationId ?? '';
      byStation.set(key, [...(byStation.get(key) ?? []), line]);
    }
    const ids: string[] = [];
    for (const [stationId, lines] of byStation) {
      const number = await nextSequence(tx, actor.organisationId, `POS_KOT:${check.outlet.code}`);
      const kot = await tx.kot.create({
        data: {
          checkId: check.id,
          stationId: stationId || null,
          number,
          createdById: actor.id,
        },
      });
      await tx.posCheckLine.updateMany({
        where: { id: { in: lines.map((line) => line.id) }, status: 'PENDING' },
        data: { status: 'SENT', kotId: kot.id },
      });
      for (const line of lines) line.status = 'SENT';
      ids.push(kot.id);
    }
    await this.audit.record(tx, {
      userId: actor.id,
      entity: 'PosCheck',
      entityId: check.id,
      action: 'send',
      after: { kotIds: ids, lines: pending.map((line) => line.id) },
    });
    return ids;
  }

  /**
   * Draws each line's recipe from the outlet's kitchen, oldest stock first, and stores the
   * line's cost. A shortfall is drawn as far as stock goes and reported, never refused.
   */
  private async drawStock(
    tx: Tx,
    actor: Actor,
    check: LockedCheck,
    lines: LockedCheck['lines'],
  ): Promise<Shortfall[]> {
    const locationId = check.outlet.kitchenLocationId;
    const recipeIds = [...new Set(lines.map((line) => line.menuItem.recipeId))];
    const recipes = await tx.recipe.findMany({
      where: { id: { in: recipeIds }, organisationId: actor.organisationId },
      include: { lines: { include: { item: true } } },
    });
    const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]));
    const before = await this.alerts.levels(
      tx,
      actor.organisationId,
      check.outlet.branchId,
      recipes.flatMap((recipe) => recipe.lines.map((line) => line.itemId)),
    );
    const location = await tx.stockLocation.findUnique({
      where: { id: locationId },
      select: { name: true },
    });

    const shortfalls: Shortfall[] = [];
    for (const line of lines) {
      const recipe = byId.get(line.menuItem.recipeId);
      let cost = new Prisma.Decimal(0);
      for (const ingredient of recipe?.lines ?? []) {
        const scaled = recipeIngredientQuantity({
          quantityPerPortion: ingredient.quantityPerPortion.toString(),
          portions: String(line.quantity),
          wastagePercent: recipe!.wastagePercent.toString(),
        });
        if (!scaled.ok) continue;
        const needed = new Prisma.Decimal(scaled.batch);
        const layers = await tx.stockLayer.findMany({
          where: {
            organisationId: actor.organisationId,
            itemId: ingredient.itemId,
            locationId,
            quantityBase: { gt: 0 },
          },
          orderBy: [{ receivedOn: 'asc' }, { createdAt: 'asc' }],
        });
        const available = layers.reduce(
          (sum, layer) => sum.plus(layer.quantityBase),
          new Prisma.Decimal(0),
        );
        const take = needed.lt(available) ? needed : available;
        if (take.lt(needed)) {
          shortfalls.push({
            item: `${ingredient.item.name} (${BASE_UNIT_LABELS[ingredient.item.baseUnit]})`,
            needed: needed.toString(),
            drawn: take.toString(),
          });
        }
        if (take.lte(0)) continue;
        const plan = drawFifo(layers, take, {
          item: ingredient.item.name,
          location: location?.name ?? 'the kitchen',
          unit: BASE_UNIT_LABELS[ingredient.item.baseUnit],
        });
        for (const draw of plan.draws) {
          const taken = await tx.stockLayer.updateMany({
            where: { id: draw.layerId, quantityBase: { gte: draw.quantityBase } },
            data: { quantityBase: { decrement: draw.quantityBase } },
          });
          if (taken.count !== 1) {
            throw new ConflictException('Stock changed while the bill was being paid. Try again.');
          }
          await tx.stockMovement.create({
            data: {
              organisationId: actor.organisationId,
              itemId: ingredient.itemId,
              locationId,
              layerId: draw.layerId,
              posCheckLineId: line.id,
              type: 'SALE_USE',
              quantityBase: draw.quantityBase.neg(),
              unitCost: draw.unitCost,
            },
          });
        }
        cost = cost.plus(plan.cost);
      }
      await tx.posCheckLine.update({ where: { id: line.id }, data: { cost } });
    }
    await this.alerts.notifyCrossed(tx, {
      organisationId: actor.organisationId,
      branchId: check.outlet.branchId,
      before,
    });
    return shortfalls;
  }

  private async kots(ids: string[]): Promise<PosKotRecord[]> {
    if (ids.length === 0) return [];
    const rows = await this.prisma.kot.findMany({
      where: { id: { in: ids } },
      include: kotInclude,
      orderBy: { number: 'asc' },
    });
    return rows.map(toKot);
  }
}

// ---------------------------------------------------------------------------------------------

async function nextSequence(tx: Tx, organisationId: string, kind: string): Promise<number> {
  const row = await tx.documentSequence.upsert({
    where: { organisationId_kind: { organisationId, kind } },
    create: { organisationId, kind, lastNumber: 1 },
    update: { lastNumber: { increment: 1 } },
  });
  return row.lastNumber;
}

async function assertTableFree(tx: Tx, tableId: string, tableName: string): Promise<void> {
  const busy = await tx.posCheck.findFirst({
    where: { tableId, status: { in: OPEN_STATUSES } },
    select: { number: true },
  });
  if (busy) {
    throw new ConflictException(`Table ${tableName} already has an open bill, ${busy.number}.`);
  }
}

function totalsInput(
  lines: readonly TotalsLine[],
  discounts: readonly TotalsDiscount[],
  settings: PosSettingsInput,
) {
  return {
    lines: lines
      .filter((line) => line.status !== 'VOIDED')
      .map((line) => ({
        key: line.id,
        category: line.category,
        quantity: line.quantity,
        unitPrice: line.unitPrice.toFixed(2),
      })),
    discounts: discounts.map((discount) => ({
      scope: discount.scope,
      kind: discount.kind,
      value: discount.value.toFixed(2),
      category: discount.category ?? undefined,
      lineKey: discount.lineId ?? undefined,
    })),
    vatRatePercent: settings.vatRatePercent,
    pricesIncludeVat: settings.pricesIncludeVat,
    roundOffStep: settings.roundOffStep,
  };
}

function computeTotals(
  lines: readonly TotalsLine[],
  discounts: readonly TotalsDiscount[],
  settings: PosSettingsInput,
): PosTotals {
  const result = posTotals(totalsInput(lines, discounts, settings));
  if (!result.ok) throw new BadRequestException(result.error);
  return result.totals;
}

function tryTotals(
  lines: readonly TotalsLine[],
  discounts: readonly TotalsDiscount[],
  settings: PosSettingsInput,
): boolean {
  return posTotals(totalsInput(lines, discounts, settings)).ok;
}

function tableStatus(check: PosCheckSummary | null): PosTableStatus {
  if (!check) return 'FREE';
  return check.status === 'BILLED' ? 'BILLED' : 'OCCUPIED';
}

/** Table 2 before Table 10. */
function naturalCompare(left: string, right: string): number {
  return left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' });
}

function toSummary(row: SummaryRow): PosCheckSummary {
  const live = row.lines.filter((line) => line.status !== 'VOIDED');
  return {
    id: row.id,
    number: row.number,
    mode: row.mode,
    status: row.status,
    tableId: row.tableId,
    tableName: row.table?.name ?? null,
    waiterName: row.waiter?.name ?? null,
    covers: row.covers,
    total: row.total.toFixed(2),
    itemCount: live.reduce((sum, line) => sum + line.quantity, 0),
    pendingCount: live.filter((line) => line.status === 'PENDING').length,
    openedAt: row.openedAt.toISOString(),
  };
}

function toKot(row: KotRow | CheckRow['kots'][number]): PosKotRecord {
  return {
    id: row.id,
    number: row.number,
    stationName: row.station?.name ?? null,
    createdAt: row.createdAt.toISOString(),
    createdByName: row.createdBy.name,
    lines: row.lines.map((line) => ({
      name: line.name,
      nameAr: line.menuItem.nameAr,
      quantity: line.quantity,
      note: line.note,
    })),
  };
}

function toRecord(row: CheckRow, settings: PosSettingsInput): PosCheckRecord {
  const computed = posTotals(totalsInput(row.lines, row.discounts, settings));
  const closed = row.status === 'SETTLED' || row.status === 'VOIDED';
  const fallback: PosTotals = {
    lines: [],
    subtotal: row.subtotal.toFixed(2),
    discount: row.discount.toFixed(2),
    taxable: row.subtotal.minus(row.discount).toFixed(2),
    vat: row.vat.toFixed(2),
    total: row.total.toFixed(2),
    roundOff: row.roundOff.toFixed(2),
    cashPayable: row.total.plus(row.roundOff).toFixed(2),
    discountPercent: '0.00',
  };
  const live = computed.ok ? computed.totals : fallback;
  // A paid bill keeps the amounts it was paid at, whatever the settings say now.
  const totals: PosTotals = closed
    ? {
        ...live,
        subtotal: fallback.subtotal,
        discount: fallback.discount,
        taxable: fallback.taxable,
        vat: fallback.vat,
        total: fallback.total,
        roundOff: fallback.roundOff,
        cashPayable: fallback.cashPayable,
      }
    : live;
  const lineTotals = new Map(totals.lines.map((line) => [line.key, line]));
  const liveLines = row.lines.filter((line) => line.status !== 'VOIDED');

  return {
    ...toSummary({ ...row, lines: row.lines }),
    total: totals.total,
    itemCount: liveLines.reduce((sum, line) => sum + line.quantity, 0),
    pendingCount: liveLines.filter((line) => line.status === 'PENDING').length,
    outletId: row.outletId,
    outletName: row.outlet.name,
    outletNameAr: row.outlet.nameAr,
    waiterId: row.waiterId,
    sessionName: row.session?.name ?? null,
    openedByName: row.openedBy.name,
    billedAt: row.billedAt?.toISOString() ?? null,
    settledAt: row.settledAt?.toISOString() ?? null,
    settledByName: row.settledBy?.name ?? null,
    voidReason: row.voidReason?.label ?? null,
    lines: row.lines.map((line) => {
      const money = lineTotals.get(line.id);
      return {
        id: line.id,
        menuItemId: line.menuItemId,
        code: line.menuItem.code,
        name: line.name,
        nameAr: line.menuItem.nameAr,
        category: line.category,
        unitPrice: line.unitPrice.toFixed(2),
        quantity: line.quantity,
        note: line.note,
        status: line.status,
        kotNumber: line.kot?.number ?? null,
        stationName: line.menuItem.station?.name ?? null,
        voidReason: line.voidReason?.label ?? null,
        net: money?.net ?? '0.00',
        discount: money?.discount ?? '0.00',
        total: money?.total ?? '0.00',
        cost: line.cost?.toFixed(2) ?? null,
      };
    }),
    discounts: row.discounts.map((discount) => ({
      id: discount.id,
      scope: discount.scope,
      kind: discount.kind,
      value: discount.value.toFixed(2),
      category: discount.category,
      lineId: discount.lineId,
      reason: discount.reason.label,
      appliedByName: discount.appliedBy.name,
      approvedByName: discount.approvedBy?.name ?? null,
    })),
    kots: row.kots.map(toKot),
    payments: row.payments.map((payment) => ({
      id: payment.id,
      tender: payment.tender,
      amount: payment.amount.toFixed(2),
      tendered: payment.tendered?.toFixed(2) ?? null,
      change: payment.change?.toFixed(2) ?? null,
      cardLast4: payment.cardLast4,
      roomName: payment.roomStay?.hotelRoom.name ?? null,
      guestName: payment.guestName,
      reference: payment.reference,
    })),
    totals,
    seller: {
      name: settings.sellerName,
      nameAr: settings.sellerNameAr,
      vatNumber: settings.vatNumber,
      vatRatePercent: settings.vatRatePercent,
      footer: settings.receiptFooter,
    },
  };
}
