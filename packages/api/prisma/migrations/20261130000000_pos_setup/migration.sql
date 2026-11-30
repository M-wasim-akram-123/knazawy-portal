-- CreateEnum
CREATE TYPE "PosReasonKind" AS ENUM ('DISCOUNT', 'VOID', 'COMPLIMENTARY', 'REVERSAL');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "UserRole" ADD VALUE 'CASHIER';
ALTER TYPE "UserRole" ADD VALUE 'OUTLET_MANAGER';

-- CreateTable
CREATE TABLE "pos_settings" (
    "id" TEXT NOT NULL,
    "organisation_id" TEXT NOT NULL,
    "vat_rate_percent" DECIMAL(5,2) NOT NULL DEFAULT 15,
    "prices_include_vat" BOOLEAN NOT NULL DEFAULT false,
    "cashier_discount_limit_percent" DECIMAL(5,2) NOT NULL DEFAULT 10,
    "max_discount_percent" DECIMAL(5,2) NOT NULL DEFAULT 100,
    "void_after_kot_needs_approval" BOOLEAN NOT NULL DEFAULT true,
    "complimentary_needs_approval" BOOLEAN NOT NULL DEFAULT true,
    "round_off_step" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "seller_name" TEXT NOT NULL,
    "seller_name_ar" TEXT NOT NULL DEFAULT '',
    "vat_number" TEXT NOT NULL DEFAULT '',
    "receipt_footer" TEXT NOT NULL DEFAULT '',
    "updated_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pos_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outlets" (
    "id" TEXT NOT NULL,
    "organisation_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "name_ar" TEXT,
    "kitchen_location_id" TEXT NOT NULL,
    "receipt_printer" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "outlets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dining_tables" (
    "id" TEXT NOT NULL,
    "outlet_id" TEXT NOT NULL,
    "area" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "seats" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dining_tables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meal_sessions" (
    "id" TEXT NOT NULL,
    "outlet_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "starts_at" TEXT NOT NULL,
    "ends_at" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "meal_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kitchen_stations" (
    "id" TEXT NOT NULL,
    "outlet_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "printer" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "kitchen_stations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pos_menu_items" (
    "id" TEXT NOT NULL,
    "outlet_id" TEXT NOT NULL,
    "recipe_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "name_ar" TEXT,
    "category" TEXT NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "station_id" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pos_menu_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pos_waiters" (
    "id" TEXT NOT NULL,
    "outlet_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pos_waiters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pos_reasons" (
    "id" TEXT NOT NULL,
    "organisation_id" TEXT NOT NULL,
    "kind" "PosReasonKind" NOT NULL,
    "label" TEXT NOT NULL,
    "label_ar" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pos_reasons_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pos_settings_organisation_id_key" ON "pos_settings"("organisation_id");

-- CreateIndex
CREATE INDEX "outlets_organisation_id_idx" ON "outlets"("organisation_id");

-- CreateIndex
CREATE INDEX "outlets_branch_id_idx" ON "outlets"("branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "outlets_organisation_id_code_key" ON "outlets"("organisation_id", "code");

-- CreateIndex
CREATE INDEX "dining_tables_outlet_id_idx" ON "dining_tables"("outlet_id");

-- CreateIndex
CREATE UNIQUE INDEX "dining_tables_outlet_id_name_key" ON "dining_tables"("outlet_id", "name");

-- CreateIndex
CREATE INDEX "meal_sessions_outlet_id_idx" ON "meal_sessions"("outlet_id");

-- CreateIndex
CREATE UNIQUE INDEX "meal_sessions_outlet_id_name_key" ON "meal_sessions"("outlet_id", "name");

-- CreateIndex
CREATE INDEX "kitchen_stations_outlet_id_idx" ON "kitchen_stations"("outlet_id");

-- CreateIndex
CREATE UNIQUE INDEX "kitchen_stations_outlet_id_name_key" ON "kitchen_stations"("outlet_id", "name");

-- CreateIndex
CREATE INDEX "pos_menu_items_outlet_id_idx" ON "pos_menu_items"("outlet_id");

-- CreateIndex
CREATE INDEX "pos_menu_items_recipe_id_idx" ON "pos_menu_items"("recipe_id");

-- CreateIndex
CREATE UNIQUE INDEX "pos_menu_items_outlet_id_code_key" ON "pos_menu_items"("outlet_id", "code");

-- CreateIndex
CREATE INDEX "pos_waiters_outlet_id_idx" ON "pos_waiters"("outlet_id");

-- CreateIndex
CREATE UNIQUE INDEX "pos_waiters_outlet_id_name_key" ON "pos_waiters"("outlet_id", "name");

-- CreateIndex
CREATE INDEX "pos_reasons_organisation_id_idx" ON "pos_reasons"("organisation_id");

-- CreateIndex
CREATE UNIQUE INDEX "pos_reasons_organisation_id_kind_label_key" ON "pos_reasons"("organisation_id", "kind", "label");

-- AddForeignKey
ALTER TABLE "pos_settings" ADD CONSTRAINT "pos_settings_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_settings" ADD CONSTRAINT "pos_settings_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outlets" ADD CONSTRAINT "outlets_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outlets" ADD CONSTRAINT "outlets_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "outlets" ADD CONSTRAINT "outlets_kitchen_location_id_fkey" FOREIGN KEY ("kitchen_location_id") REFERENCES "stock_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dining_tables" ADD CONSTRAINT "dining_tables_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_sessions" ADD CONSTRAINT "meal_sessions_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kitchen_stations" ADD CONSTRAINT "kitchen_stations_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_menu_items" ADD CONSTRAINT "pos_menu_items_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_menu_items" ADD CONSTRAINT "pos_menu_items_recipe_id_fkey" FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_menu_items" ADD CONSTRAINT "pos_menu_items_station_id_fkey" FOREIGN KEY ("station_id") REFERENCES "kitchen_stations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_waiters" ADD CONSTRAINT "pos_waiters_outlet_id_fkey" FOREIGN KEY ("outlet_id") REFERENCES "outlets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_reasons" ADD CONSTRAINT "pos_reasons_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

