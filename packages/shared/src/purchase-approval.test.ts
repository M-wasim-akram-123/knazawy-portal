import { approvalError, nextApprovalStep, purchaseTotals } from './purchase-approval';

const open = { levelNumber: 1, title: 'Purchaser', approverId: null };
const named = { levelNumber: 2, title: 'PRC & CCM', approverId: 'user-2' };

describe('purchase approval', () => {
  it('goes through the levels in order', () => {
    expect(nextApprovalStep([named, open], [])).toBe(open);
    expect(nextApprovalStep([named, open], [{ levelNumber: 1 }])).toBe(named);
    expect(nextApprovalStep([named, open], [{ levelNumber: 1 }, { levelNumber: 2 }])).toBeNull();
  });

  it('keeps a named level for the named person, whatever their role', () => {
    const base = { step: named, done: [], requestedById: 'user-9' };
    expect(approvalError({ ...base, actor: { id: 'user-2', role: 'STOREKEEPER' } })).toBeNull();
    expect(approvalError({ ...base, actor: { id: 'user-3', role: 'ADMINISTRATOR' } })).toMatch(
      /someone else/,
    );
  });

  it('needs approval rights when no one is named', () => {
    const base = { step: open, done: [], requestedById: 'user-9' };
    expect(approvalError({ ...base, actor: { id: 'a', role: 'FINANCE_OFFICER' } })).toBeNull();
    expect(approvalError({ ...base, actor: { id: 'a', role: 'STOREKEEPER' } })).not.toBeNull();
  });

  it('refuses the requester and anyone who approved another level', () => {
    const actor = { id: 'a', role: 'ADMINISTRATOR' as const };
    expect(approvalError({ step: open, done: [], requestedById: 'a', actor })).toMatch(/own/);
    expect(
      approvalError({
        step: { ...open, levelNumber: 2 },
        done: [{ levelNumber: 1, approvedById: 'a' }],
        requestedById: 'b',
        actor,
      }),
    ).toMatch(/another level/);
  });
});

describe('purchase totals', () => {
  it('takes the discount off before VAT', () => {
    expect(
      purchaseTotals({
        lines: [
          { quantity: '10', unitPrice: '12.50' },
          { quantity: '0.333', unitPrice: '3' },
        ],
        discount: '26',
        vatPercent: '15',
      }),
    ).toEqual({ subtotal: '126.00', discount: '26.00', vat: '15.00', total: '115.00' });
  });

  it('refuses a discount above the lines', () => {
    const lines = [{ quantity: '1', unitPrice: '5' }];
    expect(purchaseTotals({ lines, discount: '5.01', vatPercent: '15' })).toBeNull();
  });
});
