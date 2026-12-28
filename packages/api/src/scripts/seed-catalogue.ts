import fs from 'node:fs';
import path from 'node:path';

import {
  BaseUnit,
  LocationType,
  OrganisationType,
  Prisma,
  PrismaClient,
  UomCategory,
} from '@prisma/client';

import { itemDefaults } from './catalogue-defaults';

/**
 * Reusable master-data import script for Karam Requirements.xlsx.
 * Loads Locations, UOM Master, Over Groups, Major Groups, Item Groups, and Item Master
 * for the `karam` organisation and its `MAIN` branch. Running it again only adds what is missing:
 * anything changed or archived on screen since is left alone.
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

/** The compiled script runs from dist, where the data file is not copied. */
function defaultDataPath(): string {
  const beside = path.join(__dirname, 'karam-catalogue-data.json');
  return fs.existsSync(beside)
    ? beside
    : path.join(__dirname, '../../src/scripts/karam-catalogue-data.json');
}

async function main(): Promise<void> {
  ensureDatabaseUrl();
  const dataPath = process.env.CATALOGUE_DATA_PATH ?? defaultDataPath();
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
        update: {},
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
        update: {},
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
        update: {},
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
        update: {},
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
    // An item already on file is found by name, so the order of the list does not matter.
    const existingItems = await prisma.item.findMany({
      where: { organisationId: organisation.id },
      select: { code: true, name: true },
    });
    const names = new Set(existingItems.map((item) => item.name.trim().toLowerCase()));
    const codes = new Set(existingItems.map((item) => item.code));
    let sequence = 0;
    let created = 0;
    for (const item of data.items) {
      const name = item.name.trim();
      if (names.has(name.toLowerCase())) continue;
      let code: string;
      do {
        sequence += 1;
        code = `ITM-${String(sequence).padStart(4, '0')}`;
      } while (codes.has(code));
      await prisma.item.create({
        data: {
          organisationId: organisation.id,
          code,
          name,
          category: item.itemGroup,
          itemGroupId: itemGroupIds.get(item.itemGroup) ?? null,
          ...itemDefaults(name, item.itemGroup),
          conversionToBase: new Prisma.Decimal('1'),
          reorderLevel: new Prisma.Decimal('0'),
        },
      });
      names.add(name.toLowerCase());
      codes.add(code);
      created += 1;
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
        update: {},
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
        `${data.itemGroups.length} item groups, ${created} new items of ${data.items.length}, ` +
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
