import { POS_APPROVAL_NEEDED } from '@knazawy/shared';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';

import { AuditService } from '../audit/audit.service';
import { LedgerService } from '../ledger/ledger.service';

import { PosService } from './pos.service';

const base = { organisationId: 'org-karam', branchId: 'branch-main' };
const cashier = { id: 'u-cash', email: 'c@k', name: 'Cashier', role: 'CASHIER' as const, ...base };
const store = { id: 'u-store', email: 's@k', name: 'Store', role: 'STOREKEEPER' as const, ...base };

const passwordHash = bcrypt.hashSync('1234', 4);
const managerUser = {
  id: 'u-mgr',
  email: 'm@k',
  role: 'OUTLET_MANAGER',
  status: 'ACTIVE',
  organisationId: 'org-karam',
  passwordHash,
};
const cashierUser = { ...managerUser, id: 'u-cash', email: 'c@k', role: 'CASHIER' };

const settingsRow = {
  vatRatePercent: new Prisma.Decimal(15),
  pricesIncludeVat: false,
  cashierDiscountLimitPercent: new Prisma.Decimal(10),
  maxDiscountPercent: new Prisma.Decimal(50),
  voidAfterKotNeedsApproval: true,
  complimentaryNeedsApproval: true,
  roundOffStep: new Prisma.Decimal(0),
  sellerName: 'Karam Restaurant',
  sellerNameAr: 'مطعم كرم',
  vatNumber: '',
  receiptFooter: '',
};

function line(id: string, status: 'PENDING' | 'SENT' | 'VOIDED', price = '50.00', quantity = 2) {
  return {
    id,
    checkId: 'chk-1',
    menuItemId: `menu-${id}`,
    name: `Dish ${id}`,
    category: 'Mains',
    unitPrice: new Prisma.Decimal(price),
    quantity,
    note: null,
    status,
    kotId: status === 'SENT' ? 'kot-1' : null,
    menuItem: { stationId: 'st-grill', recipeId: 'rec-1' },
  };
}

function lockedCheck(lines = [line('l1', 'SENT')], discounts: unknown[] = []) {
  return {
    id: 'chk-1',
    number: 'MAIN-000001',
    organisationId: 'org-karam',
    outletId: 'out-1',
    status: 'OPEN',
    tableId: 'tbl-1',
    total: new Prisma.Decimal(0),
    outlet: { code: 'MAIN', branchId: 'branch-main', kitchenLocationId: 'loc-kitchen' },
    lines,
    discounts,
  };
}

interface Mocks {
  [model: string]: Record<string, jest.Mock> | jest.Mock;
}

function serviceFor(client: Mocks) {
  const tx: Mocks = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    auditLog: { create: jest.fn() },
    posSettings: { findUnique: jest.fn().mockResolvedValue(settingsRow) },
    ...client,
  };
  const prisma = {
    ...tx,
    $transaction: (run: (inner: object) => Promise<unknown>) => run(tx),
  };
  const audit = new AuditService();
  const alerts = {
    levels: jest.fn().mockResolvedValue(new Map()),
    notifyCrossed: jest.fn(),
  };
  const service = new PosService(
    prisma as never,
    audit,
    new LedgerService(prisma as never, audit),
    alerts as never,
  );
  jest.spyOn(service, 'get').mockResolvedValue({ id: 'chk-1' } as never);
  return { service, tx };
}

const discountReason = { id: 'r-disc', kind: 'DISCOUNT', label: 'Regular guest' };
const voidReason = { id: 'r-void', kind: 'VOID', label: 'Guest changed mind' };

