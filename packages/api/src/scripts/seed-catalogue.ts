import fs from 'node:fs';
import path from 'node:path';

import {
  BaseUnit,
  LocationType,
  OrganisationType,
  Prisma,
  PrismaClient,
  StorageType,
  UomCategory,
} from '@prisma/client';

/**
 * Reusable master-data import script for Karam Requirements.xlsx.
 * Loads Locations, UOM Master, Over Groups, Major Groups, Item Groups, and Item Master
 * idempotently for the `karam` organisation and its `MAIN` branch.
 *
 * Usage:
 *   pnpm --filter @knazawy/api seed:catalogue
 *   CATALOGUE_DATA_PATH=/path/to/custom.json pnpm --filter @knazawy/api seed:catalogue
 */

interface CatalogueData {
  locations: Array<{ code: string; name: string; type: LocationType }>;
  uoms: Array<{
    code: string;
    description: string;
    category: UomCategory;
    baseUnit: BaseUnit;
    conversionFactor: string;
  }>;
  overGroups: string[];
  majorGroups: Array<{ name: string; overGroup: string }>;
  itemGroups: Array<{ name: string; majorGroup: string }>;
  items: Array<{ name: string; itemGroup: string }>;
}

function ensureDatabaseUrl(): void {
  if (process.env.DATABASE_URL) return;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('DATABASE_URL is required');
  }
  process.env.DATABASE_URL = 'postgresql://knazawy:knazawy@localhost:5432/knazawy?schema=public';
}

function inferDefaults(
  itemName: string,
  itemGroupName: string,
): { baseUnit: BaseUnit; purchaseUnit: string; storageType: StorageType; shelfLifeDays: number } {
  const text = `${itemName} ${itemGroupName}`.toLowerCase();
  const storageType: StorageType = text.includes('frozen') || text.includes('ice cream')
    ? StorageType.FROZEN
    : text.includes('chilled') ||
        text.includes('fresh') ||
        text.includes('milk') ||
        text.includes('cheese') ||
        text.includes('dairy') ||
        text.includes('meat') ||
        text.includes('poultry') ||
        text.includes('fish')
      ? StorageType.CHILLED
      : StorageType.DRY;

  const baseUnit: BaseUnit =
    text.includes('ltr') ||
    text.includes('ml') ||
    text.includes('water') ||
    text.includes('juice') ||
    text.includes('oil') ||
    text.includes('vinegar') ||
    text.includes('syrup') ||
    text.includes('drink') ||
    text.includes('milk')
      ? BaseUnit.LITRE
      : text.includes('kg') ||
          text.includes('gm') ||
          text.includes('meat') ||
          text.includes('beef') ||
          text.includes('lamb') ||
          text.includes('poultry') ||
          text.includes('fish') ||
          text.includes('cheese') ||
          text.includes('rice') ||
          text.includes('flour') ||
          text.includes('sugar') ||
          text.includes('spice') ||
          text.includes('vegetable') ||
          text.includes('fruit')
        ? BaseUnit.KG
        : BaseUnit.PIECE;

  const purchaseUnit = baseUnit === BaseUnit.KG ? 'KG' : baseUnit === BaseUnit.LITRE ? 'LTR' : 'PCS';
  const shelfLifeDays = storageType === StorageType.DRY ? 180 : storageType === StorageType.FROZEN ? 90 : 7;
  return { baseUnit, purchaseUnit, storageType, shelfLifeDays };
}

