// Equipment selection rules for the Test Setup Checklist (Step 4).
import type { EquipmentStatus } from "@/generated/prisma/enums";
import { calibrationStatus } from "@/lib/calibration/status";
import type { IsoDate } from "@/lib/dates";

export interface EquipmentForRules {
  eqtId: string | null;
  status: EquipmentStatus;
  dueDate: IsoDate | null;
}

export type SelectionCheck =
  | { kind: "BLOCK"; reason: string }
  | { kind: "WARN"; reason: string } // allowed with a written reason
  | { kind: "OK"; notForAccredited: boolean; note?: string };

const OUT_OF_SERVICE_TEXT: Partial<Record<EquipmentStatus, string>> = {
  UNDER_MAINTENANCE: "Under Maintenance",
  NOT_IN_USE: "Not in use",
  CALIBRATION_IN_PROGRESS: "Calibration In-Progress (out of service)",
};

/**
 * BLOCK: overdue calibration, Under Maintenance, Not in use (or away for calibration).
 * WARN:  calibration due date falls before the Planned End (allowed with a reason).
 * Engineering-use items are allowed but labelled NOT for accredited results.
 */
export function checkEquipmentSelection(item: EquipmentForRules, today: IsoDate, plannedEnd: IsoDate | null): SelectionCheck {
  const oos = OUT_OF_SERVICE_TEXT[item.status];
  if (oos) return { kind: "BLOCK", reason: `${oos} – cannot be used.` };

  const engineering = item.status === "ENGINEERING_USE_ONLY";
  const noCalRequired = item.status === "NO_CALIBRATION_REQUIRED";
  if (engineering || noCalRequired)
    return { kind: "OK", notForAccredited: engineering, note: engineering ? "For engineering purpose only – NOT for accredited results." : undefined };

  const cal = calibrationStatus(item, today);
  if (cal.status === "OVERDUE") return { kind: "BLOCK", reason: `Calibration overdue by ${-(cal.daysRemaining ?? 0)} day(s) – cannot be used.` };
  if (cal.status === "NO_CAL_DATA") return { kind: "OK", notForAccredited: false, note: "No calibration data in the master list." };
  if (plannedEnd && item.dueDate && item.dueDate < plannedEnd)
    return { kind: "WARN", reason: `Calibration due ${item.dueDate} falls before the Planned End.` };
  return { kind: "OK", notForAccredited: false };
}
