import type { EquipmentStatus } from "@/generated/prisma/enums";
import { diffDays, type IsoDate } from "@/lib/dates";

export type CalibrationStatus =
  | "OVERDUE"
  | "DUE_30"
  | "DUE_60"
  | "VALID"
  | "NO_CAL_REQUIRED"
  | "OUT_OF_SERVICE"
  | "NO_CAL_DATA";

export const CALIBRATION_STATUS_LABEL: Record<CalibrationStatus, string> = {
  OVERDUE: "Overdue",
  DUE_30: "Due ≤ 30 days",
  DUE_60: "Due 31–60 days",
  VALID: "Valid",
  NO_CAL_REQUIRED: "No calibration required / engineering use",
  OUT_OF_SERVICE: "Out of service",
  NO_CAL_DATA: "No calibration data",
};

const OUT_OF_SERVICE: EquipmentStatus[] = ["UNDER_MAINTENANCE", "NOT_IN_USE", "CALIBRATION_IN_PROGRESS"];
const NO_CAL_REQUIRED: EquipmentStatus[] = ["ENGINEERING_USE_ONLY", "NO_CALIBRATION_REQUIRED"];

export interface CalibrationStatusResult {
  status: CalibrationStatus;
  /** due − today in days (negative when overdue); null when no due date */
  daysRemaining: number | null;
}

/**
 * Daily calibration status, evaluated on the MYT calendar date `today`.
 * Out-of-service and engineering-use items are reported separately and are
 * never counted as Overdue / Due, whatever their dates say.
 */
export function calibrationStatus(
  item: { status: EquipmentStatus; dueDate: IsoDate | null },
  today: IsoDate,
): CalibrationStatusResult {
  const daysRemaining = item.dueDate ? diffDays(today, item.dueDate) : null;
  if (OUT_OF_SERVICE.includes(item.status)) return { status: "OUT_OF_SERVICE", daysRemaining };
  if (NO_CAL_REQUIRED.includes(item.status)) return { status: "NO_CAL_REQUIRED", daysRemaining };
  if (daysRemaining === null) return { status: "NO_CAL_DATA", daysRemaining };
  if (daysRemaining < 0) return { status: "OVERDUE", daysRemaining };
  if (daysRemaining <= 30) return { status: "DUE_30", daysRemaining };
  if (daysRemaining <= 60) return { status: "DUE_60", daysRemaining };
  return { status: "VALID", daysRemaining };
}
