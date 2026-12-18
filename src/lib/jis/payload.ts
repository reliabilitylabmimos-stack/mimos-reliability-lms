// The JIS as edited in the browser and sent to the server on (auto)save.
// Numbers are kept as strings in the form and converted on the server.
import { z } from "zod";
import { isIsoDate } from "@/lib/dates";

const str = (max = 500) => z.string().max(max);
const optStr = (max = 500) => z.string().max(max).nullable();
const isoDate = z.string().refine(isIsoDate, "Invalid date").nullable();
const localDateTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Invalid date/time")
  .nullable();
const id = z.string().regex(/^[A-Za-z0-9_-]{8,40}$/, "Invalid id");
const yesNo = z.boolean().nullable();
const numText = (max = 20) => z.string().max(max).regex(/^-?\d*(\.\d*)?$/, "Must be a number");
const intText = z.string().max(6).regex(/^\d*$/, "Must be a whole number");

export const inspectionRowSchema = z.object({
  id,
  testHour: str(50),
  date: isoDate,
  no: str(50),
  clientUnitId: str(100),
  testUnitId: str(100),
  labTempC: numText(),
  labHumidityRh: numText(),
  labAtmPressKpa: numText(),
  pictureTaken: yesNo,
  inspectionVisual: str(500),
  inspectionFunctional: str(500),
  performedById: optStr(40),
});

export const criteriaSchema = z.object({
  requirement: yesNo,
  cdResult: str(500),
  adResult: str(500),
});

export const testPointSchema = z.object({
  id,
  attachmentId: id,
  type: z.enum(["CD", "AD"]),
  number: z.number().int().min(1).max(999),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  location: str(300),
  voltageKv: numText(),
  polarity: z.enum(["POSITIVE", "NEGATIVE", "BOTH"]).nullable(),
  resultClass: z.enum(["A", "B", "C", "D"]).nullable(),
  remarks: str(500),
});

export const jobFormSchema = z.object({
  header: z.object({
    jobNo: str(50),
    poNo: str(100),
    clientId: str(100),
    submissionDate: isoDate,
    productDescription: str(2000),
    quantity: intText,
    dimensionMm: str(100),
    dimensionUnit: z.enum(["mm", "m"]).default("mm"),
    weightKg: numText(),
    weightUnit: z.enum(["g", "kg"]).default("kg"),
  }),
  labCondition: z
    .object({ tempC: numText(), humidityRh: numText(), atmPressKpa: numText() })
    .default({ tempC: "", humidityRh: "", atmPressKpa: "" }),
  inspectionRows: z.array(inspectionRowSchema).max(500),
  monitoringObservation: str(10000),
  monitoringPerformedById: optStr(40).default(null),
  inspectionVerifiedById: optStr(40),
  inspectionVerifiedDate: isoDate,
  testInfo: z.object({
    testName: str(300),
    testMethod: str(300),
    testParameter: str(2000),
    specialInstruction: str(2000),
    testStart: localDateTime,
    testEnd: localDateTime,
    plannedStart: localDateTime,
    plannedEnd: localDateTime,
    assignedTechnicianId: optStr(40),
    testCategory: z.enum(["CLIMATIC", "ESD", "XENON", "SALT_SPRAY", "VIBRATION", "OTHER"]).nullable(),
  }),
  setup: z.object({
    programFileName: str(300),
    setupPerformedById: optStr(40),
    setupVerifiedById: optStr(40),
    setupDate: isoDate,
  }),
  equipment: z
    .array(z.object({ equipmentId: id, dueBeforePlannedEndReason: str(500) }))
    .max(50),
  checklist: z.record(z.string().max(60), yesNo),
  esd: z.object({
    testMethod: str(200),
    impedanceModule: str(200),
    operationMode: optStr(30),
    testSetup: optStr(30),
    testSetupGrounding: optStr(30),
    cdLevel: z.enum(["1", "2", "3", "4", "X"]).nullable(),
    cdSpecialKv: numText(),
    adLevel: z.enum(["1", "2", "3", "4", "X"]).nullable(),
    adSpecialKv: numText(),
    cdTestPointCount: intText,
    adTestPointCount: intText,
    cdDischargeCount: intText,
    adDischargeCount: intText,
    observation: str(10000),
    criteria: z.object({ A: criteriaSchema, B: criteriaSchema, C: criteriaSchema, D: criteriaSchema }),
  }),
  testPoints: z.array(testPointSchema).max(500),
});

export type JobForm = z.infer<typeof jobFormSchema>;
export type InspectionRowForm = z.infer<typeof inspectionRowSchema>;
export type TestPointForm = z.infer<typeof testPointSchema>;

export function toNumber(s: string | null | undefined): number | null {
  if (s === null || s === undefined || s.trim() === "" || s === "-" || s === ".") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function toInt(s: string | null | undefined): number | null {
  const n = toNumber(s);
  return n === null ? null : Math.trunc(n);
}

export function emptyCriteria() {
  return { requirement: null, cdResult: "", adResult: "" };
}
