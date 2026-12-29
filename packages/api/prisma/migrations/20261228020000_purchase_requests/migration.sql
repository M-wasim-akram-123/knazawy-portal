-- A level can name the account that approves it. Without one, any role with approval rights may.
ALTER TABLE "approval_levels" ADD COLUMN "approver_id" TEXT;
ALTER TABLE "approval_levels" ADD CONSTRAINT "approval_levels_approver_id_fkey" FOREIGN KEY ("approver_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The request behind each order: its own number, who asked, who ordered, discount and VAT.
ALTER TABLE "purchases" ADD COLUMN "request_number" TEXT;
ALTER TABLE "purchases" ADD COLUMN "department" TEXT;
ALTER TABLE "purchases" ADD COLUMN "requested_by_id" TEXT;
ALTER TABLE "purchases" ADD COLUMN "ordered_by_id" TEXT;
ALTER TABLE "purchases" ADD COLUMN "ordered_at" TIMESTAMP(3);
ALTER TABLE "purchases" ADD COLUMN "discount" DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE "purchases" ADD COLUMN "vat_percent" DECIMAL(5,2) NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX "purchases_organisation_id_request_number_key" ON "purchases"("organisation_id", "request_number");
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_ordered_by_id_fkey" FOREIGN KEY ("ordered_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