describe('PosService access', () => {
  it('keeps the till to sales staff', async () => {
    const { service } = serviceFor({});
    await expect(service.floor(store, 'out-1')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.openStays(store)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.open(store, { outletId: 'out-1', mode: 'DIRECT', covers: 1 }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.settle(store, 'chk-1', { payments: [] })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('refuses a second open bill at the same table', async () => {
    const { service } = serviceFor({
      outlet: { findFirst: jest.fn().mockResolvedValue({ id: 'out-1', code: 'MAIN' }) },
      mealSession: { findMany: jest.fn().mockResolvedValue([]) },
      diningTable: { findFirst: jest.fn().mockResolvedValue({ id: 'tbl-1', name: 'T1' }) },
      posCheck: { findFirst: jest.fn().mockResolvedValue({ number: 'MAIN-000004' }) },
    });
    await expect(
      service.open(cashier, { outletId: 'out-1', mode: 'DINE_IN', tableId: 'tbl-1', covers: 2 }),
    ).rejects.toThrow('Table T1 already has an open bill, MAIN-000004.');
  });

  it('refuses to change a paid bill', async () => {
    const { service } = serviceFor({
      posSettings: { findUnique: jest.fn().mockResolvedValue(settingsRow) },
      posCheck: { findFirst: jest.fn().mockResolvedValue({ ...lockedCheck(), status: 'SETTLED' }) },
    });
    await expect(
      service.addLine(cashier, 'chk-1', { menuItemId: 'm', quantity: 1 }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('PosService discounts', () => {
  function discountService(user: unknown = managerUser) {
    return serviceFor({
      posReason: { findFirst: jest.fn().mockResolvedValue(discountReason) },
      posCheck: {
        findFirst: jest.fn().mockResolvedValue(lockedCheck()),
        update: jest.fn(),
      },
      posCheckLine: { findMany: jest.fn().mockResolvedValue([line('l1', 'SENT')]) },
      posDiscount: {
        create: jest.fn().mockResolvedValue({ id: 'd-1' }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      user: { findUnique: jest.fn().mockResolvedValue(user) },
    });
  }
  const twenty = {
    scope: 'BILL' as const,
    kind: 'PERCENT' as const,
    value: '20',
    reasonId: 'r-disc',
  };

  it('lets a cashier give up to their limit alone', async () => {
    const { service, tx } = discountService();
    await service.addDiscount(cashier, 'chk-1', { ...twenty, value: '10' });
    const created = (tx.posDiscount as Record<string, jest.Mock>).create;
    expect(created.mock.calls[0][0].data).toMatchObject({ approvedById: null });
  });

  it('asks for a manager above the cashier limit', async () => {
    const { service } = discountService();
    await expect(service.addDiscount(cashier, 'chk-1', twenty)).rejects.toThrow(
      POS_APPROVAL_NEEDED,
    );
  });

  it('does not take a cashier as the approver, or a wrong password', async () => {
    const asCashier = discountService(cashierUser).service;
    await expect(
      asCashier.addDiscount(cashier, 'chk-1', {
        ...twenty,
        approval: { email: 'c@k', password: '1234' },
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    const wrong = discountService().service;
    await expect(
      wrong.addDiscount(cashier, 'chk-1', {
        ...twenty,
        approval: { email: 'm@k', password: 'nope' },
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('records the manager who approved', async () => {
    const { service, tx } = discountService();
    await service.addDiscount(cashier, 'chk-1', {
      ...twenty,
      approval: { email: 'm@k', password: '1234' },
    });
    const created = (tx.posDiscount as Record<string, jest.Mock>).create;
    expect(created.mock.calls[0][0].data).toMatchObject({ approvedById: 'u-mgr' });
  });

  it('refuses everyone above the highest discount', async () => {
    const { service } = discountService();
    await expect(
      service.addDiscount(cashier, 'chk-1', {
        ...twenty,
        value: '60',
        approval: { email: 'm@k', password: '1234' },
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('PosService voids', () => {
  function voidService(lines: ReturnType<typeof line>[]) {
    return serviceFor({
      posReason: { findFirst: jest.fn().mockResolvedValue(voidReason) },
      posCheck: { findFirst: jest.fn().mockResolvedValue(lockedCheck(lines)), update: jest.fn() },
      posCheckLine: {
        update: jest.fn(),
        findMany: jest.fn().mockResolvedValue(lines.map((row) => ({ ...row, status: 'VOIDED' }))),
      },
      posDiscount: { findMany: jest.fn().mockResolvedValue([]), updateMany: jest.fn() },
      user: { findUnique: jest.fn().mockResolvedValue(managerUser) },
    });
  }

  it('lets a cashier void a line not yet sent', async () => {
    const { service, tx } = voidService([line('l1', 'PENDING')]);
    await service.voidLine(cashier, 'chk-1', 'l1', { reasonId: 'r-void' });
    const update = (tx.posCheckLine as Record<string, jest.Mock>).update;
    expect(update.mock.calls[0][0].data).toMatchObject({
      status: 'VOIDED',
      voidApprovedById: null,
    });
  });

  it('needs a manager to void a line the kitchen has', async () => {
    const { service } = voidService([line('l1', 'SENT')]);
    await expect(service.voidLine(cashier, 'chk-1', 'l1', { reasonId: 'r-void' })).rejects.toThrow(
      POS_APPROVAL_NEEDED,
    );
  });

  it('needs a manager to void a whole bill once anything was sent', async () => {
    const { service } = voidService([line('l1', 'PENDING'), line('l2', 'SENT')]);
    await expect(service.voidCheck(cashier, 'chk-1', { reasonId: 'r-void' })).rejects.toThrow(
      POS_APPROVAL_NEEDED,
    );
  });
});

describe('PosService settle', () => {
  // Two dishes at 50.00 = 100.00, VAT 15.00, total 115.00.
  function settleService(extra: Mocks = {}) {
    return serviceFor({
      posCheck: { findFirst: jest.fn().mockResolvedValue(lockedCheck()), update: jest.fn() },
      posCheckLine: { update: jest.fn(), updateMany: jest.fn() },
      posPayment: { createMany: jest.fn() },
      roomStay: { findFirst: jest.fn().mockResolvedValue(null) },
      recipe: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'rec-1',
            wastagePercent: new Prisma.Decimal(0),
            lines: [
              {
                itemId: 'rice',
                quantityPerPortion: new Prisma.Decimal('0.2'),
                item: { name: 'Rice', baseUnit: 'KG' },
              },
            ],
          },
        ]),
      },
      stockLocation: { findUnique: jest.fn().mockResolvedValue({ name: 'Hot Kitchen' }) },
      stockLayer: {
        // Only 0.3 kg left: the dish needs 0.4 kg. The sale still goes through.
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'layer-1',
            quantityBase: new Prisma.Decimal('0.3'),
            unitCost: new Prisma.Decimal('10'),
          },
        ]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      stockMovement: { create: jest.fn() },
      journalEntry: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'je-1' }),
      },
      documentSequence: { upsert: jest.fn().mockResolvedValue({ lastNumber: 7 }) },
      kot: { findMany: jest.fn().mockResolvedValue([]) },
      ...extra,
    });
  }

  it('refuses a payment short of the total', async () => {
    const { service } = settleService();
    await expect(
      service.settle(cashier, 'chk-1', { payments: [{ tender: 'CASH', amount: '100.00' }] }),
    ).rejects.toThrow('SAR 15.00 is still to pay.');
  });

  it('refuses a room charge to a room with no guest in it', async () => {
    const { service } = settleService();
    await expect(
      service.settle(cashier, 'chk-1', {
        payments: [
          { tender: 'ROOM_CHARGE', amount: '115.00', roomStayId: 'stay-1', guestName: 'Ali' },
        ],
      }),
    ).rejects.toThrow('That room has no guest checked in now.');
  });

  it('takes cash, draws what stock there is, costs the line and posts a balanced entry', async () => {
    const { service, tx } = settleService();
    await service.settle(cashier, 'chk-1', {
      payments: [{ tender: 'CASH', amount: '115.00', tendered: '200.00' }],
    });
    const payments = (tx.posPayment as Record<string, jest.Mock>).createMany.mock.calls[0][0].data;
    expect(payments[0].change.toFixed(2)).toBe('85.00');

    const movement = (tx.stockMovement as Record<string, jest.Mock>).create.mock.calls[0][0].data;
    expect(movement).toMatchObject({ type: 'SALE_USE', posCheckLineId: 'l1' });
    expect(movement.quantityBase.toString()).toBe('-0.3');

    const lineCost = (tx.posCheckLine as Record<string, jest.Mock>).update.mock.calls[0][0].data;
    expect(lineCost.cost.toFixed(2)).toBe('3.00');

    const entry = (tx.journalEntry as Record<string, jest.Mock>).create.mock.calls[0][0].data;
    expect(entry.sourceType).toBe('POS_CHECK');
    expect(entry.lines.create).toEqual([
      { account: '1010', side: 'DEBIT', amount: '115.00' },
      { account: '4100', side: 'CREDIT', amount: '100.00' },
      { account: '2200', side: 'CREDIT', amount: '15.00' },
    ]);

    const audit = (tx.auditLog as Record<string, jest.Mock>).create.mock.calls
      .map((call) => call[0].data)
      .find((row) => row.action === 'settle');
    expect(audit.after.stockShortfalls).toEqual([
      { item: 'Rice (kg)', needed: '0.4', drawn: '0.3' },
    ]);

    const closed = (tx.posCheck as Record<string, jest.Mock>).update.mock.calls.at(-1)![0].data;
    expect(closed).toMatchObject({ status: 'SETTLED', settledById: 'u-cash' });
  });
});
