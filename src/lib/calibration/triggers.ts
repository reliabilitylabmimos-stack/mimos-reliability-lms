// Calibration reminder triggers: 30, 14 and 7 days before the due date, on the
// due date, then weekly while overdue. Each (item, due date, trigger, overdue
// week) fires once; a new calibration (new due date) starts a fresh cycle.
// If the daily run is missed, the current stage still fires on the next run.
import type { CalibrationTriggerType, EquipmentStatus } from "@/generated/prisma/enums";
import { calibrationStatus } from "./status";
import type { IsoDate } from "@/lib/dates";

export interface TriggerStage {
  type: CalibrationTriggerType;
  overdueWeek: number;
  daysRemaining: number;
}

/** The reminder stage an item is in today, or null if no reminder applies. */
export function currentStage(item: { status: EquipmentStatus; dueDate: IsoDate | null }, today: IsoDate): TriggerStage | null {
  const cal = calibrationStatus(item, today);
  // Out-of-service, engineering-use and no-data items get no reminders.
  if (!["OVERDUE", "DUE_30", "DUE_60", "VALID"].includes(cal.status) || cal.daysRemaining === null) return null;
  const d = cal.daysRemaining;
  if (d < 0) return { type: "OVERDUE_WEEKLY", overdueWeek: Math.floor((-d - 1) / 7), daysRemaining: d };
  if (d === 0) return { type: "DUE_DATE", overdueWeek: 0, daysRemaining: d };
  if (d <= 7) return { type: "DAYS_7", overdueWeek: 0, daysRemaining: d };
  if (d <= 14) return { type: "DAYS_14", overdueWeek: 0, daysRemaining: d };
  if (d <= 30) return { type: "DAYS_30", overdueWeek: 0, daysRemaining: d };
  return null;
}

export function triggerKey(equipmentId: string, dueDate: IsoDate, stage: Pick<TriggerStage, "type" | "overdueWeek">): string {
  return `${equipmentId}|${dueDate}|${stage.type}|${stage.overdueWeek}`;
}

export const TRIGGER_LABEL: Record<CalibrationTriggerType, string> = {
  DAYS_30: "Due in 30 days or less",
  DAYS_14: "Due in 14 days or less",
  DAYS_7: "Due in 7 days or less",
  DUE_DATE: "Due today",
  OVERDUE_WEEKLY: "Overdue",
};
