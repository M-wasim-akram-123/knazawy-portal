import { journalBalanceError } from './ledger';
import {
  cashChange,
  checkClosedError,
  checkVoidNeedsApproval,
  coversError,
  isCardLast4,
  lineQuantityError,
  paymentCover,
  posCheckNumber,
  posCheckPosting,
  posDiscountDecision,
  searchPosMenu,
  statusAfterChange,
} from './pos';

const settings = {
  cashierDiscountLimitPercent: '10.00',
  maxDiscountPercent: '50.00',
  complimentaryNeedsApproval: true,
  voidAfterKotNeedsApproval: true,
};

describe('check status', () => {
  it('keeps a paid or voided check closed', () => {
    expect(checkClosedError('SETTLED')).toMatch(/paid/);
    expect(checkClosedError('VOIDED')).toMatch(/voided/);
    expect(checkClosedError('OPEN')).toBeNull();
    expect(checkClosedError('BILLED')).toBeNull();
  });

  it('reopens a printed bill when what is on it changes', () => {
    expect(statusAfterChange('BILLED')).toBe('OPEN');
    expect(statusAfterChange('OPEN')).toBe('OPEN');
  });
});

describe('till inputs', () => {
  it('checks covers, quantities and card digits', () => {
    expect(coversError(4)).toBeNull();
    expect(coversError(0)).not.toBeNull();
    expect(coversError(2.5)).not.toBeNull();
    expect(lineQuantityError(1)).toBeNull();
    expect(lineQuantityError(1000)).not.toBeNull();
    expect(isCardLast4('4242')).toBe(true);
    expect(isCardLast4('424')).toBe(false);
  });

  it('numbers a check after its outlet', () => {
    expect(posCheckNumber('MAIN', 12)).toBe('MAIN-000012');
  });
});

describe('posDiscountDecision', () => {
  it('lets a cashier give up to the limit alone', () => {
    expect(
      posDiscountDecision({
        settings,
        discountPercent: '10.00',
        role: 'CASHIER',
        complimentary: false,
      }),
    ).toBe('ALLOWED');
  });

  it('asks for a manager above the limit and refuses above the highest', () => {
    const base = { settings, role: 'CASHIER' as const, complimentary: false };
    expect(posDiscountDecision({ ...base, discountPercent: '20.00' })).toBe('NEEDS_APPROVAL');
    expect(posDiscountDecision({ ...base, discountPercent: '60.00' })).toBe('TOO_HIGH');
    expect(posDiscountDecision({ ...base, role: 'OUTLET_MANAGER', discountPercent: '60.00' })).toBe(
      'TOO_HIGH',
    );
  });

  it('asks for a manager for a free bill when the settings say so', () => {
    expect(
      posDiscountDecision({
        settings: { ...settings, maxDiscountPercent: '100.00' },
        discountPercent: '5.00',
        role: 'CASHIER',
        complimentary: true,
      }),
    ).toBe('NEEDS_APPROVAL');
    expect(
      posDiscountDecision({
        settings: { ...settings, complimentaryNeedsApproval: false },
        discountPercent: '5.00',
        role: 'CASHIER',
        complimentary: true,
      }),
    ).toBe('ALLOWED');
  });
});

describe('checkVoidNeedsApproval', () => {
  it('needs a manager only once something went to the kitchen', () => {
    expect(checkVoidNeedsApproval({ settings, lineStatuses: ['PENDING'], role: 'CASHIER' })).toBe(
      false,
    );
    expect(
      checkVoidNeedsApproval({ settings, lineStatuses: ['PENDING', 'SENT'], role: 'CASHIER' }),
    ).toBe(true);
    expect(
      checkVoidNeedsApproval({ settings, lineStatuses: ['SENT'], role: 'OUTLET_MANAGER' }),
    ).toBe(false);
  });
});

