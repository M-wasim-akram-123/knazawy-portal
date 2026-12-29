import type { BaseUnit, OrderMethod, PurchaseStatus } from './enums';
import type { PurchaseTotals } from './purchase-approval';

export interface ApprovalLevelRecord {
  id: string;
  levelNumber: number;
  title: string;
  approverName: string;
  /** The account that approves this level. Null means any role with approval rights. */
  approverId: string | null;
  documentType: string;
  active: boolean;
}

export interface PurchaseApprovalRecord {
  id: string;
  levelNumber: number;
  title: string;
  approverName: string;
  approvedById: string;
  approvedByName: string;
  approvedAt: string;
}

export interface PurchaseLineRecord {
  id: string;
  itemId: string;
  itemName: string;
  purchaseUnit: string;
  baseUnit: BaseUnit;
  quantity: string;
  unitPrice: string;
  receivedQuantity: string;
}

export interface PurchaseRecord {
  id: string;
  number: string;
  /** The purchase request number. Null on purchases made before requests existed. */
  requestNumber: string | null;
  supplierId: string;
  supplierName: string;
  supplierEmail: string | null;
  supplierPhone: string | null;
  supplierTaxNumber: string | null;
  department: string | null;
  requestedById: string | null;
  requestedByName: string | null;
  orderedByName: string | null;
  orderedAt: string | null;
  vatPercent: string;
  totals: PurchaseTotals;
  status: PurchaseStatus;
  orderMethod: OrderMethod;
  orderedOn: string;
  lines: PurchaseLineRecord[];
  approvals: PurchaseApprovalRecord[];
}

export interface GoodsReceiptLineRecord {
  itemName: string;
  purchaseUnit: string;
  baseUnit: BaseUnit;
  /** Accepted into stock. */
  quantity: string;
  rejectedQuantity: string;
  rejectReason: string | null;
  batchNumber: string | null;
  expiresOn: string | null;
  quantityBase: string;
  unitCost: string;
}

export interface GoodsReceiptRecord {
  id: string;
  number: string;
  purchaseId: string | null;
  purchaseNumber: string | null;
  supplierName: string;
  billNumber: string | null;
  billTotal: string | null;
  billTax: string;
  billDiscount: string;
  hasBillFile: boolean;
  locationId: string;
  locationName: string;
  receivedOn: string;
  /** When it was entered. Null on receipts made before this was kept. */
  receivedAt: string | null;
  receivedByName: string | null;
  checkedByName: string | null;
  lines: GoodsReceiptLineRecord[];
}

export interface StockOnHandRecord {
  itemId: string;
  itemName: string;
  locationId: string;
  locationName: string;
  baseUnit: BaseUnit;
  quantityBase: string;
}

/** An active item at or below its reorder level in this branch, including items with none left. */
export interface LowStockRecord {
  itemId: string;
  itemName: string;
  baseUnit: BaseUnit;
  onHand: string;
  reorderLevel: string;
}

/**
 * True when an item should be bought again: it has a reorder level, and stock is at or below it.
 * Both values are base-unit decimals, such as "12.5" or "12.5000".
 */
export function needsReorder(onHand: string, reorderLevel: string): boolean {
  const level = scaledQuantity(reorderLevel);
  const stock = scaledQuantity(onHand);
  if (level === null || stock === null || level === 0n) return false;
  return stock <= level;
}

/**
 * True when stock has just fallen through the reorder level: it was above before and is at or
 * below now. This is when the head chef and administrator are told to restock. An item that is
 * already low is not announced again until it has been restocked above the level.
 */
export function crossedReorderLevel(before: string, after: string, reorderLevel: string): boolean {
  return !needsReorder(before, reorderLevel) && needsReorder(after, reorderLevel);
}

function scaledQuantity(value: string): bigint | null {
  const trimmed = value.trim();
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return null;
  const [whole, fraction = ''] = trimmed.split('.');
  return BigInt(whole + fraction.slice(0, 4).padEnd(4, '0'));
}
