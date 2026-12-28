import {
  can,
  type Actor,
  type ItemGroupRecord,
  type MajorGroupRecord,
  type OverGroupRecord,
  type UnitOfMeasureRecord,
} from '@knazawy/shared';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { AuditService } from '../audit/audit.service';
import { assertCan } from '../auth/permissions';
import { parsePositiveDecimal } from '../common/decimal';
import { rethrowUnique } from '../common/prisma-error';
import { PrismaService } from '../prisma/prisma.service';

import type {
  CreateItemGroupDto,
  CreateMajorGroupDto,
  CreateOverGroupDto,
  CreateUomDto,
  UpdateItemGroupDto,
  UpdateMajorGroupDto,
  UpdateOverGroupDto,
  UpdateUomDto,
} from './catalogue.dto';

const majorInclude = { overGroup: true } satisfies Prisma.MajorGroupInclude;
const itemGroupInclude = {
  majorGroup: { include: { overGroup: true } },
} satisfies Prisma.ItemGroupInclude;

type MajorRow = Prisma.MajorGroupGetPayload<{ include: typeof majorInclude }>;
type ItemGroupRow = Prisma.ItemGroupGetPayload<{ include: typeof itemGroupInclude }>;

@Injectable()
export class CatalogueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private assertCanRead(actor: Actor): void {
    if (!can(actor.role, 'recipes', 'R')) assertCan(actor, 'stock', 'R', 'view catalogue');
  }

  // ---- Units of Measure ----

  async listUoms(actor: Actor, includeArchived: boolean): Promise<UnitOfMeasureRecord[]> {
    this.assertCanRead(actor);
    const rows = await this.prisma.unitOfMeasure.findMany({
      where: {
        organisationId: actor.organisationId,
        ...(includeArchived ? {} : { active: true }),
      },
      orderBy: [{ category: 'asc' }, { code: 'asc' }],
    });
    return rows.map(toUom);
  }

  async createUom(actor: Actor, input: CreateUomDto): Promise<UnitOfMeasureRecord> {
    assertCan(actor, 'stock', 'C', 'add units of measure');
    const code = input.code.trim().toUpperCase();
    const conversionFactor = parsePositiveDecimal(
      input.conversionFactor,
      'Enter a conversion factor above zero.',
    );
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const row = await tx.unitOfMeasure.create({
          data: {
            organisationId: actor.organisationId,
            code,
            description: input.description.trim(),
            category: input.category,
            baseUnit: input.baseUnit,
            conversionFactor,
          },
        });
        await this.audit.record(tx, {
          userId: actor.id,
          entity: 'UnitOfMeasure',
          entityId: row.id,
          action: 'create',
          after: toUom(row),
        });
        return row;
      });
      return toUom(created);
    } catch (error) {
      rethrowUnique(error, 'That unit code is already used.');
    }
  }

  async updateUom(actor: Actor, id: string, input: UpdateUomDto): Promise<UnitOfMeasureRecord> {
    assertCan(actor, 'stock', 'U', 'change units of measure');
    const existing = await this.prisma.unitOfMeasure.findFirst({
      where: { id, organisationId: actor.organisationId },
    });
    if (!existing) throw new NotFoundException('That unit of measure is not on the list.');
    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const row = await tx.unitOfMeasure.update({
          where: { id: existing.id },
          data: {
            ...(input.code === undefined ? {} : { code: input.code.trim().toUpperCase() }),
            ...(input.description === undefined ? {} : { description: input.description.trim() }),
            ...(input.category === undefined ? {} : { category: input.category }),
            ...(input.baseUnit === undefined ? {} : { baseUnit: input.baseUnit }),
            ...(input.conversionFactor === undefined
              ? {}
              : {
                  conversionFactor: parsePositiveDecimal(
                    input.conversionFactor,
                    'Enter a conversion factor above zero.',
                  ),
                }),
            ...(input.active === undefined ? {} : { active: input.active }),
          },
        });
        await this.audit.record(tx, {
          userId: actor.id,
          entity: 'UnitOfMeasure',
          entityId: row.id,
          action: 'update',
          before: toUom(existing),
          after: toUom(row),
        });
        return row;
      });
      return toUom(updated);
    } catch (error) {
      rethrowUnique(error, 'That unit code is already used.');
    }
  }

  // ---- Over Groups ----

  async listOverGroups(actor: Actor, includeArchived: boolean): Promise<OverGroupRecord[]> {
    this.assertCanRead(actor);
    const rows = await this.prisma.overGroup.findMany({
      where: {
        organisationId: actor.organisationId,
        ...(includeArchived ? {} : { active: true }),
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return rows.map(toOverGroup);
  }

  async createOverGroup(actor: Actor, input: CreateOverGroupDto): Promise<OverGroupRecord> {
    assertCan(actor, 'stock', 'C', 'add over groups');
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const row = await tx.overGroup.create({
          data: {
            organisationId: actor.organisationId,
            name: input.name.trim(),
            sortOrder: input.sortOrder ?? 0,
          },
        });
        await this.audit.record(tx, {
          userId: actor.id,
          entity: 'OverGroup',
          entityId: row.id,
          action: 'create',
          after: toOverGroup(row),
        });
        return row;
      });
      return toOverGroup(created);
    } catch (error) {
      rethrowUnique(error, 'That over group name is already used.');
    }
  }

  async updateOverGroup(
    actor: Actor,
    id: string,
    input: UpdateOverGroupDto,
  ): Promise<OverGroupRecord> {
    assertCan(actor, 'stock', 'U', 'change over groups');
    const existing = await this.prisma.overGroup.findFirst({
      where: { id, organisationId: actor.organisationId },
    });
    if (!existing) throw new NotFoundException('That over group is not on the list.');
    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const row = await tx.overGroup.update({
          where: { id: existing.id },
          data: {
            ...(input.name === undefined ? {} : { name: input.name.trim() }),
            ...(input.sortOrder === undefined ? {} : { sortOrder: input.sortOrder }),
            ...(input.active === undefined ? {} : { active: input.active }),
          },
        });
        await this.audit.record(tx, {
          userId: actor.id,
          entity: 'OverGroup',
          entityId: row.id,
          action: 'update',
          before: toOverGroup(existing),
          after: toOverGroup(row),
        });
        return row;
      });
      return toOverGroup(updated);
    } catch (error) {
      rethrowUnique(error, 'That over group name is already used.');
    }
  }

  // ---- Major Groups ----

  async listMajorGroups(actor: Actor, includeArchived: boolean): Promise<MajorGroupRecord[]> {
    this.assertCanRead(actor);
    const rows = await this.prisma.majorGroup.findMany({
      where: {
        organisationId: actor.organisationId,
        ...(includeArchived ? {} : { active: true }),
      },
      include: majorInclude,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return rows.map(toMajorGroup);
  }

  async createMajorGroup(actor: Actor, input: CreateMajorGroupDto): Promise<MajorGroupRecord> {
    assertCan(actor, 'stock', 'C', 'add major groups');
    const overGroup = await this.prisma.overGroup.findFirst({
      where: { id: input.overGroupId, organisationId: actor.organisationId, active: true },
    });
    if (!overGroup) throw new BadRequestException('Choose an over group that exists.');
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const row = await tx.majorGroup.create({
          data: {
            organisationId: actor.organisationId,
            overGroupId: overGroup.id,
            name: input.name.trim(),
            sortOrder: input.sortOrder ?? 0,
          },
          include: majorInclude,
        });
        await this.audit.record(tx, {
          userId: actor.id,
          entity: 'MajorGroup',
          entityId: row.id,
          action: 'create',
          after: toMajorGroup(row),
        });
        return row;
      });
      return toMajorGroup(created);
    } catch (error) {
      rethrowUnique(error, 'That major group name is already used.');
    }
  }

  async updateMajorGroup(
    actor: Actor,
    id: string,
    input: UpdateMajorGroupDto,
  ): Promise<MajorGroupRecord> {
    assertCan(actor, 'stock', 'U', 'change major groups');
    const existing = await this.prisma.majorGroup.findFirst({
      where: { id, organisationId: actor.organisationId },
      include: majorInclude,
    });
    if (!existing) throw new NotFoundException('That major group is not on the list.');
    if (input.overGroupId !== undefined) {
      const overGroup = await this.prisma.overGroup.findFirst({
        where: { id: input.overGroupId, organisationId: actor.organisationId, active: true },
      });
      if (!overGroup) throw new BadRequestException('Choose an over group that exists.');
    }
    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const row = await tx.majorGroup.update({
          where: { id: existing.id },
          data: {
            ...(input.overGroupId === undefined ? {} : { overGroupId: input.overGroupId }),
            ...(input.name === undefined ? {} : { name: input.name.trim() }),
            ...(input.sortOrder === undefined ? {} : { sortOrder: input.sortOrder }),
            ...(input.active === undefined ? {} : { active: input.active }),
          },
          include: majorInclude,
        });
        await this.audit.record(tx, {
          userId: actor.id,
          entity: 'MajorGroup',
          entityId: row.id,
          action: 'update',
          before: toMajorGroup(existing),
          after: toMajorGroup(row),
        });
        return row;
      });
      return toMajorGroup(updated);
    } catch (error) {
      rethrowUnique(error, 'That major group name is already used.');
    }
  }

  // ---- Item Groups ----

  async listItemGroups(actor: Actor, includeArchived: boolean): Promise<ItemGroupRecord[]> {
    this.assertCanRead(actor);
    const rows = await this.prisma.itemGroup.findMany({
      where: {
        organisationId: actor.organisationId,
        ...(includeArchived ? {} : { active: true }),
      },
      include: itemGroupInclude,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return rows.map(toItemGroup);
  }

  async createItemGroup(actor: Actor, input: CreateItemGroupDto): Promise<ItemGroupRecord> {
    assertCan(actor, 'stock', 'C', 'add item groups');
    const majorGroup = await this.prisma.majorGroup.findFirst({
      where: { id: input.majorGroupId, organisationId: actor.organisationId, active: true },
    });
    if (!majorGroup) throw new BadRequestException('Choose a major group that exists.');
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const row = await tx.itemGroup.create({
          data: {
            organisationId: actor.organisationId,
            majorGroupId: majorGroup.id,
            name: input.name.trim(),
            sortOrder: input.sortOrder ?? 0,
          },
          include: itemGroupInclude,
        });
        await this.audit.record(tx, {
          userId: actor.id,
          entity: 'ItemGroup',
          entityId: row.id,
          action: 'create',
          after: toItemGroup(row),
        });
        return row;
      });
      return toItemGroup(created);
    } catch (error) {
      rethrowUnique(error, 'That item group name is already used.');
    }
  }

  async updateItemGroup(
    actor: Actor,
    id: string,
    input: UpdateItemGroupDto,
  ): Promise<ItemGroupRecord> {
    assertCan(actor, 'stock', 'U', 'change item groups');
    const existing = await this.prisma.itemGroup.findFirst({
      where: { id, organisationId: actor.organisationId },
      include: itemGroupInclude,
    });
    if (!existing) throw new NotFoundException('That item group is not on the list.');
    if (input.majorGroupId !== undefined) {
      const majorGroup = await this.prisma.majorGroup.findFirst({
        where: { id: input.majorGroupId, organisationId: actor.organisationId, active: true },
      });
      if (!majorGroup) throw new BadRequestException('Choose a major group that exists.');
    }
    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const row = await tx.itemGroup.update({
          where: { id: existing.id },
          data: {
            ...(input.majorGroupId === undefined ? {} : { majorGroupId: input.majorGroupId }),
            ...(input.name === undefined ? {} : { name: input.name.trim() }),
            ...(input.sortOrder === undefined ? {} : { sortOrder: input.sortOrder }),
            ...(input.active === undefined ? {} : { active: input.active }),
          },
          include: itemGroupInclude,
        });
        await this.audit.record(tx, {
          userId: actor.id,
          entity: 'ItemGroup',
          entityId: row.id,
          action: 'update',
          before: toItemGroup(existing),
          after: toItemGroup(row),
        });
        return row;
      });
      return toItemGroup(updated);
    } catch (error) {
      rethrowUnique(error, 'That item group name is already used.');
    }
  }
}

