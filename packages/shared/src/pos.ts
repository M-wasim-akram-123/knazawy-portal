import type { Role } from './enums';
import { can } from './rbac';

/**
 * On-spot sales at Karam's own outlets: dine-in, direct sale and room charge.
 *
 * Every control the till obeys (VAT rate, the discount a cashier may give alone, whether a void
 * after the kitchen ticket needs a manager, cash round-off) lives in one settings record that an
 * administrator edits on the Settings tab. The API reads it on every check; the till only shows
 * what these functions return.
 *
 * Money is SAR to 2 decimal places, worked in whole halalas so no total drifts.
 */

export const POS_REASON_KINDS = ['DISCOUNT', 'VOID', 'COMPLIMENTARY', 'REVERSAL'] as const;

export type PosReasonKind = (typeof POS_REASON_KINDS)[number];

export const POS_REASON_KIND_LABELS: Record<PosReasonKind, string> = {
  DISCOUNT: 'Discount',
  VOID: 'Void',
  COMPLIMENTARY: 'Complimentary',
  REVERSAL: 'Reversal',
};

/** Cash round-off steps an outlet may use. 0.00 means no round-off. */
export const ROUND_OFF_STEPS = ['0.00', '0.05', '0.10', '0.25', '0.50', '1.00'] as const;

export type RoundOffStep = (typeof ROUND_OFF_STEPS)[number];

export interface PosSettingsInput {
  /** VAT charged on every sale, percent with up to 2 decimals. Saudi Arabia: 15. */
  vatRatePercent: string;
  /** When false, menu prices are before VAT and VAT is added on the bill. */
  pricesIncludeVat: boolean;
  /** The largest discount, as a share of the bill, a cashier may give without a manager. */
  cashierDiscountLimitPercent: string;
  /** No one, manager included, may discount a bill beyond this share. */
  maxDiscountPercent: string;
  /** A line already sent to the kitchen can be voided only with a manager's approval. */
  voidAfterKotNeedsApproval: boolean;
  /** A complimentary (free) bill needs a manager's approval. */
  complimentaryNeedsApproval: boolean;
  /** Cash amounts are rounded to this step. */
  roundOffStep: RoundOffStep;
  /** The seller as printed on the tax invoice, in English and Arabic. */
  sellerName: string;
  sellerNameAr: string;
  /** The 15-digit VAT registration number printed on receipts. Empty until known. */
  vatNumber: string;
  receiptFooter: string;
}

export interface PosSettingsRecord extends PosSettingsInput {
  updatedAt: string | null;
  updatedByName: string | null;
}

export const DEFAULT_POS_SETTINGS: PosSettingsInput = {
  vatRatePercent: '15.00',
  pricesIncludeVat: false,
  cashierDiscountLimitPercent: '10.00',
  maxDiscountPercent: '100.00',
  voidAfterKotNeedsApproval: true,
  complimentaryNeedsApproval: true,
  roundOffStep: '0.00',
  sellerName: 'Karam Restaurant',
  sellerNameAr: 'مطعم كرم',
  vatNumber: '',
  receiptFooter: 'Thank you for dining with us.',
};

const PERCENT = /^(?:100(?:\.0{1,2})?|\d{1,2}(?:\.\d{1,2})?)$/;

/** A percentage from 0 to 100 with up to 2 decimals. */
export function isPercent(value: string): boolean {
  return PERCENT.test(value.trim());
}

/** Saudi VAT numbers are 15 digits, starting and ending with 3. */
export function isSaudiVatNumber(value: string): boolean {
  return /^3\d{13}3$/.test(value.trim());
}

