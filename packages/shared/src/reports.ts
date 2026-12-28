import type { BaseUnit, OrderMethod, PurchaseStatus, StockIssueReason, TransferStatus } from './enums';

export interface InventoryDashboardSummary {
  totalPurchaseValue: string;
  totalGoodsReceivedValue: string;
  pendingPurchaseOrders: number;
  currentStockValue: string;
  totalIssueValue: string;
  wastageValue: string;
  totalTransfers: number;
  pendingTransfers: number;
  belowReorderCount: number;
}

export interface PurchaseReportRow {
  number: string;
  orderedOn: string;
  supplierName: string;
  status: PurchaseStatus;
  orderMethod: OrderMethod;
  itemCode: string;
  itemName: string;
  category: string;
  purchaseUnit: string;
  orderedQty: string;
  receivedQty: string;
  unitPrice: string;
  lineTotal: string;
}

export interface ReceivingReportRow {
  number: string;
  receivedOn: string;
  purchaseNumber: string | null;
  supplierName: string;
  billNumber: string | null;
  locationName: string;
  itemCode: string;
  itemName: string;
  quantity: string;
  quantityBase: string;
  unitCost: string;
  lineValue: string;
}

export interface StockValuationRow {
  itemCode: string;
  itemName: string;
  category: string;
  locationName: string;
  baseUnit: BaseUnit;
  onHandQty: string;
  reorderLevel: string;
  stockValue: string;
  belowReorder: boolean;
}

export interface IssueReportRow {
  number: string;
  issuedOn: string;
  locationName: string;
  reason: StockIssueReason;
  itemCode: string;
  itemName: string;
  baseUnit: BaseUnit;
  quantityBase: string;
  totalCost: string;
}

export interface TransferReportRow {
  number: string;
  sentOn: string;
  receivedOn: string | null;
  fromLocation: string;
  toLocation: string;
  status: TransferStatus;
  itemCode: string;
  itemName: string;
  baseUnit: BaseUnit;
  quantityBase: string;
}

export interface CountVarianceRow {
  number: string;
  countedOn: string;
  locationName: string;
  status: string;
  itemCode: string;
  itemName: string;
  baseUnit: BaseUnit;
  systemQty: string;
  countedQty: string;
  varianceQty: string;
}
