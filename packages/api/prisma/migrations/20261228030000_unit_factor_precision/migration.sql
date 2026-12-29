-- A milligram is 0.000001 kg, which four decimals cannot hold.
ALTER TABLE "units_of_measure" ALTER COLUMN "conversion_factor" TYPE DECIMAL(18,6);

-- Correct the milligram loaded from the first version of the catalogue.
UPDATE "units_of_measure" SET "conversion_factor" = 0.000001
WHERE "code" = 'MG' AND "base_unit" = 'KG' AND "conversion_factor" = 0.0001;
