// Pure rules for new calibration records (shared by the form and the server).
import { addYears, isIsoDate, type IsoDate } from "@/lib/dates";

/** Due date = calibration date + interval (years; fractions → whole months). Null without an interval. */
export function computeDueDate(calibrationDate: IsoDate, intervalYears: number | null): IsoDate | null {
  if (intervalYears === null || !(intervalYears > 0)) return null;
  return addYears(calibrationDate, intervalYears);
}

export interface CalibrationFields {
  calibrationDate: string;
  intervalYears: string; // as typed; blank = none
  dueDate: string; // pre-filled with the computed value, editable
  overrideReason: string;
}

/** Returns field errors (empty = OK), the parsed interval, the computed due date and whether it was overridden. */
export function validateCalibrationInput(input: CalibrationFields, today: IsoDate) {
  const errors: Record<string, string> = {};
  if (!isIsoDate(input.calibrationDate)) errors.calibrationDate = "Enter the calibration date.";
  else if (input.calibrationDate > today) errors.calibrationDate = "Calibration date cannot be in the future.";
  let interval: number | null = null;
  if (input.intervalYears.trim()) {
    interval = Number(input.intervalYears);
    if (!Number.isFinite(interval) || interval <= 0 || interval > 20) errors.intervalYears = "Interval must be a number of years between 0 and 20.";
  }
  if (!isIsoDate(input.dueDate)) errors.dueDate = "Enter the due date.";
  else if (isIsoDate(input.calibrationDate) && input.dueDate <= input.calibrationDate) errors.dueDate = "Due date must be after the calibration date.";
  const computed = isIsoDate(input.calibrationDate) && !errors.intervalYears ? computeDueDate(input.calibrationDate, interval) : null;
  const overridden = !errors.dueDate && input.dueDate !== computed;
  if (overridden && input.overrideReason.trim().length < 5)
    errors.overrideReason = computed ? "The due date differs from calibration date + interval: give a reason." : "No interval to calculate from: give a reason for the due date.";
  return { errors, interval, computed, overridden };
}
