import { ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { ReportsService } from './reports.service';

const admin = {
  id: 'user-1',
  email: 'admin@karam.local',
  name: 'Karam Administrator',
  role: 'ADMINISTRATOR' as const,
  organisationId: 'org-1',
  branchId: 'branch-1',
};

const airline = { ...admin, role: 'AIRLINE_REQUESTER' as const };

describe('ReportsService', () => {
  it('blocks airline users from viewing inventory reports', async () => {
    const service = new ReportsService({} as never);
    await expect(service.inventoryDashboard(airline, {})).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.purchaseReport(airline, {})).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('computes dashboard totals and below-reorder count', async () => {
    const prisma = {
      purchase: {
        findMany: jest.fn().mockResolvedValue([
          {
            status: 'SENT',
            lines: [{ quantity: new Prisma.Decimal('10'), unitPrice: new Prisma.Decimal('25') }],
          },
        ]),
      },
      goodsReceipt: {
        findMany: jest.fn().mockResolvedValue([
          {
            lines: [{ quantityBase: new Prisma.Decimal('10'), unitCost: new Prisma.Decimal('25') }],
          },
        ]),
      },
      stockLayer: {
        findMany: jest.fn().mockResolvedValue([
          {
            itemId: 'item-1',
            quantityBase: new Prisma.Decimal('4'),
            unitCost: new Prisma.Decimal('25'),
            item: { reorderLevel: new Prisma.Decimal('5') },
          },
        ]),
      },
      stockIssue: {
        findMany: jest.fn().mockResolvedValue([
          { reason: 'WASTAGE', lines: [{ cost: new Prisma.Decimal('30') }] },
        ]),
      },
      stockTransfer: {
        findMany: jest.fn().mockResolvedValue([{ status: 'SENT' }]),
      },
    };
    const service = new ReportsService(prisma as never);
    const summary = await service.inventoryDashboard(admin, {});

    expect(summary).toEqual({
      totalPurchaseValue: '250.00',
      totalGoodsReceivedValue: '250.00',
      pendingPurchaseOrders: 1,
      currentStockValue: '100.00',
      totalIssueValue: '30.00',
      wastageValue: '30.00',
      totalTransfers: 1,
      pendingTransfers: 1,
      belowReorderCount: 1,
    });
  });
});
