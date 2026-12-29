import type { BaseUnit, Role } from './enums';
import { can } from './rbac';
import type { StatusTone } from './status';

/** Departments every branch has. A branch's own names are added to these as they are used. */
export const DEFAULT_DEPARTMENTS = [
  'Kitchen',
  'Bakery',
  'Restaurant',
  'Housekeeping',
  'Stewarding',
  'Administration',
] as const;

/**
 * The spelling already in use for a department, or the tidied name when it is new. Without
 * this, "kitchen" and "Kitchen" would report as two departments.
 */
export function departmentName(value: string, known: readonly string[]): string {
  const tidy = value.trim().replace(/\s+/g, ' ');
  return known.find((name) => name.toLowerCase() === tidy.toLowerCase()) ?? tidy;
}

/** One entered unit in the item's base unit. Null when the unit measures something else. */
export function unitFactor(
  code: string,
  item: { baseUnit: BaseUnit; purchaseUnit: string; conversionToBase: string },
  units: ReadonlyArray<{ code: string; baseUnit: BaseUnit; conversionFactor: string }>,
): string | null {
  const wanted = code.trim().toLowerCase();
  // The item's own pack size comes first: a carton of water is not a carton of rice.
  if (wanted === item.purchaseUnit.trim().toLowerCase()) return item.conversionToBase;
  if (wanted === item.baseUnit.toLowerCase()) return '1';
  const unit = units.find((entry) => entry.code.trim().toLowerCase() === wanted);
  return unit && unit.baseUnit === item.baseUnit ? unit.conversionFactor : null;
}

// ---------------------------------------------------------------------------------------------
// Requisitions

export const REQUISITION_STATUSES = [
  'SUBMITTED',
  'APPROVED',
  'PART_ISSUED',
  'ISSUED',
  'REJECTED',
  'CANCELLED',
] as const;

export type RequisitionStatus = (typeof REQUISITION_STATUSES)[number];

export const REQUISITION_STATUS_LABELS: Record<RequisitionStatus, string> = {
  SUBMITTED: 'Waiting for approval',
  APPROVED: 'Approved',
  PART_ISSUED: 'Part issued',
  ISSUED: 'Issued',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
};

export function requisitionTone(status: RequisitionStatus): StatusTone {
  if (status === 'ISSUED') return 'done';
  if (status === 'REJECTED' || status === 'CANCELLED') return 'problem';
  return 'progress';
}

/** Anyone who can see stock, or cooks from recipes, can ask the store for goods. */
export function canRequestStock(role: Role): boolean {
  return can(role, 'stock', 'R') || can(role, 'recipes', 'R');
}

/** Karam managers approve stock work. Nobody approves their own. */
export function stockApprovalError(
  actor: { id: string; role: Role },
  madeById: string | null,
): string | null {
  if (!can(actor.role, 'stock', 'A')) return 'You cannot approve stock changes.';
  if (madeById === actor.id) return 'Someone else must approve what you entered.';
  return null;
}

export interface RequisitionLineRecord {
  id: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  baseUnit: BaseUnit;
  quantity: string;
  unitCode: string;
  requestedBase: string;
  approvedBase: string | null;
  issuedBase: string;
}

export interface RequisitionRecord {
  id: string;
  number: string;
  department: string;
  requestedOn: string;
  status: RequisitionStatus;
  note: string | null;
  requestedById: string;
  requestedByName: string;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  lines: RequisitionLineRecord[];
  issues: Array<{ number: string; issuedOn: string }>;
}

// ---------------------------------------------------------------------------------------------
// Adjustments

export const ADJUSTMENT_TYPES = [
  'WASTAGE',
  'EXPIRED',
  'DAMAGED',
  'CORRECTION_OUT',
  'CORRECTION_IN',
] as const;

export type AdjustmentType = (typeof ADJUSTMENT_TYPES)[number];

export const ADJUSTMENT_TYPE_LABELS: Record<AdjustmentType, string> = {
  WASTAGE: 'Wastage',
  EXPIRED: 'Expired',
  DAMAGED: 'Damage',
  CORRECTION_OUT: 'Correction, less stock',
  CORRECTION_IN: 'Correction, more stock',
};

export const ADJUSTMENT_STATUSES = ['WAITING', 'POSTED', 'REJECTED'] as const;

export type AdjustmentStatus = (typeof ADJUSTMENT_STATUSES)[number];

export const ADJUSTMENT_STATUS_LABELS: Record<AdjustmentStatus, string> = {
  WAITING: 'Waiting for approval',
  POSTED: 'Posted',
  REJECTED: 'Rejected',
};

export function adjustmentTone(status: AdjustmentStatus): StatusTone {
  if (status === 'POSTED') return 'done';
  return status === 'REJECTED' ? 'problem' : 'progress';
}

export interface AdjustmentRecord {
  id: string;
  number: string;
  locationId: string;
  locationName: string;
  adjustedOn: string;
  type: AdjustmentType;
  status: AdjustmentStatus;
  reason: string;
  reference: string | null;
  reportedById: string;
  reportedByName: string;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  lines: Array<{
    itemCode: string;
    itemName: string;
    baseUnit: BaseUnit;
    quantityBase: string;
    /** Empty until posted. */
    cost: string | null;
  }>;
}
