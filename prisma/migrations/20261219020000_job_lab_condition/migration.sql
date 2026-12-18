-- JIS step 2: Lab Condition (Temp, Humidity, Atm Press) entered once per job
-- instead of on every sample row. Additive; the per-row columns are kept.
ALTER TABLE "Job" ADD COLUMN "labTempC" DECIMAL(6,2);
ALTER TABLE "Job" ADD COLUMN "labHumidityRh" DECIMAL(6,2);
ALTER TABLE "Job" ADD COLUMN "labAtmPressKpa" DECIMAL(8,2);

-- Existing jobs: take each value from the first sample row that has one.
UPDATE "Job" j SET
  "labTempC" = (SELECT r."labTempC" FROM "InspectionRow" r WHERE r."jobId" = j."id" AND r."deletedAt" IS NULL AND r."labTempC" IS NOT NULL ORDER BY r."sortOrder" LIMIT 1),
  "labHumidityRh" = (SELECT r."labHumidityRh" FROM "InspectionRow" r WHERE r."jobId" = j."id" AND r."deletedAt" IS NULL AND r."labHumidityRh" IS NOT NULL ORDER BY r."sortOrder" LIMIT 1),
  "labAtmPressKpa" = (SELECT r."labAtmPressKpa" FROM "InspectionRow" r WHERE r."jobId" = j."id" AND r."deletedAt" IS NULL AND r."labAtmPressKpa" IS NOT NULL ORDER BY r."sortOrder" LIMIT 1);
