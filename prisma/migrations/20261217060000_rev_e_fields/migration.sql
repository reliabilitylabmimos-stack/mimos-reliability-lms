-- REL-F4-04 Rev E: new form fields (additive, nullable; no existing data changed)
-- Incoming inspection / Appendix A: Lab Condition – Atm Press (kPa)
ALTER TABLE "InspectionRow" ADD COLUMN "labAtmPressKpa" DECIMAL(8,2);

-- Appendix B Test Setup: Grounded / Ungrounded
ALTER TABLE "EsdPlan" ADD COLUMN "testSetupGrounding" TEXT;