function toUom(row: {
  id: string;
  code: string;
  description: string;
  category: UnitOfMeasureRecord['category'];
  baseUnit: UnitOfMeasureRecord['baseUnit'];
  conversionFactor: Prisma.Decimal;
  active: boolean;
}): UnitOfMeasureRecord {
  return {
    id: row.id,
    code: row.code,
    description: row.description,
    category: row.category,
    baseUnit: row.baseUnit,
    conversionFactor: row.conversionFactor.toString(),
    active: row.active,
  };
}

function toOverGroup(row: {
  id: string;
  name: string;
  sortOrder: number;
  active: boolean;
}): OverGroupRecord {
  return {
    id: row.id,
    name: row.name,
    sortOrder: row.sortOrder,
    active: row.active,
  };
}

function toMajorGroup(row: MajorRow): MajorGroupRecord {
  return {
    id: row.id,
    overGroupId: row.overGroupId,
    overGroupName: row.overGroup.name,
    name: row.name,
    sortOrder: row.sortOrder,
    active: row.active,
  };
}

function toItemGroup(row: ItemGroupRow): ItemGroupRecord {
  return {
    id: row.id,
    majorGroupId: row.majorGroupId,
    majorGroupName: row.majorGroup.name,
    overGroupId: row.majorGroup.overGroupId,
    overGroupName: row.majorGroup.overGroup.name,
    name: row.name,
    sortOrder: row.sortOrder,
    active: row.active,
  };
}
