import type { EquipmentStatus, IsoScope } from "@/generated/prisma/enums";

export const EQUIPMENT_STATUS_LABEL: Record<EquipmentStatus, string> = {
  ACTIVE: "Active",
  UNDER_MAINTENANCE: "Under Maintenance",
  NOT_IN_USE: "Not in use",
  CALIBRATION_IN_PROGRESS: "Calibration In-Progress",
  ENGINEERING_USE_ONLY: "Engineering Use Only",
  NO_CALIBRATION_REQUIRED: "No Calibration Required",
};

export const ISO_LABEL: Record<IsoScope, string> = { ISO_SCOPE: "ISO 17025 scope", NOT_ISO_SCOPE: "Not ISO scope", NOT_STATED: "Not stated" };
