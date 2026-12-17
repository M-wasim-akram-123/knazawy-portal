import type { BaseUnit } from './enums';

/**
 * The restaurant sales report: what the till sold over a range of days, how it was paid, which
 * dishes sold best, and which kitchen ingredients the sales took out of stock. The API fetches
 * paid bills and their stock movements; these functions add them up, so the screen and any
 * export always agree.
 */

export interface SalesReportBillInput {
  id: string;
  number: string;
  settledAt: string;
  total: string;
  vat: string;
  discount: string;
  covers: number;
  waiterName: string | null;
  tableName: string | null;
  lines: Array<{
    name: string;
    category: string;
    quantity: number;
    amount: string;
    cost: string | null;
  }>;
  payments: Array<{ tender: string; amount: string }>;
}

export interface SalesReportStockInput {
  itemId: string;
  itemName: string;
  baseUnit: BaseUnit;
  quantity: string;
  cost: string;
}

export interface SalesReport {
  from: string;
  to: string;
  bills: number;
  covers: number;
  /** Paid by guests, VAT included. */
  sales: string;
  vat: string;
  discounts: string;
  /** Sales less VAT. */
  netSales: string;
  averageBill: string;
  /** Cost of the ingredients drawn for these sales. */
  foodCost: string;
  /** Food cost as a share of net sales, percent. */
  foodCostPercent: string;
  byTender: Array<{ tender: string; amount: string; bills: number }>;
  /** Hour of the day, 0 to 23, Asia/Riyadh. */
  byHour: Array<{ hour: number; sales: string; bills: number }>;
  byDay: Array<{ day: string; sales: string; bills: number }>;
  topItems: Array<{
    name: string;
    category: string;
    quantity: number;
    amount: string;
    cost: string;
  }>;
  byWaiter: Array<{ name: string; bills: number; sales: string }>;
  ingredients: Array<{
    itemId: string;
    itemName: string;
    baseUnit: BaseUnit;
    quantity: string;
    cost: string;
  }>;
  recentBills: Array<{
    id: string;
    number: string;
    settledAt: string;
    total: string;
    tableName: string | null;
    waiterName: string | null;
    tenders: string[];
  }>;
}

const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000;

/** The UTC instants that bound whole Riyadh days from `from` to `to` (YYYY-MM-DD, inclusive). */
export function riyadhDayRange(from: string, to: string): { start: Date; end: Date } {
  const start = new Date(Date.parse(`${from}T00:00:00Z`) - RIYADH_OFFSET_MS);
  const end = new Date(Date.parse(`${to}T00:00:00Z`) + 24 * 60 * 60 * 1000 - RIYADH_OFFSET_MS);
  return { start, end };
}

/** The first problem with a report range, or null. At most 92 days, so a report stays quick. */
export function salesRangeError(from: string, to: string): string | null {
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (!iso.test(from) || !iso.test(to)) return 'Choose dates for the report.';
  if (from > to) return 'The first day must come before the last day.';
  if ((Date.parse(to) - Date.parse(from)) / 86_400_000 > 92) return 'Choose at most 92 days.';
  return null;
}

