import { riyadhDayRange, salesRangeError, summariseSales } from './pos-report';

const bill = (over: Partial<Parameters<typeof summariseSales>[0]['bills'][number]> = {}) => ({
  id: 'b1',
  number: 'MAIN-000001',
  settledAt: '2026-12-10T10:30:00.000Z',
  total: '115.00',
  vat: '15.00',
  discount: '0.00',
  covers: 2,
  waiterName: 'Hamza',
  tableName: 'T-01',
  lines: [
    { name: 'Chicken biryani', category: 'Mains', quantity: 2, amount: '100.00', cost: '30.00' },
  ],
  payments: [{ tender: 'CASH', amount: '115.00' }],
  ...over,
});

describe('sales report', () => {
  it('turns Riyadh days into UTC bounds', () => {
    const range = riyadhDayRange('2026-12-10', '2026-12-10');
    expect(range.start.toISOString()).toBe('2026-12-09T21:00:00.000Z');
    expect(range.end.toISOString()).toBe('2026-12-10T21:00:00.000Z');
  });

  it('checks the range', () => {
    expect(salesRangeError('2026-12-10', '2026-12-01')).toMatch(/before/);
    expect(salesRangeError('2026-01-01', '2026-12-31')).toMatch(/92/);
    expect(salesRangeError('2026-12-01', '2026-12-10')).toBeNull();
  });

  it('adds up sales, VAT, food cost and the payment mix', () => {
    const report = summariseSales({
      from: '2026-12-10',
      to: '2026-12-10',
      bills: [
        bill(),
        bill({
          id: 'b2',
          number: 'MAIN-000002',
          settledAt: '2026-12-10T17:05:00.000Z',
          total: '57.50',
          vat: '7.50',
          discount: '5.00',
          covers: 1,
          waiterName: 'Bilal',
          lines: [
            {
              name: 'Tea and biscuits',
              category: 'Snacks',
              quantity: 5,
              amount: '50.00',
              cost: '10.00',
            },
          ],
          payments: [{ tender: 'CARD', amount: '57.50' }],
        }),
      ],
      stock: [
        {
          itemId: 'rice',
          itemName: 'Basmati rice',
          baseUnit: 'KG',
          quantity: '-0.400',
          cost: '-6.00',
        },
        {
          itemId: 'rice',
          itemName: 'Basmati rice',
          baseUnit: 'KG',
          quantity: '-0.200',
          cost: '-3.00',
        },
      ],
    });
    expect(report).toMatchObject({
      bills: 2,
      covers: 3,
      sales: '172.50',
      vat: '22.50',
      netSales: '150.00',
      discounts: '5.00',
      averageBill: '86.25',
      foodCost: '40.00',
      foodCostPercent: '26.7',
    });
    expect(report.byTender).toEqual([
      { tender: 'CASH', amount: '115.00', bills: 1 },
      { tender: 'CARD', amount: '57.50', bills: 1 },
    ]);
    // 10:30 UTC is 13:30 in Riyadh; 17:05 UTC is 20:05.
    expect(report.byHour[13]).toEqual({ hour: 13, sales: '115.00', bills: 1 });
    expect(report.byHour[20]?.bills).toBe(1);
    expect(report.topItems[0]).toMatchObject({
      name: 'Chicken biryani',
      quantity: 2,
      amount: '100.00',
    });
    expect(report.ingredients).toEqual([
      { itemId: 'rice', itemName: 'Basmati rice', baseUnit: 'KG', quantity: '0.600', cost: '9.00' },
    ]);
    expect(report.recentBills[0]?.number).toBe('MAIN-000002');
  });

  it('gives an empty day zeros, not errors', () => {
    const report = summariseSales({ from: '2026-12-10', to: '2026-12-10', bills: [], stock: [] });
    expect(report).toMatchObject({
      bills: 0,
      sales: '0.00',
      averageBill: '0.00',
      foodCostPercent: '0.0',
    });
  });
});