describe('paymentCover', () => {
  it('takes cash in excess and gives change', () => {
    expect(
      paymentCover({
        total: '57.50',
        cashPayable: '57.50',
        payments: [{ tender: 'CASH', amount: '57.50', tendered: '100' }],
      }),
    ).toEqual({ ok: true, due: '57.50', roundOff: '0.00', change: '42.50' });
  });

  it('uses the round-off only when the whole bill is cash', () => {
    expect(
      paymentCover({
        total: '57.48',
        cashPayable: '57.50',
        payments: [{ tender: 'CASH', amount: '57.50' }],
      }),
    ).toMatchObject({ ok: true, roundOff: '0.02' });
    expect(
      paymentCover({
        total: '57.48',
        cashPayable: '57.50',
        payments: [
          { tender: 'CASH', amount: '20.00' },
          { tender: 'CARD', amount: '37.48' },
        ],
      }),
    ).toMatchObject({ ok: true, roundOff: '0.00', due: '57.48' });
  });

  it('refuses short, excess and repeated payments', () => {
    const base = { total: '50.00', cashPayable: '50.00' };
    expect(paymentCover({ ...base, payments: [{ tender: 'CARD', amount: '40' }] })).toEqual({
      ok: false,
      error: 'SAR 10.00 is still to pay.',
    });
    expect(paymentCover({ ...base, payments: [{ tender: 'CARD', amount: '60' }] }).ok).toBe(false);
    expect(
      paymentCover({
        ...base,
        payments: [
          { tender: 'CARD', amount: '25' },
          { tender: 'CARD', amount: '25' },
        ],
      }).ok,
    ).toBe(false);
    expect(
      paymentCover({ ...base, payments: [{ tender: 'CARD', amount: '50', tendered: '60' }] }).ok,
    ).toBe(false);
    expect(
      paymentCover({ ...base, payments: [{ tender: 'CASH', amount: '50', tendered: '40' }] }).ok,
    ).toBe(false);
  });

  it('settles a free bill with no payment', () => {
    expect(paymentCover({ total: '0.00', cashPayable: '0.00', payments: [] }).ok).toBe(true);
    expect(paymentCover({ total: '1.00', cashPayable: '1.00', payments: [] }).ok).toBe(false);
  });

  it('works out change', () => {
    expect(cashChange('100', '57.50')).toBe('42.50');
    expect(cashChange('50', '57.50')).toBeNull();
    expect(cashChange('abc', '57.50')).toBeNull();
  });
});

describe('searchPosMenu', () => {
  const menu = [
    { code: 'KB1', name: 'Chicken kabsa', nameAr: 'كبسة دجاج' },
    { code: 'TEA', name: 'Karak tea', nameAr: null },
    { code: 'K', name: 'Kunafa', nameAr: null },
  ];

  it('puts an exact code first, then codes and names that start with the text', () => {
    expect(searchPosMenu(menu, 'k').map((row) => row.code)).toEqual(['K', 'KB1', 'TEA']);
    expect(searchPosMenu(menu, 'tea').map((row) => row.code)).toEqual(['TEA']);
    expect(searchPosMenu(menu, 'كبسة').map((row) => row.code)).toEqual(['KB1']);
    expect(searchPosMenu(menu, '')).toHaveLength(3);
  });
});

describe('posCheckPosting', () => {
  it('debits each tender and credits the sale and the VAT, balanced', () => {
    const lines = posCheckPosting({
      taxable: '100.00',
      vat: '15.00',
      roundOff: '0.00',
      payments: [
        { tender: 'CASH', amount: '15.00' },
        { tender: 'CARD', amount: '50.00' },
        { tender: 'ROOM_CHARGE', amount: '50.00' },
      ],
    });
    expect(lines.map((line) => `${line.side} ${line.account} ${line.amount}`)).toEqual([
      'DEBIT 1010 15.00',
      'DEBIT 1020 50.00',
      'DEBIT 1100 50.00',
      'CREDIT 4100 100.00',
      'CREDIT 2200 15.00',
    ]);
    expect(journalBalanceError(lines)).toBeNull();
  });

  it('books the cash round-off on its own account', () => {
    const up = posCheckPosting({
      taxable: '49.98',
      vat: '7.50',
      roundOff: '0.02',
      payments: [{ tender: 'CASH', amount: '57.50' }],
    });
    expect(up.at(-1)).toEqual({ account: '4190', side: 'CREDIT', amount: '0.02' });
    expect(journalBalanceError(up)).toBeNull();
    const down = posCheckPosting({
      taxable: '50.02',
      vat: '7.50',
      roundOff: '-0.02',
      payments: [{ tender: 'CASH', amount: '57.50' }],
    });
    expect(down.at(-1)).toEqual({ account: '4190', side: 'DEBIT', amount: '0.02' });
    expect(journalBalanceError(down)).toBeNull();
  });
});
