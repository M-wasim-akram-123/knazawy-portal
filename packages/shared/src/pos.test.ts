import {
  DEFAULT_POS_SETTINGS,
  discountDecision,
  isSaudiVatNumber,
  mealSessionError,
  menuCodeError,
  posSettingsError,
  posTotals,
  sessionAt,
  voidNeedsApproval,
} from './pos';

const vat = { vatRatePercent: '15', pricesIncludeVat: false };

function totals(input: Parameters<typeof posTotals>[0]) {
  const result = posTotals(input);
  if (!result.ok) throw new Error(result.error);
  return result.totals;
}

describe('POS settings', () => {
  it('accepts the defaults', () => {
    expect(posSettingsError(DEFAULT_POS_SETTINGS)).toBeNull();
  });

  it('keeps the cashier limit at or below the highest discount', () => {
    expect(
      posSettingsError({
        ...DEFAULT_POS_SETTINGS,
        cashierDiscountLimitPercent: '30',
        maxDiscountPercent: '20',
      }),
    ).toMatch(/cannot be above/);
  });

  it('checks percentages, round-off and the VAT number', () => {
    expect(posSettingsError({ ...DEFAULT_POS_SETTINGS, vatRatePercent: '101' })).toMatch(/VAT/);
    expect(posSettingsError({ ...DEFAULT_POS_SETTINGS, roundOffStep: '0.03' as '0.05' })).toMatch(
      /round-off/,
    );
    expect(posSettingsError({ ...DEFAULT_POS_SETTINGS, vatNumber: '123' })).toMatch(/15 digits/);
    expect(isSaudiVatNumber('300000000000003')).toBe(true);
    expect(isSaudiVatNumber('310000000000004')).toBe(false);
  });
});

describe('bill totals', () => {
  it('takes the discount off before VAT: 40.00 less 25% is 30.00, VAT 4.50, total 34.50', () => {
    const bill = totals({
      ...vat,
      lines: [{ key: 'a', category: 'Mains', quantity: 1, unitPrice: '40.00' }],
      discounts: [{ scope: 'BILL', kind: 'PERCENT', value: '25' }],
    });
    expect(bill).toMatchObject({
      subtotal: '40.00',
      discount: '10.00',
      taxable: '30.00',
      vat: '4.50',
      total: '34.50',
      discountPercent: '25.00',
    });
  });

  it('adds modifiers and quantity, and charges VAT line by line', () => {
    const bill = totals({
      ...vat,
      lines: [
        { key: 'a', category: 'Mains', quantity: 2, unitPrice: '30.00', modifierTotal: '2.50' },
        { key: 'b', category: 'Drinks', quantity: 3, unitPrice: '3.33' },
      ],
    });
    expect(bill.lines[0]).toMatchObject({ net: '65.00', vat: '9.75', total: '74.75' });
    expect(bill.lines[1]).toMatchObject({ net: '9.99', vat: '1.50', total: '11.49' });
    expect(bill.total).toBe('86.24');
  });

  it('applies item, then category, then bill discounts, and spreads them to the halala', () => {
    const bill = totals({
      ...vat,
      lines: [
        { key: 'a', category: 'Mains', quantity: 1, unitPrice: '10.00' },
        { key: 'b', category: 'Mains', quantity: 1, unitPrice: '10.00' },
        { key: 'c', category: 'Mains', quantity: 1, unitPrice: '10.00' },
        { key: 'd', category: 'Drinks', quantity: 1, unitPrice: '5.00' },
      ],
      discounts: [
        { scope: 'BILL', kind: 'AMOUNT', value: '1.00' },
        { scope: 'ITEM', kind: 'AMOUNT', value: '2.00', lineKey: 'a' },
        { scope: 'CATEGORY', kind: 'PERCENT', value: '10', category: 'Mains' },
      ],
    });
    // Item: a 10 → 8. Category 10% of 28 = 2.80, shared 0.80/1.00/1.00. Bill 1.00 over 30.20.
    const discounts = bill.lines.map((line) => line.discount);
    expect(bill.discount).toBe('5.80');
    expect(discounts.reduce((sum, value) => sum + Number(value), 0)).toBeCloseTo(5.8, 5);
    expect(bill.taxable).toBe('29.20');
    expect(bill.vat).toBe('4.38');
  });

  it('takes VAT out of prices that include it', () => {
    const bill = totals({
      vatRatePercent: '15',
      pricesIncludeVat: true,
      lines: [{ key: 'a', category: 'Mains', quantity: 1, unitPrice: '11.50' }],
    });
    expect(bill).toMatchObject({ subtotal: '10.00', vat: '1.50', total: '11.50' });
  });

  it('rounds cash to the outlet step and shows the difference', () => {
    const bill = totals({
      ...vat,
      roundOffStep: '0.50',
      lines: [{ key: 'a', category: 'Mains', quantity: 1, unitPrice: '10.10' }],
    });
    expect(bill.total).toBe('11.62');
    expect(bill.cashPayable).toBe('11.50');
    expect(bill.roundOff).toBe('-0.12');
  });

  it('refuses a fixed discount larger than what it applies to, and bad quantities', () => {
    expect(
      posTotals({
        ...vat,
        lines: [{ key: 'a', category: 'Mains', quantity: 1, unitPrice: '5.00' }],
        discounts: [{ scope: 'BILL', kind: 'AMOUNT', value: '6.00' }],
      }),
    ).toEqual({ ok: false, error: 'A discount cannot be more than what it applies to.' });
    expect(
      posTotals({ ...vat, lines: [{ key: 'a', category: 'M', quantity: 0, unitPrice: '5' }] }).ok,
    ).toBe(false);
  });

  it('gives an empty bill zero totals', () => {
    expect(totals({ ...vat, lines: [] })).toMatchObject({ total: '0.00', discountPercent: '0.00' });
  });
});

