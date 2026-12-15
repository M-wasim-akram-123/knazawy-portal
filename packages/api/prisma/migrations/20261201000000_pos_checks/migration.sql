-- CreateEnum
CREATE TYPE "PosCheckMode" AS ENUM ('DINE_IN', 'DIRECT');

-- CreateEnum
CREATE TYPE "PosCheckStatus" AS ENUM ('OPEN', 'BILLED', 'SETTLED', 'VOIDED');

-- CreateEnum
CREATE TYPE "PosLineStatus" AS ENUM ('PENDING', 'SENT', 'VOIDED');

-- CreateEnum
CREATE TYPE "PosDiscountScope" AS ENUM ('BILL', 'CATEGORY', 'ITEM');

-- CreateEnum
CREATE TYPE "PosDiscountKind" AS ENUM ('PERCENT', 'AMOUNT');

-- CreateEnum
CREATE TYPE "PosTender" AS ENUM ('CASH', 'CARD', 'ROOM_CHARGE');

-- AlterEnum
ALTER TYPE "StockMovementType" ADD VALUE 'SALE_USE';

-- AlterTable
ALTER TABLE "stock_movements" ADD COLUMN     "pos_check_line_id" TEXT;

-- CreateTable
CREATE TABLE "pos_checks" (
    "id" TEXT NOT NULL,
    "organisation_id" TEXT NOT NULL,
    "outlet_id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "mode" "PosCheckMode" NOT NULL,
    "table_id" TEXT,
    "waiter_id" TEXT,
    "covers" INTEGER NOT NULL DEFAULT 1,
    "status" "PosCheckStatus" NOT NULL DEFAULT 'OPEN',
    "session_id" TEXT,
    "subtotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "discount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "vat" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "round_off" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "opened_by_id" TEXT NOT NULL,
    "opened_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "billed_at" TIMESTAMP(3),
    "settled_at" TIMESTAMP(3),
    "settled_by_id" TEXT,
    "void_reason_id" TEXT,
    "voided_at" TIMESTAMP(3),
    "voided_by_id" TEXT,
    "void_approved_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pos_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pos_check_lines" (
    "id" TEXT NOT NULL,
    "check_id" TEXT NOT NULL,
    "menu_item_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "unit_price" DECIMAL(12,2) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "note" TEXT,
    "status" "PosLineStatus" NOT NULL DEFAULT 'PENDING',
    "kot_id" TEXT,
    "void_reason_id" TEXT,
    "voided_by_id" TEXT,
    "void_approved_by_id" TEXT,
    "voided_at" TIMESTAMP(3),
    "cost" DECIMAL(12,2),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pos_check_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kots" (
    "id" TEXT NOT NULL,
    "check_id" TEXT NOT NULL,
    "station_id" TEXT,
    "number" INTEGER NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pos_discounts" (
    "id" TEXT NOT NULL,
    "check_id" TEXT NOT NULL,
    "scope" "PosDiscountScope" NOT NULL,
    "kind" "PosDiscountKind" NOT NULL,
    "value" DECIMAL(12,2) NOT NULL,
    "category" TEXT,
    "line_id" TEXT,
    "reason_id" TEXT NOT NULL,
    "applied_by_id" TEXT NOT NULL,
    "approved_by_id" TEXT,
    "removed_at" TIMESTAMP(3),
    "removed_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pos_discounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pos_payments" (
    "id" TEXT NOT NULL,
    "check_id" TEXT NOT NULL,
    "tender" "PosTender" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "tendered" DECIMAL(12,2),
    "change" DECIMAL(12,2),
    "card_last4" TEXT,
    "room_stay_id" TEXT,
    "guest_name" TEXT,
    "reference" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pos_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pos_checks_outlet_id_status_idx" ON "pos_checks"("outlet_id", "status");

-- CreateIndex
CREATE INDEX "pos_checks_table_id_status_idx" ON "pos_checks"("table_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "pos_checks_organisation_id_number_key" ON "pos_checks"("organisation_id", "number");

-- CreateIndex
CREATE INDEX "pos_check_lines_check_id_idx" ON "pos_check_lines"("check_id");

-- CreateIndex
CREATE INDEX "pos_check_lines_menu_item_id_idx" ON "pos_check_lines"("menu_item_id");

-- CreateIndex
CREATE INDEX "pos_check_lines_kot_id_idx" ON "pos_check_lines"("kot_id");

-- CreateIndex
CREATE INDEX "kots_check_id_idx" ON "kots"("check_id");

-- CreateIndex
CREATE INDEX "pos_discounts_check_id_idx" ON "pos_discounts"("check_id");

-- CreateIndex
CREATE INDEX "pos_payments_check_id_idx" ON "pos_payments"("check_id");

-- CreateIndex
CREATE INDEX "pos_payments_room_stay_id_idx" ON "pos_payments"("room_stay_id");

-- CreateIndex
CREATE INDEX "stock_movements_pos_check_line_id_idx" ON "stock_movements"("pos_check_line_id");

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_pos_check_line_id_fkey" FOREIGN KEY ("pos_check_line_id") REFERENCES "pos_check_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_checks" ADD CONSTRAINT "pos_checks_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_checks" ADD CONSTRAINT "pos_checks_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_checks" ADD CONSTRAINT "pos_checks_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "dining_tables"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_checks" ADD CONSTRAINT "pos_checks_waiter_id_fkey" FOREIGN KEY ("waiter_id") REFERENCES "pos_waiters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_checks" ADD CONSTRAINT "pos_checks_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "meal_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_checks" ADD CONSTRAINT "pos_checks_opened_by_id_fkey" FOREIGN KEY ("opened_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_checks" ADD CONSTRAINT "pos_checks_settled_by_id_fkey" FOREIGN KEY ("settled_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_checks" ADD CONSTRAINT "pos_checks_void_reason_id_fkey" FOREIGN KEY ("void_reason_id") REFERENCES "pos_reasons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_checks" ADD CONSTRAINT "pos_checks_voided_by_id_fkey" FOREIGN KEY ("voided_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_checks" ADD CONSTRAINT "pos_checks_void_approved_by_id_fkey" FOREIGN KEY ("void_approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_check_lines" ADD CONSTRAINT "pos_check_lines_check_id_fkey" FOREIGN KEY ("check_id") REFERENCES "pos_checks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_check_lines" ADD CONSTRAINT "pos_check_lines_menu_item_id_fkey" FOREIGN KEY ("menu_item_id") REFERENCES "pos_menu_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_check_lines" ADD CONSTRAINT "pos_check_lines_kot_id_fkey" FOREIGN KEY ("kot_id") REFERENCES "kots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_check_lines" ADD CONSTRAINT "pos_check_lines_void_reason_id_fkey" FOREIGN KEY ("void_reason_id") REFERENCES "pos_reasons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_check_lines" ADD CONSTRAINT "pos_check_lines_voided_by_id_fkey" FOREIGN KEY ("voided_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_check_lines" ADD CONSTRAINT "pos_check_lines_void_approved_by_id_fkey" FOREIGN KEY ("void_approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kots" ADD CONSTRAINT "kots_check_id_fkey" FOREIGN KEY ("check_id") REFERENCES "pos_checks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kots" ADD CONSTRAINT "kots_station_id_fkey" FOREIGN KEY ("station_id") REFERENCES "kitchen_stations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kots" ADD CONSTRAINT "kots_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_discounts" ADD CONSTRAINT "pos_discounts_check_id_fkey" FOREIGN KEY ("check_id") REFERENCES "pos_checks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_discounts" ADD CONSTRAINT "pos_discounts_line_id_fkey" FOREIGN KEY ("line_id") REFERENCES "pos_check_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_discounts" ADD CONSTRAINT "pos_discounts_reason_id_fkey" FOREIGN KEY ("reason_id") REFERENCES "pos_reasons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_discounts" ADD CONSTRAINT "pos_discounts_applied_by_id_fkey" FOREIGN KEY ("applied_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_discounts" ADD CONSTRAINT "pos_discounts_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_discounts" ADD CONSTRAINT "pos_discounts_removed_by_id_fkey" FOREIGN KEY ("removed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_payments" ADD CONSTRAINT "pos_payments_check_id_fkey" FOREIGN KEY ("check_id") REFERENCES "pos_checks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_payments" ADD CONSTRAINT "pos_payments_room_stay_id_fkey" FOREIGN KEY ("room_stay_id") REFERENCES "room_stays"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

