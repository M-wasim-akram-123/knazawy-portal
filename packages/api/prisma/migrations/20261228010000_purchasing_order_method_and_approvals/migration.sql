-- CreateEnum
CREATE TYPE "OrderMethod" AS ENUM ('PRINT_OUT', 'EMAIL');

-- AlterTable
ALTER TABLE "purchases" ADD COLUMN "order_method" "OrderMethod" NOT NULL DEFAULT 'PRINT_OUT';

-- CreateTable
CREATE TABLE "approval_levels" (
    "id" TEXT NOT NULL,
    "organisation_id" TEXT NOT NULL,
    "document_type" TEXT NOT NULL DEFAULT 'PR',
    "level_number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "approver_name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "approval_levels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_approvals" (
    "id" TEXT NOT NULL,
    "purchase_id" TEXT NOT NULL,
    "level_number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "approver_name" TEXT NOT NULL,
    "approved_by_id" TEXT NOT NULL,
    "approved_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "approval_levels_organisation_id_document_type_idx" ON "approval_levels"("organisation_id", "document_type");
CREATE UNIQUE INDEX "approval_levels_organisation_id_document_type_level_number_key" ON "approval_levels"("organisation_id", "document_type", "level_number");

CREATE INDEX "purchase_approvals_purchase_id_idx" ON "purchase_approvals"("purchase_id");
CREATE UNIQUE INDEX "purchase_approvals_purchase_id_level_number_key" ON "purchase_approvals"("purchase_id", "level_number");

-- AddForeignKey
ALTER TABLE "approval_levels" ADD CONSTRAINT "approval_levels_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "purchase_approvals" ADD CONSTRAINT "purchase_approvals_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "purchase_approvals" ADD CONSTRAINT "purchase_approvals_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