describe('approvals', () => {
  const settings = { cashierDiscountLimitPercent: '10', maxDiscountPercent: '50' };

  it('lets a cashier discount up to the limit, then asks for a manager', () => {
    expect(discountDecision({ settings, discountPercent: '10.00', role: 'CASHIER' })).toBe(
      'ALLOWED',
    );
    expect(discountDecision({ settings, discountPercent: '10.01', role: 'CASHIER' })).toBe(
      'NEEDS_APPROVAL',
    );
    expect(discountDecision({ settings, discountPercent: '30', role: 'OUTLET_MANAGER' })).toBe(
      'ALLOWED',
    );
  });

  it('refuses everyone over the highest discount', () => {
    expect(discountDecision({ settings, discountPercent: '51', role: 'ADMINISTRATOR' })).toBe(
      'TOO_HIGH',
    );
  });

  it('asks for a manager to void a line only after it went to the kitchen', () => {
    const on = { voidAfterKotNeedsApproval: true };
    expect(voidNeedsApproval({ settings: on, sentToKitchen: false, role: 'CASHIER' })).toBe(false);
    expect(voidNeedsApproval({ settings: on, sentToKitchen: true, role: 'CASHIER' })).toBe(true);
    expect(voidNeedsApproval({ settings: on, sentToKitchen: true, role: 'OUTLET_MANAGER' })).toBe(
      false,
    );
    expect(
      voidNeedsApproval({
        settings: { voidAfterKotNeedsApproval: false },
        sentToKitchen: true,
        role: 'CASHIER',
      }),
    ).toBe(false);
  });
});

describe('set-up rules', () => {
  it('finds the meal session at a time, including one past midnight', () => {
    const sessions = [
      { name: 'Lunch', startsAt: '12:00', endsAt: '16:00', active: true },
      { name: 'Late', startsAt: '22:00', endsAt: '02:00', active: true },
    ];
    expect(sessionAt(sessions, '13:30')?.name).toBe('Lunch');
    expect(sessionAt(sessions, '01:15')?.name).toBe('Late');
    expect(sessionAt(sessions, '17:00')).toBeNull();
    expect(mealSessionError('12:00', '12:00')).toMatch(/different/);
    expect(mealSessionError('9:00', '12:00')).toMatch(/HH:MM/);
  });

  it('accepts short menu codes only', () => {
    expect(menuCodeError('BIR-01')).toBeNull();
    expect(menuCodeError('has space')).not.toBeNull();
  });
});
