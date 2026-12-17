import {
  DEFAULT_POS_SETTINGS,
  can,
  mealSessionError,
  menuCodeError,
  posSettingsError,
  type Actor,
  type DiningTableRecord,
  type KitchenStationRecord,
  type MealSessionRecord,
  type OutletRecord,
  type PosMenuItemRecord,
  type PosReasonRecord,
  type PosSettingsInput,
  type PosSettingsRecord,
  type PosWaiterRecord,
  type RoundOffStep,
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
import { rethrowUnique } from '../common/prisma-error';
import { PrismaService } from '../prisma/prisma.service';

import type {
  CreateMenuItemDto,
  CreateOutletDto,
  CreateReasonDto,
  CreateSessionDto,
  CreateStationDto,
  CreateTableDto,
  CreateWaiterDto,
  UpdateMenuItemDto,
  UpdateOutletDto,
  UpdatePosSettingsDto,
  UpdateReasonDto,
  UpdateSessionDto,
  UpdateStationDto,
  UpdateTableDto,
  UpdateWaiterDto,
} from './pos-setup.dto';

const outletInclude = {
  kitchenLocation: { select: { name: true } },
} satisfies Prisma.OutletInclude;

type OutletRow = Prisma.OutletGetPayload<{ include: typeof outletInclude }>;

const menuInclude = {
  recipe: { select: { name: true } },
  station: { select: { name: true } },
} satisfies Prisma.PosMenuItemInclude;

type MenuRow = Prisma.PosMenuItemGetPayload<{ include: typeof menuInclude }>;

type Tx = Prisma.TransactionClient;

/**
 * Everything an outlet's till is built from, and the controls it obeys. Only the administrator
 * changes these; a cashier and an outlet manager read them, because the till needs the menu,
 * the tables, and the limits to work.
 */
@Injectable()
export class PosSetupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // -------------------------------------------------------------------------------------------
  // Settings

  async getSettings(actor: Actor): Promise<PosSettingsRecord> {
    assertRead(actor);
    const row = await this.prisma.posSettings.findUnique({
      where: { organisationId: actor.organisationId },
      include: { updatedBy: { select: { name: true } } },
    });
    if (!row) return { ...DEFAULT_POS_SETTINGS, updatedAt: null, updatedByName: null };
    return {
      ...toSettings(row),
      updatedAt: row.updatedAt.toISOString(),
      updatedByName: row.updatedBy?.name ?? null,
    };
  }

  async updateSettings(actor: Actor, input: UpdatePosSettingsDto): Promise<PosSettingsRecord> {
    assertCan(actor, 'pos_setup', 'U', 'change the sales settings');
    const next: PosSettingsInput = {
      ...input,
      sellerName: input.sellerName.trim(),
      sellerNameAr: input.sellerNameAr.trim(),
      vatNumber: input.vatNumber.trim(),
      receiptFooter: input.receiptFooter.trim(),
    };
    const problem = posSettingsError(next);
    if (problem) throw new BadRequestException(problem);
    const before = await this.getSettings(actor);
    const data = {
      vatRatePercent: next.vatRatePercent,
      pricesIncludeVat: next.pricesIncludeVat,
      cashierDiscountLimitPercent: next.cashierDiscountLimitPercent,
      maxDiscountPercent: next.maxDiscountPercent,
      voidAfterKotNeedsApproval: next.voidAfterKotNeedsApproval,
      complimentaryNeedsApproval: next.complimentaryNeedsApproval,
      roundOffStep: next.roundOffStep,
      sellerName: next.sellerName,
      sellerNameAr: next.sellerNameAr,
      vatNumber: next.vatNumber,
      receiptFooter: next.receiptFooter,
      updatedById: actor.id,
    };
    await this.prisma.$transaction(async (tx) => {
      const saved = await tx.posSettings.upsert({
        where: { organisationId: actor.organisationId },
        create: { organisationId: actor.organisationId, ...data },
        update: data,
      });
      await this.audit.record(tx, {
        userId: actor.id,
        entity: 'PosSettings',
        entityId: saved.id,
        action: 'update',
        before,
        after: toSettings(saved),
      });
    });
    return this.getSettings(actor);
  }

  // -------------------------------------------------------------------------------------------
  // Outlets

  async listOutlets(actor: Actor): Promise<OutletRecord[]> {
    assertRead(actor);
    const rows = await this.prisma.outlet.findMany({
      where: { organisationId: actor.organisationId, branchId: requireBranch(actor) },
      include: outletInclude,
      orderBy: { name: 'asc' },
    });
    return rows.map(toOutlet);
  }

  async createOutlet(actor: Actor, input: CreateOutletDto): Promise<OutletRecord> {
    assertCan(actor, 'pos_setup', 'C', 'add an outlet');
    const branchId = requireBranch(actor);
    const code = input.code.trim().toUpperCase();
    if (!/^[A-Z0-9-]{1,20}$/.test(code)) {
      throw new BadRequestException('An outlet code is 1 to 20 letters, digits, or dashes.');
    }
    const name = requireText(input.name, 'Enter the outlet name.');
    await this.requireKitchen(actor, branchId, input.kitchenLocationId);
    return this.write(
      'Outlet',
      actor,
      async (tx) =>
        tx.outlet.create({
          data: {
            organisationId: actor.organisationId,
            branchId,
            code,
            name,
            nameAr: optionalText(input.nameAr),
            kitchenLocationId: input.kitchenLocationId,
            receiptPrinter: optionalText(input.receiptPrinter),
          },
          include: outletInclude,
        }),
      toOutlet,
      'That outlet code is already used.',
    );
  }

  async updateOutlet(actor: Actor, id: string, input: UpdateOutletDto): Promise<OutletRecord> {
    assertCan(actor, 'pos_setup', 'U', 'change an outlet');
    const existing = await this.requireOutlet(actor, id);
    if (input.kitchenLocationId) {
      await this.requireKitchen(actor, existing.branchId, input.kitchenLocationId);
    }
    return this.write(
      'Outlet',
      actor,
      async (tx) =>
        tx.outlet.update({
          where: { id },
          data: {
            ...(input.name === undefined
              ? {}
              : { name: requireText(input.name, 'Enter the outlet name.') }),
            ...(input.nameAr === undefined ? {} : { nameAr: optionalText(input.nameAr) }),
            ...(input.kitchenLocationId ? { kitchenLocationId: input.kitchenLocationId } : {}),
            ...(input.receiptPrinter === undefined
              ? {}
              : { receiptPrinter: optionalText(input.receiptPrinter) }),
            ...(input.active === undefined ? {} : { active: input.active }),
          },
          include: outletInclude,
        }),
      toOutlet,
      'That outlet name is already used.',
      toOutlet(existing),
    );
  }

  // -------------------------------------------------------------------------------------------
  // Tables

  async listTables(actor: Actor, outletId: string): Promise<DiningTableRecord[]> {
    assertRead(actor);
    await this.requireOutlet(actor, outletId);
    const rows = await this.prisma.diningTable.findMany({
      where: { outletId },
      orderBy: [{ area: 'asc' }, { name: 'asc' }],
    });
    return rows.map(toTable);
  }

  async createTable(
    actor: Actor,
    outletId: string,
    input: CreateTableDto,
  ): Promise<DiningTableRecord> {
    assertCan(actor, 'pos_setup', 'C', 'add a table');
    await this.requireOutlet(actor, outletId);
    return this.write(
      'DiningTable',
      actor,
      (tx) =>
        tx.diningTable.create({
          data: {
            outletId,
            area: requireText(input.area, 'Enter where the table stands, such as Hall.'),
            name: requireText(input.name, 'Enter the table name.'),
            seats: input.seats,
          },
        }),
      toTable,
      'That table name is already used at this outlet.',
    );
  }

  async updateTable(actor: Actor, id: string, input: UpdateTableDto): Promise<DiningTableRecord> {
    assertCan(actor, 'pos_setup', 'U', 'change a table');
    const existing = await this.prisma.diningTable.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('That table was not found.');
    await this.requireOutlet(actor, existing.outletId);
    return this.write(
      'DiningTable',
      actor,
      (tx) =>
        tx.diningTable.update({
          where: { id },
          data: {
            ...(input.area === undefined
              ? {}
              : { area: requireText(input.area, 'Enter the area.') }),
            ...(input.name === undefined
              ? {}
              : { name: requireText(input.name, 'Enter the table name.') }),
            ...(input.seats === undefined ? {} : { seats: input.seats }),
            ...(input.active === undefined ? {} : { active: input.active }),
          },
        }),
      toTable,
      'That table name is already used at this outlet.',
      toTable(existing),
    );
  }

  // -------------------------------------------------------------------------------------------
  // Meal sessions

  async listSessions(actor: Actor, outletId: string): Promise<MealSessionRecord[]> {
    assertRead(actor);
    await this.requireOutlet(actor, outletId);
    const rows = await this.prisma.mealSession.findMany({
      where: { outletId },
      orderBy: { startsAt: 'asc' },
    });
    return rows.map(toSession);
  }

  async createSession(
    actor: Actor,
    outletId: string,
    input: CreateSessionDto,
  ): Promise<MealSessionRecord> {
    assertCan(actor, 'pos_setup', 'C', 'add a meal session');
    await this.requireOutlet(actor, outletId);
    const problem = mealSessionError(input.startsAt, input.endsAt);
    if (problem) throw new BadRequestException(problem);
    return this.write(
      'MealSession',
      actor,
      (tx) =>
        tx.mealSession.create({
          data: {
            outletId,
            name: requireText(input.name, 'Enter the session name, such as Lunch.'),
            startsAt: input.startsAt,
            endsAt: input.endsAt,
          },
        }),
      toSession,
      'That session name is already used at this outlet.',
    );
  }

  async updateSession(
    actor: Actor,
    id: string,
    input: UpdateSessionDto,
  ): Promise<MealSessionRecord> {
    assertCan(actor, 'pos_setup', 'U', 'change a meal session');
    const existing = await this.prisma.mealSession.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('That meal session was not found.');
    await this.requireOutlet(actor, existing.outletId);
    const problem = mealSessionError(
      input.startsAt ?? existing.startsAt,
      input.endsAt ?? existing.endsAt,
    );
    if (problem) throw new BadRequestException(problem);
    return this.write(
      'MealSession',
      actor,
      (tx) =>
        tx.mealSession.update({
          where: { id },
          data: {
            ...(input.name === undefined
              ? {}
              : { name: requireText(input.name, 'Enter the session name.') }),
            ...(input.startsAt === undefined ? {} : { startsAt: input.startsAt }),
            ...(input.endsAt === undefined ? {} : { endsAt: input.endsAt }),
            ...(input.active === undefined ? {} : { active: input.active }),
          },
        }),
      toSession,
      'That session name is already used at this outlet.',
      toSession(existing),
    );
  }

  // -------------------------------------------------------------------------------------------
  // Kitchen stations

  async listStations(actor: Actor, outletId: string): Promise<KitchenStationRecord[]> {
    assertRead(actor);
    await this.requireOutlet(actor, outletId);
    const rows = await this.prisma.kitchenStation.findMany({
      where: { outletId },
      orderBy: { name: 'asc' },
    });
    return rows.map(toStation);
  }

  async createStation(
    actor: Actor,
    outletId: string,
    input: CreateStationDto,
  ): Promise<KitchenStationRecord> {
    assertCan(actor, 'pos_setup', 'C', 'add a kitchen station');
    await this.requireOutlet(actor, outletId);
    return this.write(
      'KitchenStation',
      actor,
      (tx) =>
        tx.kitchenStation.create({
          data: {
            outletId,
            name: requireText(input.name, 'Enter the station name, such as Grill.'),
            printer: optionalText(input.printer),
          },
        }),
      toStation,
      'That station name is already used at this outlet.',
    );
  }

  async updateStation(
    actor: Actor,
    id: string,
    input: UpdateStationDto,
  ): Promise<KitchenStationRecord> {
    assertCan(actor, 'pos_setup', 'U', 'change a kitchen station');
    const existing = await this.prisma.kitchenStation.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('That kitchen station was not found.');
    await this.requireOutlet(actor, existing.outletId);
    if (input.active === false) {
      const items = await this.prisma.posMenuItem.count({ where: { stationId: id, active: true } });
      if (items > 0) {
        throw new BadRequestException('Move the menu items off this station first.');
      }
    }
    return this.write(
      'KitchenStation',
      actor,
      (tx) =>
        tx.kitchenStation.update({
          where: { id },
          data: {
            ...(input.name === undefined
              ? {}
              : { name: requireText(input.name, 'Enter the station name.') }),
            ...(input.printer === undefined ? {} : { printer: optionalText(input.printer) }),
            ...(input.active === undefined ? {} : { active: input.active }),
          },
        }),
      toStation,
      'That station name is already used at this outlet.',
      toStation(existing),
    );
  }

  // -------------------------------------------------------------------------------------------
  // Menu

  async listMenu(actor: Actor, outletId: string): Promise<PosMenuItemRecord[]> {
    assertRead(actor);
    await this.requireOutlet(actor, outletId);
    const rows = await this.prisma.posMenuItem.findMany({
      where: { outletId },
      include: menuInclude,
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    });
    return rows.map(toMenuItem);
  }

  async createMenuItem(
    actor: Actor,
    outletId: string,
    input: CreateMenuItemDto,
  ): Promise<PosMenuItemRecord> {
    assertCan(actor, 'pos_setup', 'C', 'add a menu item');
    await this.requireOutlet(actor, outletId);
    const codeProblem = menuCodeError(input.code);
    if (codeProblem) throw new BadRequestException(codeProblem);
    await this.requireApprovedRecipe(actor, input.recipeId);
    if (input.stationId) await this.requireStation(outletId, input.stationId);
    return this.write(
      'PosMenuItem',
      actor,
      (tx) =>
        tx.posMenuItem.create({
          data: {
            outletId,
            recipeId: input.recipeId,
            code: input.code.trim().toUpperCase(),
            name: requireText(input.name, 'Enter the name shown on the menu.'),
            nameAr: optionalText(input.nameAr),
            category: requireText(input.category, 'Enter the menu category, such as Mains.'),
            price: input.price,
            stationId: input.stationId || null,
          },
          include: menuInclude,
        }),
      toMenuItem,
      'That menu code is already used at this outlet.',
    );
  }

  async updateMenuItem(
    actor: Actor,
    id: string,
    input: UpdateMenuItemDto,
  ): Promise<PosMenuItemRecord> {
    assertCan(actor, 'pos_setup', 'U', 'change a menu item');
    const existing = await this.prisma.posMenuItem.findUnique({
      where: { id },
      include: menuInclude,
    });
    if (!existing) throw new NotFoundException('That menu item was not found.');
    await this.requireOutlet(actor, existing.outletId);
    if (input.stationId) await this.requireStation(existing.outletId, input.stationId);
    return this.write(
      'PosMenuItem',
      actor,
      (tx) =>
        tx.posMenuItem.update({
          where: { id },
          data: {
            ...(input.name === undefined
              ? {}
              : { name: requireText(input.name, 'Enter the menu name.') }),
            ...(input.nameAr === undefined ? {} : { nameAr: optionalText(input.nameAr) }),
            ...(input.category === undefined
              ? {}
              : { category: requireText(input.category, 'Enter the menu category.') }),
            ...(input.price === undefined ? {} : { price: input.price }),
            ...(input.stationId === undefined ? {} : { stationId: input.stationId || null }),
            ...(input.active === undefined ? {} : { active: input.active }),
          },
          include: menuInclude,
        }),
      toMenuItem,
      'That menu code is already used at this outlet.',
      toMenuItem(existing),
    );
  }

  // -------------------------------------------------------------------------------------------
  // Waiters

  async listWaiters(actor: Actor, outletId: string): Promise<PosWaiterRecord[]> {
    assertRead(actor);
    await this.requireOutlet(actor, outletId);
    const rows = await this.prisma.posWaiter.findMany({
      where: { outletId },
      orderBy: { name: 'asc' },
    });
    return rows.map(toWaiter);
  }

  async createWaiter(
    actor: Actor,
    outletId: string,
    input: CreateWaiterDto,
  ): Promise<PosWaiterRecord> {
    assertCan(actor, 'pos_setup', 'C', 'add a waiter');
    await this.requireOutlet(actor, outletId);
    return this.write(
      'PosWaiter',
      actor,
      (tx) =>
        tx.posWaiter.create({
          data: { outletId, name: requireText(input.name, 'Enter the waiter name.') },
        }),
      toWaiter,
      'That waiter is already on the list for this outlet.',
    );
  }

  async updateWaiter(actor: Actor, id: string, input: UpdateWaiterDto): Promise<PosWaiterRecord> {
    assertCan(actor, 'pos_setup', 'U', 'change a waiter');
    const existing = await this.prisma.posWaiter.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('That waiter was not found.');
    await this.requireOutlet(actor, existing.outletId);
    return this.write(
      'PosWaiter',
      actor,
      (tx) =>
        tx.posWaiter.update({
          where: { id },
          data: {
            ...(input.name === undefined
              ? {}
              : { name: requireText(input.name, 'Enter the waiter name.') }),
            ...(input.active === undefined ? {} : { active: input.active }),
          },
        }),
      toWaiter,
      'That waiter is already on the list for this outlet.',
      toWaiter(existing),
    );
  }

  // -------------------------------------------------------------------------------------------
  // Reasons

  async listReasons(actor: Actor): Promise<PosReasonRecord[]> {
    assertRead(actor);
    const rows = await this.prisma.posReason.findMany({
      where: { organisationId: actor.organisationId },
      orderBy: [{ kind: 'asc' }, { label: 'asc' }],
    });
    return rows.map(toReason);
  }

  async createReason(actor: Actor, input: CreateReasonDto): Promise<PosReasonRecord> {
    assertCan(actor, 'pos_setup', 'C', 'add a reason');
    return this.write(
      'PosReason',
      actor,
      (tx) =>
        tx.posReason.create({
          data: {
            organisationId: actor.organisationId,
            kind: input.kind,
            label: requireText(input.label, 'Enter the reason.'),
            labelAr: optionalText(input.labelAr),
          },
        }),
      toReason,
      'That reason is already on the list.',
    );
  }

  async updateReason(actor: Actor, id: string, input: UpdateReasonDto): Promise<PosReasonRecord> {
    assertCan(actor, 'pos_setup', 'U', 'change a reason');
    const existing = await this.prisma.posReason.findFirst({
      where: { id, organisationId: actor.organisationId },
    });
    if (!existing) throw new NotFoundException('That reason was not found.');
    return this.write(
      'PosReason',
      actor,
      (tx) =>
        tx.posReason.update({
          where: { id },
          data: {
            ...(input.label === undefined
              ? {}
              : { label: requireText(input.label, 'Enter the reason.') }),
            ...(input.labelAr === undefined ? {} : { labelAr: optionalText(input.labelAr) }),
            ...(input.active === undefined ? {} : { active: input.active }),
          },
        }),
      toReason,
      'That reason is already on the list.',
      toReason(existing),
    );
  }

  // -------------------------------------------------------------------------------------------
  // Helpers

  /** Writes one row and its audit entry together. A duplicate name becomes a clear message. */
  private async write<Row extends { id: string }, Out>(
    entity: string,
    actor: Actor,
    run: (tx: Tx) => Promise<Row>,
    map: (row: Row) => Out,
    duplicateMessage: string,
    before?: Out,
  ): Promise<Out> {
    try {
      const saved = await this.prisma.$transaction(async (tx) => {
        const row = await run(tx);
        await this.audit.record(tx, {
          userId: actor.id,
          entity,
          entityId: row.id,
          action: before === undefined ? 'create' : 'update',
          ...(before === undefined ? {} : { before }),
          after: map(row),
        });
        return row;
      });
      return map(saved);
    } catch (error) {
      rethrowUnique(error, duplicateMessage);
    }
  }

  /** An outlet in the actor's organisation and working branch. */
  private async requireOutlet(actor: Actor, id: string): Promise<OutletRow> {
    const outlet = await this.prisma.outlet.findFirst({
      where: { id, organisationId: actor.organisationId, branchId: requireBranch(actor) },
      include: outletInclude,
    });
    if (!outlet) throw new NotFoundException('That outlet was not found in this branch.');
    return outlet;
  }

  private async requireKitchen(actor: Actor, branchId: string, locationId: string): Promise<void> {
    const location = await this.prisma.stockLocation.findFirst({
      where: { id: locationId, organisationId: actor.organisationId, branchId, active: true },
      select: { type: true },
    });
    if (!location) throw new BadRequestException('Choose a kitchen location in this branch.');
    if (location.type !== 'KITCHEN') {
      throw new BadRequestException('An outlet draws its stock from a kitchen location.');
    }
  }

  private async requireApprovedRecipe(actor: Actor, recipeId: string): Promise<void> {
    const recipe = await this.prisma.recipe.findFirst({
      where: { id: recipeId, organisationId: actor.organisationId, active: true },
      select: { status: true },
    });
    if (!recipe) throw new BadRequestException('Choose a recipe from the list.');
    if (recipe.status !== 'APPROVED') {
      throw new BadRequestException('Only an approved recipe can go on the menu.');
    }
  }

  private async requireStation(outletId: string, stationId: string): Promise<void> {
    const station = await this.prisma.kitchenStation.findFirst({
      where: { id: stationId, outletId, active: true },
      select: { id: true },
    });
    if (!station) throw new BadRequestException('Choose a kitchen station at this outlet.');
  }
}

