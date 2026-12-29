import { can, type Actor, type ItemRecord } from '@knazawy/shared';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { AuditService } from '../audit/audit.service';
import { assertCan } from '../auth/permissions';
import { parseNonNegativeDecimal, parsePositiveDecimal } from '../common/decimal';
import { rethrowUnique } from '../common/prisma-error';
import { PrismaService } from '../prisma/prisma.service';

import type { CreateItemDto, UpdateItemDto } from './items.dto';

const itemInclude = {
  suppliers: true,
  itemGroup: {
    include: {
      majorGroup: {
        include: { overGroup: true },
      },
    },
  },
} satisfies Prisma.ItemInclude;

type ItemRow = Prisma.ItemGetPayload<{ include: typeof itemInclude }>;

@Injectable()
export class ItemsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: Actor, includeArchived: boolean): Promise<ItemRecord[]> {
    // Recipes name their ingredients, so whoever may read recipes may read the item names.
    if (!can(actor.role, 'recipes', 'R')) assertCan(actor, 'stock', 'R', 'view items');
    const rows = await this.prisma.item.findMany({
      where: {
        organisationId: actor.organisationId,
        ...(includeArchived ? {} : { active: true }),
      },
      include: itemInclude,
      orderBy: { name: 'asc' },
    });
    return rows.map(toItem);
  }

  async create(actor: Actor, input: CreateItemDto): Promise<ItemRecord> {
    assertCan(actor, 'stock', 'C', 'add items');
    const supplierIds = await this.assertSuppliers(actor.organisationId, input.supplierIds ?? []);
    const itemGroup = input.itemGroupId
      ? await this.assertItemGroup(actor.organisationId, input.itemGroupId)
      : null;
    const data = {
      organisationId: actor.organisationId,
      code: input.code.trim(),
      name: input.name.trim(),
      category: itemGroup ? itemGroup.name : input.category.trim(),
      itemGroupId: itemGroup ? itemGroup.id : null,
      baseUnit: input.baseUnit,
      purchaseUnit: input.purchaseUnit.trim(),
      conversionToBase: parsePositiveDecimal(
        input.conversionToBase,
        'Enter how many base units are in one purchase unit. Use a number above zero.',
      ),
      reorderLevel: parseNonNegativeDecimal(
        input.reorderLevel,
        'Enter a reorder level of zero or more.',
      ),
      maximumLevel: readMaximum(input.maximumLevel ?? ''),
      shelfLifeDays: input.shelfLifeDays,
      storageType: input.storageType,
      suppliers: { create: supplierIds.map((supplierId) => ({ supplierId })) },
    };
    assertLevels(data);
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const item = await tx.item.create({ data, include: itemInclude });
        await this.audit.record(tx, {
          userId: actor.id,
          entity: 'Item',
          entityId: item.id,
          action: 'create',
          after: toItem(item),
        });
        return item;
      });
      return toItem(created);
    } catch (error) {
      rethrowUnique(error, 'That code is already used.');
    }
  }

  async update(actor: Actor, id: string, input: UpdateItemDto): Promise<ItemRecord> {
    assertCan(actor, 'stock', 'U', 'change items');
    const existing = await this.requireItem(actor.organisationId, id);
    const supplierIds =
      input.supplierIds === undefined
        ? undefined
        : await this.assertSuppliers(actor.organisationId, input.supplierIds);
    const itemGroup =
      input.itemGroupId === undefined
        ? undefined
        : input.itemGroupId
          ? await this.assertItemGroup(actor.organisationId, input.itemGroupId)
          : null;
    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const item = await tx.item.update({
          where: { id: existing.id },
          data: {
            ...(input.code === undefined ? {} : { code: input.code.trim() }),
            ...(input.name === undefined ? {} : { name: input.name.trim() }),
            ...(itemGroup !== undefined
              ? {
                  itemGroupId: itemGroup ? itemGroup.id : null,
                  ...(itemGroup ? { category: itemGroup.name } : {}),
                }
              : {}),
            ...(input.category === undefined || itemGroup
              ? {}
              : { category: input.category.trim() }),
            ...(input.baseUnit === undefined ? {} : { baseUnit: input.baseUnit }),
            ...(input.purchaseUnit === undefined
              ? {}
              : { purchaseUnit: input.purchaseUnit.trim() }),
            ...(input.conversionToBase === undefined
              ? {}
              : {
                  conversionToBase: parsePositiveDecimal(
                    input.conversionToBase,
                    'Enter how many base units are in one purchase unit. Use a number above zero.',
                  ),
                }),
            ...(input.reorderLevel === undefined
              ? {}
              : {
                  reorderLevel: parseNonNegativeDecimal(
                    input.reorderLevel,
                    'Enter a reorder level of zero or more.',
                  ),
                }),
            ...(input.maximumLevel === undefined
              ? {}
              : { maximumLevel: readMaximum(input.maximumLevel) }),
            ...(input.shelfLifeDays === undefined ? {} : { shelfLifeDays: input.shelfLifeDays }),
            ...(input.storageType === undefined ? {} : { storageType: input.storageType }),
            ...(input.active === undefined ? {} : { active: input.active }),
            ...(supplierIds === undefined
              ? {}
              : {
                  suppliers: {
                    deleteMany: {},
                    create: supplierIds.map((supplierId) => ({ supplierId })),
                  },
                }),
          },
          include: itemInclude,
        });
        assertLevels(item);
        await this.audit.record(tx, {
          userId: actor.id,
          entity: 'Item',
          entityId: item.id,
          action: 'update',
          before: toItem(existing),
          after: toItem(item),
        });
        return item;
      });
      return toItem(updated);
    } catch (error) {
      rethrowUnique(error, 'That code is already used.');
    }
  }

  private async requireItem(organisationId: string, id: string): Promise<ItemRow> {
    const item = await this.prisma.item.findFirst({
      where: { id, organisationId },
      include: itemInclude,
    });
    if (!item) throw new NotFoundException('That item is not on the list.');
    return item;
  }

  private async assertSuppliers(organisationId: string, supplierIds: string[]): Promise<string[]> {
    const unique = [...new Set(supplierIds)];
    if (unique.length === 0) return [];
    const found = await this.prisma.supplier.findMany({
      where: { organisationId, id: { in: unique }, active: true },
      select: { id: true },
    });
    if (found.length !== unique.length) {
      throw new BadRequestException('Choose a supplier that exists.');
    }
    return unique;
  }

  private async assertItemGroup(
    organisationId: string,
    itemGroupId: string,
  ): Promise<{ id: string; name: string }> {
    const group = await this.prisma.itemGroup.findFirst({
      where: { id: itemGroupId, organisationId, active: true },
      select: { id: true, name: true },
    });
    if (!group) throw new BadRequestException('Choose an item group that exists.');
    return group;
  }
}

