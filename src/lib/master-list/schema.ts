import { z } from "zod";
import { isIsoDate } from "@/lib/dates";

const isoDate = z.string().refine(isIsoDate, "Invalid date").nullable();
const rawCell = z.union([z.string().max(500), z.number(), z.null()]);
const text = (max = 2000) => z.string().max(max).nullable();

/** Server-side re-validation of rows parsed in the browser. */
export const masterListRowSchema = z.object({
  sheet: z.string().max(100),
  row: z.number().int().min(1).max(1_048_576),
  type: z.enum(["EQUIPMENT", "TOOL"]),
  no: text(50),
  eqtIdRaw: text(100),
  eqtId: text(100),
  parentImportKey: text(300),
  importKey: z.string().min(1).max(300),
  manufacturer: text(),
  name: text(),
  modelNo: text(300),
  description: text(),
  specification: text().optional().default(null),
  calibrationDateRaw: rawCell,
  dueDateRaw: rawCell,
  intervalRaw: rawCell,
  calibrationDate: isoDate,
  dueDate: isoDate,
  intervalYears: z.number().positive().max(50).nullable(),
  remarks: text(),
  isoScope: z.enum(["ISO_SCOPE", "NOT_ISO_SCOPE", "NOT_STATED"]),
  status: z.enum(["ACTIVE", "UNDER_MAINTENANCE", "NOT_IN_USE", "CALIBRATION_IN_PROGRESS", "ENGINEERING_USE_ONLY", "NO_CALIBRATION_REQUIRED"]),
});

export const masterListUploadSchema = z.object({
  filename: z.string().min(1).max(255),
  rows: z.array(masterListRowSchema).min(1).max(2000),
});
