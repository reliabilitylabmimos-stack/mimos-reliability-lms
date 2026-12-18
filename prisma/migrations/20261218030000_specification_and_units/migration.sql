-- Equipment master list 2026: "Specification" column (nullable, additive)
ALTER TABLE "Equipment" ADD COLUMN "specification" TEXT;

-- JIS Job header: unit for Dimension (mm | m) and Weight (g | kg).
-- Existing records keep their meaning: they were entered in mm and kg.
ALTER TABLE "Job" ADD COLUMN "dimensionUnit" TEXT NOT NULL DEFAULT 'mm';
ALTER TABLE "Job" ADD COLUMN "weightUnit" TEXT NOT NULL DEFAULT 'kg';