async function main(): Promise<void> {
  ensureDatabaseUrl();
  const dataPath =
    process.env.CATALOGUE_DATA_PATH ?? path.join(__dirname, 'karam-catalogue-data.json');
  const data = JSON.parse(fs.readFileSync(dataPath, 'utf8')) as CatalogueData;

  const prisma = new PrismaClient();
  try {
    const organisation = await prisma.organisation.upsert({
      where: { code: 'karam' },
      update: {},
      create: { code: 'karam', type: OrganisationType.KARAM, name: 'Karam Restaurant' },
    });

    const branch = await prisma.branch.upsert({
      where: { organisationId_code: { organisationId: organisation.id, code: 'MAIN' } },
      update: {},
      create: { organisationId: organisation.id, code: 'MAIN', name: 'Karam Restaurant' },
    });

    // 1. Locations
    for (const loc of data.locations) {
      const existing = await prisma.stockLocation.findFirst({
        where: { organisationId: organisation.id, branchId: branch.id, name: loc.name },
      });
      if (!existing) {
        await prisma.stockLocation.create({
          data: {
            organisationId: organisation.id,
            branchId: branch.id,
            name: loc.name,
            type: loc.type,
            active: true,
          },
        });
      }
    }

    // 2. Units of Measure
    for (const uom of data.uoms) {
      await prisma.unitOfMeasure.upsert({
        where: { organisationId_code: { organisationId: organisation.id, code: uom.code } },
        update: {
          description: uom.description,
          category: uom.category,
          baseUnit: uom.baseUnit,
          conversionFactor: new Prisma.Decimal(uom.conversionFactor),
          active: true,
        },
        create: {
          organisationId: organisation.id,
          code: uom.code,
          description: uom.description,
          category: uom.category,
          baseUnit: uom.baseUnit,
          conversionFactor: new Prisma.Decimal(uom.conversionFactor),
          active: true,
        },
      });
    }

    // 3. Over Groups
    const overGroupIds = new Map<string, string>();
    for (let i = 0; i < data.overGroups.length; i++) {
      const name = data.overGroups[i];
      const row = await prisma.overGroup.upsert({
        where: { organisationId_name: { organisationId: organisation.id, name } },
        update: { sortOrder: i + 1, active: true },
        create: { organisationId: organisation.id, name, sortOrder: i + 1, active: true },
      });
      overGroupIds.set(name, row.id);
    }

    // 4. Major Groups
    const majorGroupIds = new Map<string, string>();
    for (let i = 0; i < data.majorGroups.length; i++) {
      const mg = data.majorGroups[i];
      const overGroupId = overGroupIds.get(mg.overGroup);
      if (!overGroupId) continue;
      const row = await prisma.majorGroup.upsert({
        where: { organisationId_name: { organisationId: organisation.id, name: mg.name } },
        update: { overGroupId, sortOrder: i + 1, active: true },
        create: {
          organisationId: organisation.id,
          overGroupId,
          name: mg.name,
          sortOrder: i + 1,
          active: true,
        },
      });
      majorGroupIds.set(mg.name, row.id);
    }

    // 5. Item Groups
    const itemGroupIds = new Map<string, string>();
    for (let i = 0; i < data.itemGroups.length; i++) {
      const ig = data.itemGroups[i];
      const majorGroupId = majorGroupIds.get(ig.majorGroup);
      if (!majorGroupId) continue;
      const row = await prisma.itemGroup.upsert({
        where: { organisationId_name: { organisationId: organisation.id, name: ig.name } },
        update: { majorGroupId, sortOrder: i + 1, active: true },
        create: {
          organisationId: organisation.id,
          majorGroupId,
          name: ig.name,
          sortOrder: i + 1,
          active: true,
        },
      });
      itemGroupIds.set(ig.name, row.id);
    }

    // 6. Item Master
    let createdOrUpdated = 0;
    for (let i = 0; i < data.items.length; i++) {
      const item = data.items[i];
      const code = `ITM-${String(i + 1).padStart(4, '0')}`;
      const itemGroupId = itemGroupIds.get(item.itemGroup) ?? null;
      const defaults = inferDefaults(item.name, item.itemGroup);
      await prisma.item.upsert({
        where: { organisationId_code: { organisationId: organisation.id, code } },
        update: {
          name: item.name,
          category: item.itemGroup,
          itemGroupId,
        },
        create: {
          organisationId: organisation.id,
          code,
          name: item.name,
          category: item.itemGroup,
          itemGroupId,
          baseUnit: defaults.baseUnit,
          purchaseUnit: defaults.purchaseUnit,
          conversionToBase: new Prisma.Decimal('1'),
          reorderLevel: new Prisma.Decimal('0'),
          shelfLifeDays: defaults.shelfLifeDays,
          storageType: defaults.storageType,
          active: true,
        },
      });
      createdOrUpdated++;
    }

    // 7. Default PR Approval Levels (from Approval Level sheet)
    const defaultApprovals = [
      { levelNumber: 1, title: 'Purchaser', approverName: 'Ayeman', documentType: 'PR' },
      { levelNumber: 2, title: 'PRC & CCM', approverName: 'Syed Sibby', documentType: 'PR' },
    ];
    for (const lvl of defaultApprovals) {
      await prisma.approvalLevel.upsert({
        where: {
          organisationId_documentType_levelNumber: {
            organisationId: organisation.id,
            documentType: lvl.documentType,
            levelNumber: lvl.levelNumber,
          },
        },
        update: { title: lvl.title, approverName: lvl.approverName, active: true },
        create: {
          organisationId: organisation.id,
          documentType: lvl.documentType,
          levelNumber: lvl.levelNumber,
          title: lvl.title,
          approverName: lvl.approverName,
          active: true,
        },
      });
    }

    console.info(
      `Catalogue seeded: ${data.locations.length} locations, ${data.uoms.length} UOMs, ` +
        `${data.overGroups.length} over groups, ${data.majorGroups.length} major groups, ` +
        `${data.itemGroups.length} item groups, ${createdOrUpdated} items, ` +
        `${defaultApprovals.length} PR approval levels.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
