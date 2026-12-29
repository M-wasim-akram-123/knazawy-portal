import { ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { AuditService } from '../audit/audit.service';

import { TransfersService } from './transfers.service';

const actor = {
  id: 'user-1',
  email: 'admin@karam.local',
  name: 'Karam Administrator',
  role: 'ADMINISTRATOR' as const,
  organisationId: 'org-1',
  branchId: 'branch-1',
};

const input = {
  fromLocationId: 'store',
  toLocationId: 'kitchen',
  sentOn: '2026-11-13',
  lines: [{ itemId: 'item-1', quantity: '30' }],
};

const flour = {
  id: 'item-1',
  name: 'Wheat flour',
  baseUnit: 'KG' as const,
  purchaseUnit: 'BAG',
  conversionToBase: new Prisma.Decimal('25'),
};

const older = new Date('2026-11-01T00:00:00.000Z');
const newer = new Date('2026-11-13T00:00:00.000Z');

function draw(id: string, quantity: string, unitCost: string, receivedOn: Date) {
  return {
    id,
    quantityBase: new Prisma.Decimal(quantity),
    unitCost: new Prisma.Decimal(unitCost),
    receivedOn,
    batchNumber: null,
    expiresOn: null,
  };
}

function transfer(status: string, over: Record<string, unknown> = {}) {
  return {
    id: 'tr-1',
    number: 'TR-00001',
    fromLocationId: 'store',
    fromLocation: { id: 'store', name: 'Dry store', branchId: 'branch-1' },
    toLocationId: 'kitchen',
    toLocation: { id: 'kitchen', name: 'Kitchen', branchId: 'branch-1' },
    status,
    sentOn: newer,
    receivedOn: null,
    requestedById: 'user-2',
    requestedBy: { name: 'Store Keeper' },
    decidedBy: null,
    decisionNote: null,
    dispatchedBy: null,
    dispatchedAt: null,
    receivedBy: null,
    differenceNote: null,
    lines: [
      {
        id: 'line-1',
        itemId: 'item-1',
        item: flour,
        quantityBase: new Prisma.Decimal('30'),
        receivedBase: null,
        cost: new Prisma.Decimal('6100'),
        differenceCost: null,
        draws: [draw('draw-1', '25', '200', older), draw('draw-2', '5', '220', newer)],
      },
    ],
    ...over,
  };
}

function setup(row: ReturnType<typeof transfer>) {
  const tx = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    stockLocation: {
      findFirst: jest
        .fn()
        .mockImplementation(({ where }: { where: { id: string } }) =>
          Promise.resolve({ id: where.id, name: where.id, branchId: 'branch-1' }),
        ),
    },
    item: { findMany: jest.fn().mockResolvedValue([flour]) },
    documentSequence: { upsert: jest.fn().mockResolvedValue({ lastNumber: 1 }) },
    stockTransfer: {
      findFirst: jest.fn().mockResolvedValue(row),
      create: jest.fn().mockResolvedValue(row),
      update: jest
        .fn()
        .mockImplementation(({ data }: { data: { status: string } }) =>
          Promise.resolve({ ...row, status: data.status }),
        ),
    },
    stockTransferLine: { update: jest.fn().mockResolvedValue({}) },
    stockTransferDraw: { create: jest.fn().mockResolvedValue({}) },
    stockLayer: {
      findMany: jest.fn().mockResolvedValue([
        draw('old', '25', '200', older),
        draw('new', '90', '220', newer),
      ]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      create: jest.fn().mockResolvedValue({ id: 'dest-layer' }),
    },
    stockMovement: { create: jest.fn().mockResolvedValue({ id: 'move-1' }) },
    auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
  };
  const prisma = {
    ...tx,
    $transaction: (run: (client: object) => Promise<unknown>) => run(tx),
  };
  return { tx, service: new TransfersService(prisma as never, new AuditService()) };
}

function movements(create: jest.Mock): string[][] {
  return create.mock.calls.map(
    (call: [{ data: { type: string; quantityBase: Prisma.Decimal } }]) => [
      call[0].data.type,
      call[0].data.quantityBase.toString(),
    ],
  );
}

describe('TransfersService', () => {
  it('refuses an airline user and a transfer into the same location', async () => {
    const { service } = setup(transfer('REQUESTED'));
    await expect(
      service.create({ ...actor, role: 'AIRLINE_REQUESTER' }, input),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.create(actor, { ...input, toLocationId: 'store' })).rejects.toThrow(
      'Choose two different locations.',
    );
  });

  it('moves no stock when a transfer is only asked for', async () => {
    const { tx, service } = setup(transfer('REQUESTED'));
    const result = await service.create(actor, input);
    expect(result.status).toBe('REQUESTED');
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
    expect(tx.stockLayer.updateMany).not.toHaveBeenCalled();
  });

  it('needs someone else to approve, but lets the requester withdraw', async () => {
    const { service } = setup(transfer('REQUESTED', { requestedById: actor.id }));
    await expect(service.decide(actor, 'tr-1', { approve: true })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    const result = await service.decide(actor, 'tr-1', { approve: false, note: 'Not needed' });
    expect(result.status).toBe('REJECTED');
  });

  it('refuses to send before approval', async () => {
    const { tx, service } = setup(transfer('REQUESTED'));
    await expect(service.dispatch(actor, 'tr-1')).rejects.toThrow(
      'Only an approved transfer can be sent.',
    );
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
  });

  it('takes the oldest flour first when it is sent', async () => {
    const { tx, service } = setup(transfer('APPROVED'));
    const result = await service.dispatch(actor, 'tr-1');
    expect(result.status).toBe('SENT');
    expect(movements(tx.stockMovement.create)).toEqual([
      ['TRANSFER_OUT', '-25'],
      ['TRANSFER_OUT', '-5'],
    ]);
    expect(tx.stockTransferDraw.create).toHaveBeenCalledTimes(2);
    expect(tx.stockTransferLine.update).toHaveBeenCalledWith({
      where: { id: 'line-1' },
      data: { cost: new Prisma.Decimal('6100') },
    });
  });

  it('only lets the sending branch send', async () => {
    const { service } = setup(
      transfer('APPROVED', {
        fromLocation: { id: 'store', name: 'Dry store', branchId: 'branch-2' },
      }),
    );
    await expect(service.dispatch(actor, 'tr-1')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('opens the same cost at the destination when everything arrives', async () => {
    const { tx, service } = setup(transfer('SENT'));
    const result = await service.receive(actor, 'tr-1', { receivedOn: '2026-11-14' });
    expect(result.status).toBe('RECEIVED');
    expect(tx.stockLayer.create).toHaveBeenNthCalledWith(1, {
      data: expect.objectContaining({
        locationId: 'kitchen',
        transferDrawId: 'draw-1',
        quantityBase: new Prisma.Decimal('25'),
        unitCost: new Prisma.Decimal('200'),
        receivedOn: older,
      }),
    });
    expect(tx.stockTransferLine.update).toHaveBeenCalledWith({
      where: { id: 'line-1' },
      data: {
        receivedBase: new Prisma.Decimal('30'),
        differenceCost: new Prisma.Decimal('0'),
      },
    });
  });

  it('needs a reason for a shortfall and records what it cost', async () => {
    const { tx, service } = setup(transfer('SENT'));
    const short = { receivedOn: '2026-11-14', lines: [{ lineId: 'line-1', quantity: '24' }] };
    await expect(service.receive(actor, 'tr-1', short)).rejects.toThrow(
      'Say why less Wheat flour arrived than was sent.',
    );
    expect(tx.stockLayer.create).not.toHaveBeenCalled();

    await service.receive(actor, 'tr-1', { ...short, differenceNote: 'One bag burst' });
    expect(movements(tx.stockMovement.create)).toEqual([['TRANSFER_IN', '24']]);
    // One of the oldest at 200 and all five of the newer at 220 are missing.
    expect(tx.stockTransferLine.update).toHaveBeenCalledWith({
      where: { id: 'line-1' },
      data: {
        receivedBase: new Prisma.Decimal('24'),
        differenceCost: new Prisma.Decimal('1300'),
      },
    });
  });

  it('refuses more than was sent, and refuses to receive twice', async () => {
    const sent = setup(transfer('SENT'));
    await expect(
      sent.service.receive(actor, 'tr-1', {
        receivedOn: '2026-11-14',
        lines: [{ lineId: 'line-1', quantity: '31' }],
      }),
    ).rejects.toThrow('More Wheat flour cannot arrive than was sent.');

    const done = setup(transfer('RECEIVED'));
    await expect(
      done.service.receive(actor, 'tr-1', { receivedOn: '2026-11-14' }),
    ).rejects.toThrow('This transfer has already been received.');
    expect(done.tx.stockLayer.create).not.toHaveBeenCalled();
  });
});
