import { matchSupplierInvoice } from './supplier-invoice';

const line = {
  key: 'a',
  orderedQuantity: '10',
  receivedQuantity: '8',
  invoicedQuantity: '8',
  orderPrice: '25.00',
  invoicePrice: '25.00',
};
const order = { orderSubtotal: '250.00', orderDiscount: '25.00', vatPercent: '15.00' };

describe('matchSupplierInvoice', () => {
  it('matches an invoice for exactly what arrived, with its share of the discount', () => {
    const match = matchSupplierInvoice({ ...order, lines: [line], discount: '20', vat: '27.00' });
    expect(match).toMatchObject({
      subtotal: '200.00',
      expectedDiscount: '20.00',
      expectedVat: '27.00',
      total: '207.00',
      totalDifference: '0.00',
      matches: true,
    });
  });

  it('shows goods invoiced that never arrived', () => {
    const match = matchSupplierInvoice({
      ...order,
      lines: [{ ...line, invoicedQuantity: '10' }],
      discount: '20',
      vat: '34.50',
    });
    expect(match?.matches).toBe(false);
    expect(match?.lines[0]).toMatchObject({
      quantityDifference: '2.000',
      amountDifference: '50.00',
      matches: false,
    });
  });

  it('shows a price above the order, and a lower one', () => {
    const at = (invoicePrice: string) =>
      matchSupplierInvoice({
        ...order,
        lines: [{ ...line, invoicePrice }],
        discount: '20',
        vat: '27',
      })?.lines[0]?.priceDifference;
    expect(at('26.50')).toBe('1.50');
    expect(at('24')).toBe('-1.00');
  });

  it('allows a few halalas of VAT rounding and no more', () => {
    const vat = (value: string) =>
      matchSupplierInvoice({ ...order, lines: [line], discount: '20', vat: value })?.matches;
    expect(vat('27.05')).toBe(true);
    expect(vat('26.94')).toBe(false);
  });

  it('refuses a missing discount and an invalid amount', () => {
    expect(
      matchSupplierInvoice({ ...order, lines: [line], discount: '0', vat: '30' })?.matches,
    ).toBe(false);
    expect(
      matchSupplierInvoice({ ...order, lines: [line], discount: '201', vat: '0' }),
    ).toBeNull();
    expect(matchSupplierInvoice({ ...order, lines: [line], discount: 'x', vat: '0' })).toBeNull();
  });
});
