import type { Role } from './enums';
import { can } from './rbac';

/**
 * A purchase starts as a request. Each active level approves it in order, and only then can it
 * go to the supplier as an order.
 */

export interface ApprovalStep {
  levelNumber: number;
  title: string;
  /** The account that approves this level. Null means any role with approval rights. */
  approverId: string | null;
}

export interface ApprovalDone {
  levelNumber: number;
  approvedById: string;
}

/** The lowest level still waiting, or null when every level has approved. */
export function nextApprovalStep<T extends ApprovalStep>(
  levels: readonly T[],
  done: readonly Pick<ApprovalDone, 'levelNumber'>[],
): T | null {
  const approved = new Set(done.map((entry) => entry.levelNumber));
  return (
    [...levels]
      .sort((left, right) => left.levelNumber - right.levelNumber)
      .find((level) => !approved.has(level.levelNumber)) ?? null
  );
}

/**
 * Why this person cannot approve the next level, or null when they can. Nobody approves their
 * own request, and nobody approves two levels of the same one.
 */
export function approvalError(input: {
  step: ApprovalStep;
  done: readonly ApprovalDone[];
  requestedById: string | null;
  actor: { id: string; role: Role };
}): string | null {
  const { step, done, actor } = input;
  if (step.approverId !== null && step.approverId !== actor.id) {
    return `Level ${step.levelNumber} (${step.title}) is approved by someone else.`;
  }
  if (step.approverId === null && !can(actor.role, 'purchases', 'A')) {
    return 'You cannot approve purchases.';
  }
  if (input.requestedById === actor.id) return 'You cannot approve your own request.';
  if (done.some((entry) => entry.approvedById === actor.id)) {
    return 'You already approved another level of this request.';
  }
  return null;
}

/** Only an administrator decides who approves, so an approver cannot widen their own rights. */
export function canSetApprovalLevels(role: Role): boolean {
  return can(role, 'users', 'U');
}

/** An account can be named as an approver when its role can at least open purchases. */
export function canBeApprover(role: Role): boolean {
  return can(role, 'purchases', 'R');
}

export interface PurchaseTotals {
  subtotal: string;
  discount: string;
  vat: string;
  total: string;
}

/**
 * What an order comes to, SAR. The discount comes off before VAT. Returns null when an amount
 * is not valid or the discount is more than the lines.
 */
export function purchaseTotals(input: {
  lines: ReadonlyArray<{ quantity: string; unitPrice: string }>;
  discount: string;
  vatPercent: string;
}): PurchaseTotals | null {
  let subtotal = 0n;
  for (const line of input.lines) {
    const quantity = scaled(line.quantity, 3);
    const price = scaled(line.unitPrice, 2);
    if (quantity === null || price === null) return null;
    subtotal += roundHalfUp(quantity * price, 1000n);
  }
  const discount = scaled(input.discount, 2);
  const rate = scaled(input.vatPercent, 2);
  if (discount === null || rate === null || rate > 10000n || discount > subtotal) return null;
  const vat = roundHalfUp((subtotal - discount) * rate, 10000n);
  return {
    subtotal: money(subtotal),
    discount: money(discount),
    vat: money(vat),
    total: money(subtotal - discount + vat),
  };
}

function scaled(value: string, places: number): bigint | null {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!match) return null;
  const fraction = match[2] ?? '';
  if (/[1-9]/.test(fraction.slice(places))) return null;
  return BigInt(match[1]! + fraction.slice(0, places).padEnd(places, '0'));
}

function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  return (numerator * 2n + denominator) / (denominator * 2n);
}

function money(halalas: bigint): string {
  return `${halalas / 100n}.${(halalas % 100n).toString().padStart(2, '0')}`;
}
