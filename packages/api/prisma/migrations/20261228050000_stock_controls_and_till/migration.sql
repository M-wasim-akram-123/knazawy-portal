-- CreateEnum
CREATE TYPE "RevenueType" AS ENUM ('FOOD', 'BEVERAGE', 'DESSERT', 'BAKERY', 'SHISHA', 'OTHER');

-- CreateEnum
CREATE TYPE "SupplierInvoiceStatus" AS ENUM ('ENTERED', 'APPROVED', 'POSTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RequisitionStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'PART_ISSUED', 'ISSUED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AdjustmentType" AS ENUM ('WASTAGE', 'EXPIRED', 'DAMAGED', 'CORRECTION_OUT', 'CORRECTION_IN');

-- CreateEnum
CREATE TYPE "AdjustmentStatus" AS ENUM ('WAITING', 'POSTED', 'REJECTED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "PosTender" ADD VALUE 'ONLINE';
ALTER TYPE "PosTender" ADD VALUE 'OTHER';

-- AlterEnum
ALTER TYPE "StockMovementType" ADD VALUE 'ADJUSTMENT';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TransferStatus" ADD VALUE 'REQUESTED';
ALTER TYPE "TransferStatus" ADD VALUE 'APPROVED';
ALTER TYPE "TransferStatus" ADD VALUE 'REJECTED';

-- AlterTable
ALTER TABLE "items" ADD COLUMN     "maximum_level" DECIMAL(14,3);

-- AlterTable
ALTER TABLE "pos_check_lines" ADD COLUMN     "revenue_type" "RevenueType" NOT NULL DEFAULT 'FOOD';

-- AlterTable
ALTER TABLE "pos_menu_items" ADD COLUMN     "revenue_type" "RevenueType" NOT NULL DEFAULT 'FOOD';

-- AlterTable
ALTER TABLE "stock_counts" ADD COLUMN     "approved_at" TIMESTAMP(3),
ADD COLUMN     "approved_by_id" TEXT,
ADD COLUMN     "counted_by_id" TEXT,
ADD COLUMN     "submitted_at" TIMESTAMP(3),
ADD COLUMN     "verified_at" TIMESTAMP(3),
ADD COLUMN     "verified_by_id" TEXT;

-- AlterTable
ALTER TABLE "stock_issue_lines" ADD COLUMN     "requisition_line_id" TEXT;

-- AlterTable
ALTER TABLE "stock_issues" ADD COLUMN     "department" TEXT,
ADD COLUMN     "issued_by_id" TEXT,
ADD COLUMN     "received_by_name" TEXT,
ADD COLUMN     "requisition_id" TEXT;

-- AlterTable
ALTER TABLE "stock_layers" ADD COLUMN     "adjustment_line_id" TEXT;

-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN     "adjustment_line_id" TEXT;

-- AlterTable
ALTER TABLE "stock_transfer_lines" ADD COLUMN     "difference_cost" DECIMAL(14,2),
ADD COLUMN     "received_base" DECIMAL(14,4);

-- AlterTable
ALTER TABLE "stock_transfers" ADD COLUMN     "decided_at" TIMESTAMP(3),
ADD COLUMN     "decided_by_id" TEXT,
ADD COLUMN     "decision_note" TEXT,
ADD COLUMN     "difference_note" TEXT,
ADD COLUMN     "dispatched_at" TIMESTAMP(3),
ADD COLUMN     "dispatched_by_id" TEXT,
ADD COLUMN     "received_at" TIMESTAMP(3),
ADD COLUMN     "received_by_id" TEXT,
ADD COLUMN     "requested_by_id" TEXT;

-- CreateTable
CREATE TABLE "pos_shifts" (
    "id" TEXT NOT NULL,
    "outlet_id" TEXT NOT NULL,
    "cashier_id" TEXT NOT NULL,
    "opened_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "opening_float" DECIMAL(12,2) NOT NULL,
    "closed_at" TIMESTAMP(3),
    "expected_cash" DECIMAL(12,2),
    "counted_cash" DECIMAL(12,2),
    "expected_card" DECIMAL(12,2),
    "counted_card" DECIMAL(12,2),
    "note" TEXT,

    CONSTRAINT "pos_shifts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pos_refunds" (
    "id" TEXT NOT NULL,
    "organisation_id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "check_id" TEXT NOT NULL,
    "tender" "PosTender" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "vat" DECIMAL(12,2) NOT NULL,
    "reason_id" TEXT NOT NULL,
    "refunded_by_id" TEXT NOT NULL,
    "approved_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pos_refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_budgets" (
    "id" TEXT NOT NULL,
    "outlet_id" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "sales_budgets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_budgets" (
    "id" TEXT NOT NULL,
    "organisation_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "month" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "purchase_budgets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_invoices" (
    "id" TEXT NOT NULL,
    "organisation_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "supplier_id" TEXT NOT NULL,
    "purchase_id" TEXT NOT NULL,
    "receipt_id" TEXT NOT NULL,
    "invoice_number" TEXT NOT NULL,
    "invoice_date" DATE NOT NULL,
    "status" "SupplierInvoiceStatus" NOT NULL DEFAULT 'ENTERED',
    "discount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "vat" DECIMAL(14,2) NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "entered_by_id" TEXT NOT NULL,
    "approved_by_id" TEXT,
    "approved_at" TIMESTAMP(3),
    "decision_note" TEXT,
    "posted_by_id" TEXT,
    "posted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_invoice_lines" (
    "id" TEXT NOT NULL,
    "invoice_id" TEXT NOT NULL,
    "receipt_line_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unit_price" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "supplier_invoice_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "requisitions" (
    "id" TEXT NOT NULL,
    "organisation_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "requested_on" DATE NOT NULL,
    "status" "RequisitionStatus" NOT NULL DEFAULT 'SUBMITTED',
    "note" TEXT,
    "requested_by_id" TEXT NOT NULL,
    "decided_by_id" TEXT,
    "decided_at" TIMESTAMP(3),
    "decision_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "requisitions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "requisition_lines" (
    "id" TEXT NOT NULL,
    "requisition_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unit_code" TEXT NOT NULL,
    "requested_base" DECIMAL(14,4) NOT NULL,
    "approved_base" DECIMAL(14,4),
    "issued_base" DECIMAL(14,4) NOT NULL DEFAULT 0,

    CONSTRAINT "requisition_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_adjustments" (
    "id" TEXT NOT NULL,
    "organisation_id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "location_id" TEXT NOT NULL,
    "adjusted_on" DATE NOT NULL,
    "type" "AdjustmentType" NOT NULL,
    "status" "AdjustmentStatus" NOT NULL DEFAULT 'WAITING',
    "reason" TEXT NOT NULL,
    "reference" TEXT,
    "reported_by_id" TEXT NOT NULL,
    "decided_by_id" TEXT,
    "decided_at" TIMESTAMP(3),
    "decision_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_adjustment_lines" (
    "id" TEXT NOT NULL,
    "adjustment_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "quantity_base" DECIMAL(14,4) NOT NULL,
    "cost" DECIMAL(14,2),

    CONSTRAINT "stock_adjustment_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pos_shifts_outlet_id_opened_at_idx" ON "pos_shifts"("outlet_id", "opened_at");

-- CreateIndex
CREATE INDEX "pos_shifts_cashier_id_closed_at_idx" ON "pos_shifts"("cashier_id", "closed_at");

-- CreateIndex
CREATE INDEX "pos_refunds_check_id_idx" ON "pos_refunds"("check_id");

-- CreateIndex
CREATE INDEX "pos_refunds_created_at_idx" ON "pos_refunds"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "pos_refunds_organisation_id_number_key" ON "pos_refunds"("organisation_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "sales_budgets_outlet_id_month_key" ON "sales_budgets"("outlet_id", "month");

-- CreateIndex
CREATE INDEX "purchase_budgets_organisation_id_idx" ON "purchase_budgets"("organisation_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_budgets_branch_id_department_month_key" ON "purchase_budgets"("branch_id", "department", "month");

-- CreateIndex
CREATE INDEX "supplier_invoices_organisation_id_status_idx" ON "supplier_invoices"("organisation_id", "status");

-- CreateIndex
CREATE INDEX "supplier_invoices_receipt_id_idx" ON "supplier_invoices"("receipt_id");

-- CreateIndex
CREATE INDEX "supplier_invoices_supplier_id_invoice_number_idx" ON "supplier_invoices"("supplier_id", "invoice_number");

-- CreateIndex
CREATE INDEX "supplier_invoice_lines_item_id_idx" ON "supplier_invoice_lines"("item_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_invoice_lines_invoice_id_receipt_line_id_key" ON "supplier_invoice_lines"("invoice_id", "receipt_line_id");

-- CreateIndex
CREATE INDEX "requisitions_branch_id_status_idx" ON "requisitions"("branch_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "requisitions_organisation_id_number_key" ON "requisitions"("organisation_id", "number");

-- CreateIndex
CREATE INDEX "requisition_lines_item_id_idx" ON "requisition_lines"("item_id");

-- CreateIndex
CREATE UNIQUE INDEX "requisition_lines_requisition_id_item_id_key" ON "requisition_lines"("requisition_id", "item_id");

-- CreateIndex
CREATE INDEX "stock_adjustments_location_id_adjusted_on_idx" ON "stock_adjustments"("location_id", "adjusted_on");

-- CreateIndex
CREATE UNIQUE INDEX "stock_adjustments_organisation_id_number_key" ON "stock_adjustments"("organisation_id", "number");

-- CreateIndex
CREATE INDEX "stock_adjustment_lines_item_id_idx" ON "stock_adjustment_lines"("item_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_adjustment_lines_adjustment_id_item_id_key" ON "stock_adjustment_lines"("adjustment_id", "item_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_layers_adjustment_line_id_key" ON "stock_layers"("adjustment_line_id");

-- CreateIndex
CREATE INDEX "stock_movements_adjustment_line_id_idx" ON "stock_movements"("adjustment_line_id");

-- CreateIndex
CREATE INDEX "stock_movements_organisation_id_created_at_idx" ON "stock_movements"("organisation_id", "created_at");

-- AddForeignKey
ALTER TABLE "stock_layers" ADD CONSTRAINT "stock_layers_adjustment_line_id_fkey" FOREIGN KEY ("adjustment_line_id") REFERENCES "stock_adjustment_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_adjustment_line_id_fkey" FOREIGN KEY ("adjustment_line_id") REFERENCES "stock_adjustment_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_issues" ADD CONSTRAINT "stock_issues_requisition_id_fkey" FOREIGN KEY ("requisition_id") REFERENCES "requisitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_issues" ADD CONSTRAINT "stock_issues_issued_by_id_fkey" FOREIGN KEY ("issued_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_issue_lines" ADD CONSTRAINT "stock_issue_lines_requisition_line_id_fkey" FOREIGN KEY ("requisition_line_id") REFERENCES "requisition_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_decided_by_id_fkey" FOREIGN KEY ("decided_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_dispatched_by_id_fkey" FOREIGN KEY ("dispatched_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_received_by_id_fkey" FOREIGN KEY ("received_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_counted_by_id_fkey" FOREIGN KEY ("counted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_verified_by_id_fkey" FOREIGN KEY ("verified_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_shifts" ADD CONSTRAINT "pos_shifts_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_shifts" ADD CONSTRAINT "pos_shifts_cashier_id_fkey" FOREIGN KEY ("cashier_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_refunds" ADD CONSTRAINT "pos_refunds_check_id_fkey" FOREIGN KEY ("check_id") REFERENCES "pos_checks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_refunds" ADD CONSTRAINT "pos_refunds_reason_id_fkey" FOREIGN KEY ("reason_id") REFERENCES "pos_reasons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_refunds" ADD CONSTRAINT "pos_refunds_refunded_by_id_fkey" FOREIGN KEY ("refunded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_refunds" ADD CONSTRAINT "pos_refunds_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_budgets" ADD CONSTRAINT "sales_budgets_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_budgets" ADD CONSTRAINT "purchase_budgets_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_budgets" ADD CONSTRAINT "purchase_budgets_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_receipt_id_fkey" FOREIGN KEY ("receipt_id") REFERENCES "goods_receipts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_entered_by_id_fkey" FOREIGN KEY ("entered_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_posted_by_id_fkey" FOREIGN KEY ("posted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoice_lines" ADD CONSTRAINT "supplier_invoice_lines_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "supplier_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoice_lines" ADD CONSTRAINT "supplier_invoice_lines_receipt_line_id_fkey" FOREIGN KEY ("receipt_line_id") REFERENCES "goods_receipt_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoice_lines" ADD CONSTRAINT "supplier_invoice_lines_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "requisitions" ADD CONSTRAINT "requisitions_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "requisitions" ADD CONSTRAINT "requisitions_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "requisitions" ADD CONSTRAINT "requisitions_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "requisitions" ADD CONSTRAINT "requisitions_decided_by_id_fkey" FOREIGN KEY ("decided_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "requisition_lines" ADD CONSTRAINT "requisition_lines_requisition_id_fkey" FOREIGN KEY ("requisition_id") REFERENCES "requisitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "requisition_lines" ADD CONSTRAINT "requisition_lines_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "stock_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_reported_by_id_fkey" FOREIGN KEY ("reported_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_decided_by_id_fkey" FOREIGN KEY ("decided_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_adjustment_lines" ADD CONSTRAINT "stock_adjustment_lines_adjustment_id_fkey" FOREIGN KEY ("adjustment_id") REFERENCES "stock_adjustments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_adjustment_lines" ADD CONSTRAINT "stock_adjustment_lines_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Existing menu items and sold lines get a revenue line from their category name. Anything else stays FOOD.
UPDATE "pos_menu_items" SET "revenue_type" = 'BEVERAGE' WHERE "category" ~* '(drink|beverage|juice|tea|coffee|water)';
UPDATE "pos_menu_items" SET "revenue_type" = 'DESSERT' WHERE "category" ~* '(dessert|sweet|ice cream)';
UPDATE "pos_menu_items" SET "revenue_type" = 'BAKERY' WHERE "category" ~* '(bakery|bread|naan)';
UPDATE "pos_menu_items" SET "revenue_type" = 'SHISHA' WHERE "category" ~* 'shisha';
UPDATE "pos_check_lines" AS l SET "revenue_type" = m."revenue_type" FROM "pos_menu_items" AS m WHERE m."id" = l."menu_item_id";
