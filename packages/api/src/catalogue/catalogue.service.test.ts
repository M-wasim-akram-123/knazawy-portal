import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { AuditService } from '../audit/audit.service';

import { CatalogueService } from './catalogue.service';

const admin = {
  id: 'user-1',
  email: 'admin@karam.local',
  name: 'Karam Administrator',
  role: 'ADMINISTRATOR' as const,
  organisationId: 'org-1',
  branchId: 'branch-1',
};

const airline = {
  ...admin,
  role: 'AIRLINE_REQUESTER' as const,
};

function serviceFor(outer: object, tx: object = outer): CatalogueService {
  const prisma = {
    ...outer,
    $transaction: (run: (client: object) => Promise<unknown>) => run(tx),
  };
  return new CatalogueService(prisma as never, new AuditService());
}

describe('CatalogueService', () => {
  it('blocks airline users from reading or creating UOMs', async () => {
    const service = serviceFor({});
    await expect(service.listUoms(airline, false)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.createUom(airline, {
        code: 'CTN',
        description: 'Carton',
        category: 'GENERAL',
        baseUnit: 'PIECE',
        conversionFactor: '12',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('creates a UOM with uppercase code and positive conversion factor', async () => {
    const create = jest.fn().mockResolvedValue({
      id: 'uom-1',
      code: 'CTN',
      description: 'Carton',
      category: 'GENERAL',
      baseUnit: 'PIECE',
      conversionFactor: new Prisma.Decimal('12'),
      active: true,
    });
    const service = serviceFor(
      {},
      { unitOfMeasure: { create }, auditLog: { create: jest.fn() } },
    );

    const record = await service.createUom(admin, {
      code: ' ctn ',
      description: ' Carton ',
      category: 'GENERAL',
      baseUnit: 'PIECE',
      conversionFactor: '12',
    });

    expect(record.code).toBe('CTN');
    expect(record.conversionFactor).toBe('12');
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ code: 'CTN', organisationId: 'org-1' }),
      }),
    );
  });

  it('rejects a zero conversion factor on UOM', async () => {
    const service = serviceFor({});
    await expect(
      service.createUom(admin, {
        code: 'BAD',
        description: 'Bad',
        category: 'WEIGHT',
        baseUnit: 'KG',
        conversionFactor: '0',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects creating a major group for a missing over group', async () => {
    const service = serviceFor({ overGroup: { findFirst: jest.fn().mockResolvedValue(null) } });
    await expect(
      service.createMajorGroup(admin, { overGroupId: 'missing', name: 'Meat' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('creates an item group under an existing major group', async () => {
    const create = jest.fn().mockResolvedValue({
      id: 'ig-1',
      majorGroupId: 'mg-1',
      name: 'Cheese',
      sortOrder: 1,
      active: true,
      majorGroup: {
        id: 'mg-1',
        overGroupId: 'og-1',
        name: 'Dairy Product',
        overGroup: { id: 'og-1', name: 'Food' },
      },
    });
    const service = serviceFor(
      { majorGroup: { findFirst: jest.fn().mockResolvedValue({ id: 'mg-1' }) } },
      { itemGroup: { create }, auditLog: { create: jest.fn() } },
    );

    const record = await service.createItemGroup(admin, {
      majorGroupId: 'mg-1',
      name: 'Cheese',
      sortOrder: 1,
    });

    expect(record).toEqual({
      id: 'ig-1',
      majorGroupId: 'mg-1',
      majorGroupName: 'Dairy Product',
      overGroupId: 'og-1',
      overGroupName: 'Food',
      name: 'Cheese',
      sortOrder: 1,
      active: true,
    });
  });
});
