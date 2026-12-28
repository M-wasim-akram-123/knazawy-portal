import type { BaseUnit, CountStatus, StockIssueReason, TransferStatus } from './enums';
import type { StatusTone } from './status';

export const STOCK_ISSUE_REASON_LABELS: Record<StockIssueReason, string> = {
  KITCHEN_USE: 'Kitchen use',
  WASTAGE: 'Wastage',
  SPOILAGE: 'Spoilage',
  DAMAGE: 'Damage',
};

export interface StockIssueLineRecord {
  itemName: string;
  baseUnit: BaseUnit;
  quantityBase: string;
  cost: string;
}

export interface StockIssueRecord {
  id: string;
  number: string;
  locationId: string;
  locationName: string;
  issuedOn: string;
  reason: StockIssueReason;
  note: string | null;
  department: string | null;
  issuedByName: string | null;
  receivedByName: string | null;
  requisitionNumber: string | null;
  lines: StockIssueLineRecord[];
}

export const TRANSFER_STATUS_LABELS: Record<TransferStatus, string> = {
  REQUESTED: 'Waiting for approval',
  APPROVED: 'Approved',
  SENT: 'On the way',
  RECEIVED: 'Received',
  REJECTED: 'Rejected',
};

export function transferStatusTone(status: TransferStatus): StatusTone {
  if (status === 'REJECTED') return 'problem';
  return status === 'RECEIVED' ? 'done' : 'progress';
}

export interface StockTransferLineRecord {
  id: string;
  itemName: string;
  baseUnit: BaseUnit;
  quantityBase: string;
  /** What arrived. Empty until received. */
  receivedBase: string | null;
  cost: string;
  /** The cost of what did not arrive. */
  differenceCost: string | null;
}

export interface StockTransferRecord {
  id: string;
  number: string;
  fromLocationId: string;
  fromLocationName: string;
  fromBranchId: string;
  toLocationId: string;
  toLocationName: string;
  toBranchId: string;
  status: TransferStatus;
  sentOn: string;
  receivedOn: string | null;
  requestedById: string | null;
  requestedByName: string | null;
  decidedByName: string | null;
  decisionNote: string | null;
  dispatchedByName: string | null;
  dispatchedAt: string | null;
  receivedByName: string | null;
  differenceNote: string | null;
  lines: StockTransferLineRecord[];
}

export const COUNT_STATUS_LABELS: Record<CountStatus, string> = {
  COUNTING: 'Counting',
  WAITING: 'Waiting for approval',
  POSTED: 'Posted',
};

export function countStatusTone(status: CountStatus): StatusTone {
  if (status === 'POSTED') return 'done';
  if (status === 'WAITING') return 'progress';
  return 'draft';
}

export interface StockCountLineRecord {
  itemId: string;
  itemName: string;
  baseUnit: BaseUnit;
  bookQuantity: string;
  countedQuantity: string | null;
  varianceCost: string | null;
}

export interface StockCountRecord {
  id: string;
  number: string;
  locationId: string;
  locationName: string;
  countedOn: string;
  status: CountStatus;
  note: string | null;
  countedById: string | null;
  countedByName: string | null;
  verifiedByName: string | null;
  approvedByName: string | null;
  lines: StockCountLineRecord[];
}
