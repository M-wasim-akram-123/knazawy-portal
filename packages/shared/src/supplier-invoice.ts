import type { Role } from './enums';
import { can } from './rbac';
import type { StatusTone } from './status';

/**
 * A supplier's invoice is checked against the order and the goods received. It is owed only
 * once someone other than the person who typed it has approved it, and then it never changes.
 */
export const SUPPLIER_INVOICE_STATUSES = ['ENTERED', 'APPROVED', 'POSTED', 'CANCELLED'] as const;

export type SupplierInvoiceStatus = (typeof SUPPLIER_INVOICE_STATUSES)[number];

export const SUPPLIER_INVOICE_STATUS_LABELS: Record<SupplierInvoiceStatus, string> = {
  ENTERED: 'Waiting for approval',
  APPROVED: 'Approved',
  POSTED: 'Posted',
  CANCELLED: 'Cancelled',
};

export function supplierInvoiceTone(status: SupplierInvoiceStatus): StatusTone {
  if (status === 'POSTED') return 'done';
  if (status === 'CANCELLED') return 'problem';
  return 'progress';
}

/** Whoever orders goods or approves buying can type a supplier's invoice in. */
export function canEnterSupplierInvoice(role: Role): boolean {
  return can(role, 'purchases', 'C') || can(role, 'purchases', 'A');
}

export function canPostSupplierInvoice(role: Role): boolean {
  return can(role, 'purchases', 'A');
}

/** VAT may differ from ours by this much through rounding, SAR. */
export const VAT_TOLERANCE = '0.05';

export interface InvoiceMatchLineInput {
  key: string;
  orderedQuantity: string;
  /** Accepted on this receipt. */
  receivedQuantity: string;
  invoicedQuantity: string;
  orderPrice: string;
  invoicePrice: string;
}

export interface InvoiceMatchLine {
  key: string;
  /** Invoiced less received. */
  quantityDifference: string;
  /** Invoice price less order price, for one unit. */
  priceDifference: string;
  /** What the invoice asks for on this line beyond the goods received at the order price. */
  amountDifference: string;
  invoiceAmount: string;
  matches: boolean;
}

export interface InvoiceMatch {
  lines: InvoiceMatchLine[];
  subtotal: string;
  expectedDiscount: string;
  discountDifference: string;
  expectedVat: string;
  vatDifference: string;
  expectedTotal: string;
  total: string;
  totalDifference: string;
  matches: boolean;
}

/**
 * Compares an invoice with its order and receipt. The order's discount is expected in
 * proportion to the goods received. Null when an amount is not valid or the discount is more
 * than the lines.
 */
export function matchSupplierInvoice(input: {
  lines: readonly InvoiceMatchLineInput[];
  /** What the whole order comes to before its discount. */
  orderSubtotal: string;
  orderDiscount: string;
  vatPercent: string;
  discount: string;
  vat: string;
}): InvoiceMatch | null {
  const orderSubtotal = units(input.orderSubtotal, 2);
  const orderDiscount = units(input.orderDiscount, 2);
  const rate = units(input.vatPercent, 2);
  const discount = units(input.discount, 2);
  const vat = units(input.vat, 2);
  if (
    orderSubtotal === null ||
    orderDiscount === null ||
    rate === null ||
    discount === null ||
    vat === null
  ) {
    return null;
  }

  let subtotal = 0n;
  let expectedSubtotal = 0n;
  const lines: InvoiceMatchLine[] = [];
  for (const line of input.lines) {
    const received = units(line.receivedQuantity, 3);
    const invoiced = units(line.invoicedQuantity, 3);
    const orderPrice = units(line.orderPrice, 2);
    const invoicePrice = units(line.invoicePrice, 2);
    if (received === null || invoiced === null || orderPrice === null || invoicePrice === null) {
      return null;
    }
    const amount = divide(invoiced * invoicePrice, 1000n);
    const expected = divide(received * orderPrice, 1000n);
    subtotal += amount;
    expectedSubtotal += expected;
    lines.push({
      key: line.key,
      quantityDifference: text(invoiced - received, 3),
      priceDifference: text(invoicePrice - orderPrice, 2),
      amountDifference: text(amount - expected, 2),
      invoiceAmount: text(amount, 2),
      matches: invoiced === received && invoicePrice === orderPrice,
    });
  }
  if (discount > subtotal) return null;

  const expectedDiscount =
    orderSubtotal === 0n ? 0n : divide(orderDiscount * expectedSubtotal, orderSubtotal);
  // VAT is checked on what the invoice itself charges, so a price difference is not counted twice.
  const expectedVat = divide((subtotal - discount) * rate, 10000n);
  const expectedTotal =
    expectedSubtotal -
    expectedDiscount +
    divide((expectedSubtotal - expectedDiscount) * rate, 10000n);
  const total = subtotal - discount + vat;
  const vatDifference = vat - expectedVat;
  const tolerance = units(VAT_TOLERANCE, 2) ?? 0n;
  return {
    lines,
    subtotal: text(subtotal, 2),
    expectedDiscount: text(expectedDiscount, 2),
    discountDifference: text(discount - expectedDiscount, 2),
    expectedVat: text(expectedVat, 2),
    vatDifference: text(vatDifference, 2),
    expectedTotal: text(expectedTotal, 2),
    total: text(total, 2),
    totalDifference: text(total - expectedTotal, 2),
    matches:
      lines.every((line) => line.matches) &&
      discount === expectedDiscount &&
      (vatDifference < 0n ? -vatDifference : vatDifference) <= tolerance,
  };
}

/** A receipt still waiting for the supplier's invoice, with what a matching one would say. */
export interface ReceiptToInvoiceRecord {
  receiptId: string;
  receiptNumber: string;
  receivedOn: string;
  purchaseNumber: string;
  supplierName: string;
  vatPercent: string;
  orderSubtotal: string;
  orderDiscount: string;
  lines: Array<{
    receiptLineId: string;
    itemCode: string;
    itemName: string;
    purchaseUnit: string;
    orderedQuantity: string;
    receivedQuantity: string;
    orderPrice: string;
  }>;
}

export interface SupplierInvoiceLineRecord extends InvoiceMatchLine {
  itemCode: string;
  itemName: string;
  purchaseUnit: string;
  orderedQuantity: string;
  receivedQuantity: string;
  invoicedQuantity: string;
  orderPrice: string;
  invoicePrice: string;
}

export interface SupplierInvoiceRecord {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  supplierName: string;
  purchaseNumber: string;
  receiptNumber: string;
  status: SupplierInvoiceStatus;
  discount: string;
  vat: string;
  match: Omit<InvoiceMatch, 'lines'>;
  lines: SupplierInvoiceLineRecord[];
  enteredById: string;
  enteredByName: string;
  approvedByName: string | null;
  approvedAt: string | null;
  decisionNote: string | null;
  postedByName: string | null;
  postedAt: string | null;
}

function units(value: string, places: number): bigint | null {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!match) return null;
  const fraction = match[2] ?? '';
  if (/[1-9]/.test(fraction.slice(places))) return null;
  return BigInt(match[1]! + fraction.slice(0, places).padEnd(places, '0'));
}

function divide(numerator: bigint, denominator: bigint): bigint {
  return (numerator * 2n + denominator) / (denominator * 2n);
}

function text(value: bigint, places: number): string {
  const digits = (value < 0n ? -value : value).toString().padStart(places + 1, '0');
  return `${value < 0n ? '-' : ''}${digits.slice(0, -places)}.${digits.slice(-places)}`;
}
