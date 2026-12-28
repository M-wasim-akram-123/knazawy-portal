-- Who received and checked a delivery, and when it was entered.
ALTER TABLE "goods_receipts" ADD COLUMN "received_at" TIMESTAMP(3);
ALTER TABLE "goods_receipts" ADD COLUMN "received_by_id" TEXT;
ALTER TABLE "goods_receipts" ADD COLUMN "checked_by_name" TEXT;
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_received_by_id_fkey" FOREIGN KEY ("received_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- "quantity" stays what was accepted into stock. Rejected goods are recorded but never stocked.
ALTER TABLE "goods_receipt_lines" ADD COLUMN "rejected_quantity" DECIMAL(14,3) NOT NULL DEFAULT 0;
ALTER TABLE "goods_receipt_lines" ADD COLUMN "reject_reason" TEXT;
ALTER TABLE "goods_receipt_lines" ADD COLUMN "batch_number" TEXT;
ALTER TABLE "goods_receipt_lines" ADD COLUMN "expires_on" DATE;

-- Batch and expiry follow the stock, including through a transfer.
ALTER TABLE "stock_layers" ADD COLUMN "batch_number" TEXT;
ALTER TABLE "stock_layers" ADD COLUMN "expires_on" DATE;
ALTER TABLE "stock_transfer_draws" ADD COLUMN "batch_number" TEXT;
ALTER TABLE "stock_transfer_draws" ADD COLUMN "expires_on" DATE;
CREATE INDEX "stock_layers_organisation_id_expires_on_idx" ON "stock_layers"("organisation_id", "expires_on");