/** The first problem with a settings record, or null when it can be saved. */
export function posSettingsError(input: PosSettingsInput): string | null {
  if (!isPercent(input.vatRatePercent)) return 'VAT rate must be a percentage from 0 to 100.';
  if (!isPercent(input.cashierDiscountLimitPercent)) {
    return 'The cashier discount limit must be a percentage from 0 to 100.';
  }
  if (!isPercent(input.maxDiscountPercent)) {
    return 'The highest discount must be a percentage from 0 to 100.';
  }
  if (
    toBasisPoints(input.cashierDiscountLimitPercent)! > toBasisPoints(input.maxDiscountPercent)!
  ) {
    return 'The cashier discount limit cannot be above the highest discount.';
  }
  if (!(ROUND_OFF_STEPS as readonly string[]).includes(input.roundOffStep)) {
    return 'Choose a round-off step from the list.';
  }
  if (!input.sellerName.trim()) return 'Enter the seller name printed on receipts.';
  if (input.sellerName.trim().length > 120 || input.sellerNameAr.trim().length > 120) {
    return 'Keep the seller name under 120 characters.';
  }
  if (input.vatNumber.trim() && !isSaudiVatNumber(input.vatNumber)) {
    return 'A Saudi VAT number is 15 digits and starts and ends with 3.';
  }
  if (input.receiptFooter.length > 200) return 'Keep the receipt footer under 200 characters.';
  return null;
}

// ---------------------------------------------------------------------------------------------
// Bill totals

export const DISCOUNT_SCOPES = ['BILL', 'CATEGORY', 'ITEM'] as const;
export type DiscountScope = (typeof DISCOUNT_SCOPES)[number];

export const DISCOUNT_KINDS = ['PERCENT', 'AMOUNT'] as const;
export type DiscountKind = (typeof DISCOUNT_KINDS)[number];

export interface PosLineInput {
  key: string;
  category: string;
  quantity: number;
  /** Menu price for one, SAR. Before or including VAT, as the settings say. */
  unitPrice: string;
  /** Sum of the modifier price changes for one, SAR. May be left out. */
  modifierTotal?: string;
}

export interface PosDiscountInput {
  scope: DiscountScope;
  kind: DiscountKind;
  /** Percent, or SAR for an amount. */
  value: string;
  category?: string;
  lineKey?: string;
}

export interface PosLineTotal {
  key: string;
  /** Before discount and VAT. */
  net: string;
  discount: string;
  taxable: string;
  vat: string;
  total: string;
}

export interface PosTotals {
  lines: PosLineTotal[];
  subtotal: string;
  discount: string;
  taxable: string;
  vat: string;
  total: string;
  /** Added to the total for cash (can be negative). Zero when no step is set. */
  roundOff: string;
  /** What a cash customer pays: total plus round-off. */
  cashPayable: string;
  /** Discount as a share of the subtotal, percent to 2 decimals. */
  discountPercent: string;
}

export type PosTotalsResult = { ok: true; totals: PosTotals } | { ok: false; error: string };

/**
 * Works out a bill. Discounts come before VAT: item discounts first, then category, then the
 * bill discount, each spread over its lines in proportion to their value. VAT is charged on the
 * discounted total, rounded half up to the halala, and shared back over the lines.
 */
