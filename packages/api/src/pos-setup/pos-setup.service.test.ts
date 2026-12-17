import { DEFAULT_POS_SETTINGS } from '@knazawy/shared';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { AuditService } from '../audit/audit.service';

import { PosSetupService } from './pos-setup.service';

const base = { organisationId: 'org-karam', branchId: 'branch-main' };
const admin = {
  id: 'u-admin',
  email: 'a@k',
  name: 'Admin',
  role: 'ADMINISTRATOR' as const,
  ...base,
};
const cashier = { id: 'u-cash', email: 'c@k', name: 'Cashier', role: 'CASHIER' as const, ...base };
const manager = {
  id: 'u-mgr',
  email: 'm@k',
  name: 'Manager',
  role: 'OUTLET_MANAGER' as const,
  ...base,
};
const store = { id: 'u-store', email: 's@k', name: 'Store', role: 'STOREKEEPER' as const, ...base };

function serviceFor(tx: Record<string, unknown>): PosSetupService {
  const prisma = {
    ...tx,
    $transaction: (run: (client: object) => Promise<unknown>) => run(tx),
  };
  return new PosSetupService(prisma as never, new AuditService());
}

const savedSettings = {
  id: 'set-1',
  vatRatePercent: new Prisma.Decimal(15),
  pricesIncludeVat: false,
  cashierDiscountLimitPercent: new Prisma.Decimal(10),
  maxDiscountPercent: new Prisma.Decimal(100),
  voidAfterKotNeedsApproval: true,
  complimentaryNeedsApproval: true,
  roundOffStep: new Prisma.Decimal(0),
  sellerName: 'Karam Restaurant',
  sellerNameAr: 'مطعم كرم',
  vatNumber: '',
  receiptFooter: '',
  updatedAt: new Date('2026-11-30T09:00:00Z'),
  updatedBy: { name: 'Admin' },
};

describe('PosSetupService settings', () => {
  it('gives the defaults before anyone has saved', async () => {
    const service = serviceFor({ posSettings: { findUnique: jest.fn().mockResolvedValue(null) } });
    const settings = await service.getSettings(cashier);
    expect(settings).toMatchObject({
      cashierDiscountLimitPercent: '10.00',
      vatRatePercent: '15.00',
    });
  });

  it('lets a cashier and a manager read the controls, but not someone outside sales', async () => {
    const service = serviceFor({
      posSettings: { findUnique: jest.fn().mockResolvedValue(savedSettings) },
    });
    await expect(service.getSettings(manager)).resolves.toMatchObject({ updatedByName: 'Admin' });
    await expect(service.getSettings(store)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lets only the administrator change them', async () => {
    const service = serviceFor({});
    for (const actor of [cashier, manager]) {
      await expect(
        service.updateSettings(actor, { ...DEFAULT_POS_SETTINGS }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    }
  });

  it('refuses a cashier limit above the highest discount', async () => {
    const service = serviceFor({});
    await expect(
      service.updateSettings(admin, {
        ...DEFAULT_POS_SETTINGS,
        cashierDiscountLimitPercent: '40',
        maxDiscountPercent: '25',
      }),
    ).rejects.toThrow('The cashier discount limit cannot be above the highest discount.');
  });

  it('saves the controls and records who changed them', async () => {
    const mocks = {
      posSettings: {
        findUnique: jest.fn().mockResolvedValue(savedSettings),
        upsert: jest
          .fn()
          .mockResolvedValue({
            ...savedSettings,
            cashierDiscountLimitPercent: new Prisma.Decimal(5),
          }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    const service = serviceFor(mocks);
    await service.updateSettings(admin, {
      ...DEFAULT_POS_SETTINGS,
      cashierDiscountLimitPercent: '5',
    });
    expect(mocks.posSettings.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organisationId: 'org-karam' },
        update: expect.objectContaining({
          cashierDiscountLimitPercent: '5',
          updatedById: 'u-admin',
        }),
      }),
    );
    expect(mocks.auditLog.create).toHaveBeenCalledTimes(1);
  });
});

describe('PosSetupService set-up', () => {
  it('draws an outlet stock only from a kitchen location', async () => {
    const service = serviceFor({
      stockLocation: { findFirst: jest.fn().mockResolvedValue({ type: 'STORE' }) },
    });
    await expect(
      service.createOutlet(admin, { code: 'main', name: 'Main hall', kitchenLocationId: 'loc-1' }),
    ).rejects.toThrow('An outlet draws its stock from a kitchen location.');
  });

  it('puts only an approved recipe on the menu', async () => {
    const service = serviceFor({
      outlet: {
        findFirst: jest
          .fn()
          .mockResolvedValue({
            id: 'out-1',
            branchId: 'branch-main',
            kitchenLocation: { name: 'K' },
          }),
      },
      recipe: { findFirst: jest.fn().mockResolvedValue({ status: 'DRAFT' }) },
    });
    await expect(
      service.createMenuItem(admin, 'out-1', {
        recipeId: 'rec-1',
        code: 'BIR',
        name: 'Chicken biryani',
        category: 'Mains',
        price: '30.00',
      }),
    ).rejects.toThrow('Only an approved recipe can go on the menu.');
  });

  it('refuses a meal session that starts and ends at the same time', async () => {
    const service = serviceFor({
      outlet: {
        findFirst: jest
          .fn()
          .mockResolvedValue({
            id: 'out-1',
            branchId: 'branch-main',
            kitchenLocation: { name: 'K' },
          }),
      },
    });
    await expect(
      service.createSession(admin, 'out-1', { name: 'Lunch', startsAt: '12:00', endsAt: '12:00' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('keeps cashiers out of the set-up', async () => {
    const service = serviceFor({});
    await expect(service.createWaiter(cashier, 'out-1', { name: 'Hamza' })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(
      service.createReason(manager, { kind: 'DISCOUNT', label: 'Airline crew' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