/** Empty clears the limit. */
function readMaximum(value: string): Prisma.Decimal | null {
  if (!value.trim()) return null;
  return parsePositiveDecimal(value, 'Enter a maximum level above zero, or leave it empty.');
}

function assertLevels(item: { reorderLevel: Prisma.Decimal; maximumLevel: Prisma.Decimal | null }): void {
  if (item.maximumLevel && item.maximumLevel.lt(item.reorderLevel)) {
    throw new BadRequestException('The maximum level must not be below the reorder level.');
  }
}

function toItem(row: ItemRow): ItemRecord {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    category: row.category,
    itemGroupId: row.itemGroupId ?? null,
    itemGroupName: row.itemGroup?.name ?? null,
    majorGroupName: row.itemGroup?.majorGroup?.name ?? null,
    overGroupName: row.itemGroup?.majorGroup?.overGroup?.name ?? null,
    baseUnit: row.baseUnit,
    purchaseUnit: row.purchaseUnit,
    conversionToBase: row.conversionToBase.toString(),
    reorderLevel: row.reorderLevel.toString(),
    maximumLevel: row.maximumLevel?.toString() ?? null,
    shelfLifeDays: row.shelfLifeDays,
    storageType: row.storageType,
    active: row.active,
    supplierIds: row.suppliers.map((link) => link.supplierId),
  };
}