export function summariseSales(input: {
  from: string;
  to: string;
  bills: readonly SalesReportBillInput[];
  stock: readonly SalesReportStockInput[];
}): SalesReport {
  const cents = (value: string | null) => Math.round(Number(value ?? 0) * 100);
  const money = (value: number) => (value / 100).toFixed(2);

  let sales = 0;
  let vat = 0;
  let discounts = 0;
  let covers = 0;
  let foodCost = 0;
  const tender = new Map<string, { amount: number; bills: number }>();
  const hour = new Map<number, { sales: number; bills: number }>();
  const day = new Map<string, { sales: number; bills: number }>();
  const items = new Map<
    string,
    { name: string; category: string; quantity: number; amount: number; cost: number }
  >();
  const waiters = new Map<string, { bills: number; sales: number }>();

  for (const bill of input.bills) {
    const total = cents(bill.total);
    sales += total;
    vat += cents(bill.vat);
    discounts += cents(bill.discount);
    covers += bill.covers;
    const local = new Date(Date.parse(bill.settledAt) + RIYADH_OFFSET_MS);
    const h = local.getUTCHours();
    const d = local.toISOString().slice(0, 10);
    const hourRow = hour.get(h) ?? { sales: 0, bills: 0 };
    hour.set(h, { sales: hourRow.sales + total, bills: hourRow.bills + 1 });
    const dayRow = day.get(d) ?? { sales: 0, bills: 0 };
    day.set(d, { sales: dayRow.sales + total, bills: dayRow.bills + 1 });
    const seen = new Set<string>();
    for (const payment of bill.payments) {
      const row = tender.get(payment.tender) ?? { amount: 0, bills: 0 };
      tender.set(payment.tender, {
        amount: row.amount + cents(payment.amount),
        bills: row.bills + (seen.has(payment.tender) ? 0 : 1),
      });
      seen.add(payment.tender);
    }
    for (const line of bill.lines) {
      const row = items.get(line.name) ?? {
        name: line.name,
        category: line.category,
        quantity: 0,
        amount: 0,
        cost: 0,
      };
      row.quantity += line.quantity;
      row.amount += cents(line.amount);
      row.cost += cents(line.cost);
      items.set(line.name, row);
      foodCost += cents(line.cost);
    }
    const waiter = bill.waiterName ?? '—';
    const waiterRow = waiters.get(waiter) ?? { bills: 0, sales: 0 };
    waiters.set(waiter, { bills: waiterRow.bills + 1, sales: waiterRow.sales + total });
  }

  const ingredients = new Map<
    string,
    { itemId: string; itemName: string; baseUnit: BaseUnit; quantity: number; cost: number }
  >();
  for (const move of input.stock) {
    const row = ingredients.get(move.itemId) ?? {
      itemId: move.itemId,
      itemName: move.itemName,
      baseUnit: move.baseUnit,
      quantity: 0,
      cost: 0,
    };
    row.quantity += Math.abs(Number(move.quantity));
    row.cost += Math.abs(cents(move.cost));
    ingredients.set(move.itemId, row);
  }

  const net = sales - vat;
  const count = input.bills.length;
  return {
    from: input.from,
    to: input.to,
    bills: count,
    covers,
    sales: money(sales),
    vat: money(vat),
    discounts: money(discounts),
    netSales: money(net),
    averageBill: money(count === 0 ? 0 : Math.round(sales / count)),
    foodCost: money(foodCost),
    foodCostPercent: net <= 0 ? '0.0' : ((foodCost / net) * 100).toFixed(1),
    byTender: [...tender.entries()]
      .map(([key, row]) => ({ tender: key, amount: money(row.amount), bills: row.bills }))
      .sort((a, b) => Number(b.amount) - Number(a.amount)),
    byHour: Array.from({ length: 24 }, (_, h) => ({
      hour: h,
      sales: money(hour.get(h)?.sales ?? 0),
      bills: hour.get(h)?.bills ?? 0,
    })),
    byDay: [...day.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, row]) => ({ day: key, sales: money(row.sales), bills: row.bills })),
    topItems: [...items.values()]
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 10)
      .map((row) => ({ ...row, amount: money(row.amount), cost: money(row.cost) })),
    byWaiter: [...waiters.entries()]
      .map(([name, row]) => ({ name, bills: row.bills, sales: money(row.sales) }))
      .sort((a, b) => Number(b.sales) - Number(a.sales)),
    ingredients: [...ingredients.values()]
      .sort((a, b) => b.cost - a.cost)
      .map((row) => ({ ...row, quantity: row.quantity.toFixed(3), cost: money(row.cost) })),
    recentBills: [...input.bills]
      .sort((a, b) => b.settledAt.localeCompare(a.settledAt))
      .slice(0, 12)
      .map((bill) => ({
        id: bill.id,
        number: bill.number,
        settledAt: bill.settledAt,
        total: bill.total,
        tableName: bill.tableName,
        waiterName: bill.waiterName,
        tenders: [...new Set(bill.payments.map((payment) => payment.tender))],
      })),
  };
}