export function posTotals(input: {
  lines: readonly PosLineInput[];
  discounts?: readonly PosDiscountInput[];
  vatRatePercent: string;
  pricesIncludeVat: boolean;
  roundOffStep?: string;
}): PosTotalsResult {
  const rate = toBasisPoints(input.vatRatePercent);
  if (rate === null) return fail('VAT rate must be a percentage from 0 to 100.');

  const rows: Array<{ key: string; category: string; net: bigint; discount: bigint }> = [];
  for (const line of input.lines) {
    if (!Number.isInteger(line.quantity) || line.quantity <= 0 || line.quantity > 9999) {
      return fail('Each quantity must be a whole number from 1 to 9999.');
    }
    const unit = toHalalas(line.unitPrice);
    const extra = line.modifierTotal === undefined ? 0n : toSignedHalalas(line.modifierTotal);
    if (unit === null || extra === null || unit + extra < 0n) {
      return fail('Each price must be an amount in SAR.');
    }
    const gross = (unit + extra) * BigInt(line.quantity);
    const net = input.pricesIncludeVat ? divideRound(gross * 10000n, 10000n + rate) : gross;
    rows.push({ key: line.key, category: line.category, net, discount: 0n });
  }

  const order: DiscountScope[] = ['ITEM', 'CATEGORY', 'BILL'];
  const discounts = [...(input.discounts ?? [])].sort(
    (left, right) => order.indexOf(left.scope) - order.indexOf(right.scope),
  );
  for (const discount of discounts) {
    const targets = rows.filter((row) => {
      if (discount.scope === 'ITEM') return row.key === discount.lineKey;
      if (discount.scope === 'CATEGORY') return row.category === discount.category;
      return true;
    });
    if (targets.length === 0) return fail('A discount points at nothing on this bill.');
    const base = targets.reduce((sum, row) => sum + (row.net - row.discount), 0n);
    let amount: bigint;
    if (discount.kind === 'PERCENT') {
      const points = toBasisPoints(discount.value);
      if (points === null) return fail('A discount percentage must be from 0 to 100.');
      amount = divideRound(base * points, 10000n);
    } else {
      const fixed = toHalalas(discount.value);
      if (fixed === null) return fail('A discount amount must be in SAR.');
      if (fixed > base) return fail('A discount cannot be more than what it applies to.');
      amount = fixed;
    }
    spread(targets, amount, base);
  }

  const subtotal = rows.reduce((sum, row) => sum + row.net, 0n);
  const discount = rows.reduce((sum, row) => sum + row.discount, 0n);
  // VAT is worked on the bill's taxable total, as the tax invoice states it, then shared over
  // the lines so they add up to it exactly.
  const vat = divideRound((subtotal - discount) * rate, 10000n);
  const vatRows = rows.map((row) => ({ net: row.net - row.discount, discount: 0n }));
  spread(vatRows, vat, subtotal - discount);

  const lines: PosLineTotal[] = rows.map((row, index) => {
    const taxable = row.net - row.discount;
    const lineVat = vatRows[index]!.discount;
    return {
      key: row.key,
      net: money(row.net),
      discount: money(row.discount),
      taxable: money(taxable),
      vat: money(lineVat),
      total: money(taxable + lineVat),
    };
  });
  const total = subtotal - discount + vat;
  const step = toHalalas(input.roundOffStep ?? '0.00') ?? 0n;
  const cash = step > 0n ? divideRound(total, step) * step : total;

  return {
    ok: true,
    totals: {
      lines,
      subtotal: money(subtotal),
      discount: money(discount),
      taxable: money(subtotal - discount),
      vat: money(vat),
      total: money(total),
      roundOff: money(cash - total),
      cashPayable: money(cash),
      discountPercent: subtotal === 0n ? '0.00' : money(divideRound(discount * 10000n, subtotal)),
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Approvals

/** Who may approve a discount over the cashier limit, a void after the ticket, or a free bill. */
export function canApprovePos(role: Role): boolean {
  return can(role, 'pos', 'A');
}

export type DiscountDecision = 'ALLOWED' | 'NEEDS_APPROVAL' | 'TOO_HIGH';

/**
 * Whether a bill's discount can stand. Over the highest discount it is refused for everyone;
 * over the cashier limit it needs a manager, unless the person giving it can approve.
 */
export function discountDecision(input: {
  settings: Pick<PosSettingsInput, 'cashierDiscountLimitPercent' | 'maxDiscountPercent'>;
  discountPercent: string;
  role: Role;
}): DiscountDecision {
  const given = toBasisPoints(input.discountPercent) ?? 10001n;
  if (given > (toBasisPoints(input.settings.maxDiscountPercent) ?? 0n)) return 'TOO_HIGH';
  if (given <= (toBasisPoints(input.settings.cashierDiscountLimitPercent) ?? 0n)) return 'ALLOWED';
  return canApprovePos(input.role) ? 'ALLOWED' : 'NEEDS_APPROVAL';
}

/** Whether voiding a line needs a manager: only once it has gone to the kitchen, if set. */
export function voidNeedsApproval(input: {
  settings: Pick<PosSettingsInput, 'voidAfterKotNeedsApproval'>;
  sentToKitchen: boolean;
  role: Role;
}): boolean {
  if (!input.sentToKitchen || !input.settings.voidAfterKotNeedsApproval) return false;
  return !canApprovePos(input.role);
}

// ---------------------------------------------------------------------------------------------
// Set-up records

export interface OutletRecord {
  id: string;
  code: string;
  name: string;
  nameAr: string | null;
  branchId: string;
  kitchenLocationId: string;
  kitchenLocationName: string;
  receiptPrinter: string | null;
  active: boolean;
}

export interface DiningTableRecord {
  id: string;
  outletId: string;
  area: string;
  name: string;
  seats: number;
  active: boolean;
}

export interface MealSessionRecord {
  id: string;
  outletId: string;
  name: string;
  /** HH:MM, Asia/Riyadh. */
  startsAt: string;
  endsAt: string;
  active: boolean;
}

export interface KitchenStationRecord {
  id: string;
  outletId: string;
  name: string;
  printer: string | null;
  active: boolean;
}

export interface PosMenuItemRecord {
  id: string;
  outletId: string;
  recipeId: string;
  recipeName: string;
  code: string;
  name: string;
  nameAr: string | null;
  category: string;
  price: string;
  stationId: string | null;
  stationName: string | null;
  active: boolean;
}

export interface PosWaiterRecord {
  id: string;
  outletId: string;
  name: string;
  active: boolean;
}

export interface PosReasonRecord {
  id: string;
  kind: PosReasonKind;
  label: string;
  labelAr: string | null;
  active: boolean;
}

/** HH:MM on a 24-hour clock. */
export function isClockTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** A meal session may run past midnight (22:00 to 02:00), but not start and end together. */
export function mealSessionError(startsAt: string, endsAt: string): string | null {
  if (!isClockTime(startsAt) || !isClockTime(endsAt)) return 'Use HH:MM times, such as 12:00.';
  if (startsAt === endsAt) return 'A session must end at a different time from when it starts.';
  return null;
}

/** The active session at a clock time, or null. Sessions past midnight wrap around. */
export function sessionAt<T extends Pick<MealSessionRecord, 'startsAt' | 'endsAt' | 'active'>>(
  sessions: readonly T[],
  clock: string,
): T | null {
  return (
    sessions.find((session) => {
      if (!session.active) return false;
      if (session.startsAt < session.endsAt) {
        return clock >= session.startsAt && clock < session.endsAt;
      }
      return clock >= session.startsAt || clock < session.endsAt;
    }) ?? null
  );
}

/** A menu code the cashier can type: letters, digits and dashes, up to 20. */
export function menuCodeError(code: string): string | null {
  return /^[A-Za-z0-9-]{1,20}$/.test(code.trim())
    ? null
    : 'A menu code is 1 to 20 letters, digits, or dashes.';
}

// ---------------------------------------------------------------------------------------------
// Halala arithmetic

function fail(error: string): PosTotalsResult {
  return { ok: false, error };
}

function toHalalas(value: string): bigint | null {
  const match = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  return BigInt(match[1]!) * 100n + BigInt((match[2] ?? '').padEnd(2, '0'));
}

function toSignedHalalas(value: string): bigint | null {
  const trimmed = value.trim();
  if (trimmed.startsWith('-')) {
    const positive = toHalalas(trimmed.slice(1));
    return positive === null ? null : -positive;
  }
  return toHalalas(trimmed);
}

/** Percent with up to 2 decimals as basis points (15.5 → 1550). Null outside 0 to 100. */
function toBasisPoints(value: string): bigint | null {
  if (!isPercent(value)) return null;
  const [whole, fraction = ''] = value.trim().split('.');
  return BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, '0'));
}

/** Rounds half up, for non-negative numerators. */
function divideRound(numerator: bigint, denominator: bigint): bigint {
  if (numerator < 0n) return -divideRound(-numerator, denominator);
  return (numerator * 2n + denominator) / (denominator * 2n);
}

/**
 * Shares an amount over rows in proportion to what is left on each. Each row takes its whole
 * halalas; the halalas left over go one each to the rows with the largest fractions.
 */
function spread(
  rows: Array<{ net: bigint; discount: bigint }>,
  amount: bigint,
  base: bigint,
): void {
  if (amount === 0n || base === 0n) return;
  let given = 0n;
  const parts = rows.map((row, index) => {
    const exact = (row.net - row.discount) * amount;
    const share = exact / base;
    given += share;
    return { index, share, fraction: exact % base };
  });
  let left = amount - given;
  const byFraction = [...parts].sort((a, b) =>
    b.fraction > a.fraction ? 1 : b.fraction < a.fraction ? -1 : a.index - b.index,
  );
  for (const part of byFraction) {
    if (left === 0n) break;
    part.share += 1n;
    left -= 1n;
  }
  parts.forEach((part) => {
    rows[part.index]!.discount += part.share;
  });
}

function money(halalas: bigint): string {
  const negative = halalas < 0n;
  const value = negative ? -halalas : halalas;
  const text = `${value / 100n}.${(value % 100n).toString().padStart(2, '0')}`;
  return negative ? `-${text}` : text;
}