/** Reading the set-up: the administrator, and anyone who works a till. */
function assertRead(actor: Actor): void {
  if (!can(actor.role, 'pos_setup', 'R') && !can(actor.role, 'pos', 'R')) {
    throw new ForbiddenException('You cannot view the sales set-up.');
  }
}

function requireText(value: string, message: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new BadRequestException(message);
  return trimmed;
}

function optionalText(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed ? trimmed : null;
}

function percent(value: Prisma.Decimal): string {
  return value.toFixed(2);
}

function toSettings(row: {
  vatRatePercent: Prisma.Decimal;
  pricesIncludeVat: boolean;
  cashierDiscountLimitPercent: Prisma.Decimal;
  maxDiscountPercent: Prisma.Decimal;
  voidAfterKotNeedsApproval: boolean;
  complimentaryNeedsApproval: boolean;
  roundOffStep: Prisma.Decimal;
  sellerName: string;
  sellerNameAr: string;
  vatNumber: string;
  receiptFooter: string;
}): PosSettingsInput {
  return {
    vatRatePercent: percent(row.vatRatePercent),
    pricesIncludeVat: row.pricesIncludeVat,
    cashierDiscountLimitPercent: percent(row.cashierDiscountLimitPercent),
    maxDiscountPercent: percent(row.maxDiscountPercent),
    voidAfterKotNeedsApproval: row.voidAfterKotNeedsApproval,
    complimentaryNeedsApproval: row.complimentaryNeedsApproval,
    roundOffStep: row.roundOffStep.toFixed(2) as RoundOffStep,
    sellerName: row.sellerName,
    sellerNameAr: row.sellerNameAr,
    vatNumber: row.vatNumber,
    receiptFooter: row.receiptFooter,
  };
}

