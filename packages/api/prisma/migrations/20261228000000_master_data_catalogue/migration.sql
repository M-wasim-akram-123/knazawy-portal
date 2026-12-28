-- CreateEnum
CREATE TYPE "UomCategory" AS ENUM ('WEIGHT', 'LIQUID', 'GENERAL', 'KITCHEN');

-- CreateTable
CREATE TABLE "units_of_measure" (
    "id" TEXT NOT NULL,
    "organisation_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" "UomCategory" NOT NULL,
    "base_unit" "BaseUnit" NOT NULL,
    "conversion_factor" DECIMAL(14,4) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "units_of_measure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "over_groups" (
    "id" TEXT NOT NULL,
    "organisation_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "over_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "major_groups" (
    "id" TEXT NOT NULL,
    "organisation_id" TEXT NOT NULL,
    "over_group_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "major_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_groups" (
    "id" TEXT NOT NULL,
    "organisation_id" TEXT NOT NULL,
    "major_group_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "item_groups_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "items" ADD COLUMN "item_group_id" TEXT;

-- CreateIndex
CREATE INDEX "units_of_measure_organisation_id_idx" ON "units_of_measure"("organisation_id");
CREATE UNIQUE INDEX "units_of_measure_organisation_id_code_key" ON "units_of_measure"("organisation_id", "code");

CREATE INDEX "over_groups_organisation_id_idx" ON "over_groups"("organisation_id");
CREATE UNIQUE INDEX "over_groups_organisation_id_name_key" ON "over_groups"("organisation_id", "name");

CREATE INDEX "major_groups_organisation_id_over_group_id_idx" ON "major_groups"("organisation_id", "over_group_id");
CREATE UNIQUE INDEX "major_groups_organisation_id_name_key" ON "major_groups"("organisation_id", "name");

CREATE INDEX "item_groups_organisation_id_major_group_id_idx" ON "item_groups"("organisation_id", "major_group_id");
CREATE UNIQUE INDEX "item_groups_organisation_id_name_key" ON "item_groups"("organisation_id", "name");

CREATE INDEX "items_item_group_id_idx" ON "items"("item_group_id");

-- AddForeignKey
ALTER TABLE "units_of_measure" ADD CONSTRAINT "units_of_measure_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "over_groups" ADD CONSTRAINT "over_groups_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "major_groups" ADD CONSTRAINT "major_groups_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "major_groups" ADD CONSTRAINT "major_groups_over_group_id_fkey" FOREIGN KEY ("over_group_id") REFERENCES "over_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "item_groups" ADD CONSTRAINT "item_groups_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "item_groups" ADD CONSTRAINT "item_groups_major_group_id_fkey" FOREIGN KEY ("major_group_id") REFERENCES "major_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "items" ADD CONSTRAINT "items_item_group_id_fkey" FOREIGN KEY ("item_group_id") REFERENCES "item_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;