function toOutlet(row: OutletRow): OutletRecord {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    nameAr: row.nameAr,
    branchId: row.branchId,
    kitchenLocationId: row.kitchenLocationId,
    kitchenLocationName: row.kitchenLocation.name,
    receiptPrinter: row.receiptPrinter,
    active: row.active,
  };
}

function toTable(row: {
  id: string;
  outletId: string;
  area: string;
  name: string;
  seats: number;
  active: boolean;
}): DiningTableRecord {
  return {
    id: row.id,
    outletId: row.outletId,
    area: row.area,
    name: row.name,
    seats: row.seats,
    active: row.active,
  };
}

function toSession(row: {
  id: string;
  outletId: string;
  name: string;
  startsAt: string;
  endsAt: string;
  active: boolean;
}): MealSessionRecord {
  return {
    id: row.id,
    outletId: row.outletId,
    name: row.name,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    active: row.active,
  };
}

function toStation(row: {
  id: string;
  outletId: string;
  name: string;
  printer: string | null;
  active: boolean;
}): KitchenStationRecord {
  return {
    id: row.id,
    outletId: row.outletId,
    name: row.name,
    printer: row.printer,
    active: row.active,
  };
}

function toMenuItem(row: MenuRow): PosMenuItemRecord {
  return {
    id: row.id,
    outletId: row.outletId,
    recipeId: row.recipeId,
    recipeName: row.recipe.name,
    code: row.code,
    name: row.name,
    nameAr: row.nameAr,
    category: row.category,
    price: row.price.toFixed(2),
    stationId: row.stationId,
    stationName: row.station?.name ?? null,
    active: row.active,
  };
}

function toWaiter(row: {
  id: string;
  outletId: string;
  name: string;
  active: boolean;
}): PosWaiterRecord {
  return { id: row.id, outletId: row.outletId, name: row.name, active: row.active };
}

function toReason(row: {
  id: string;
  kind: PosReasonRecord['kind'];
  label: string;
  labelAr: string | null;
  active: boolean;
}): PosReasonRecord {
  return { id: row.id, kind: row.kind, label: row.label, labelAr: row.labelAr, active: row.active };
}
