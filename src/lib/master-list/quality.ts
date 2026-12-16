// Import Data-Quality Report for REL-L4-08.
// Rule: report, never auto-fix. Every issue must be resolved or acknowledged
// by an Admin before the import can be committed.
import { addYears, diffDays, formatIsoDate } from "@/lib/dates";
import { NO_DATE_TOKENS, type MasterListRow, type RawCell } from "./parse";

export type IssueSeverity = "ERROR" | "WARNING" | "INFO";

export type IssueCode =
  | "MISSING_EQT_ID"
  | "DUPLICATE_EQT_ID"
  | "WHITESPACE_IN_EQT_ID"
  | "MISSING_INTERVAL"
  | "NO_CALIBRATION_DATA"
  | "PARTIAL_CALIBRATION_DATA"
  | "UNREADABLE_DATE"
  | "DUE_BEFORE_CALIBRATION"
  | "DUE_DATE_MISMATCH"
  | "REFERENCE_INSTRUMENT_REMARK"
  | "REFERENCE_CAL_DATE_DIFFERS"
  | "UNRECOGNISED_REMARK"
  | "UNUSUAL_CHARACTER";

export const ISSUE_TITLE: Record<IssueCode, string> = {
  MISSING_EQT_ID: "No Eqt ID",
  DUPLICATE_EQT_ID: "Duplicate Eqt ID",
  WHITESPACE_IN_EQT_ID: "Eqt ID has extra spaces",
  MISSING_INTERVAL: "No calibration interval",
  NO_CALIBRATION_DATA: "No calibration data",
  PARTIAL_CALIBRATION_DATA: "Only one of calibration date / due date",
  UNREADABLE_DATE: "Date cell is text, not a date",
  DUE_BEFORE_CALIBRATION: "Due date before calibration date",
  DUE_DATE_MISMATCH: "Due date ≠ calibration date + interval",
  REFERENCE_INSTRUMENT_REMARK: "Calibrated with a reference measuring tool",
  REFERENCE_CAL_DATE_DIFFERS: "Calibration date differs from its reference tool",
  UNRECOGNISED_REMARK: "Remark not recognised",
  UNUSUAL_CHARACTER: "Unusual character in text",
};

export interface QualityIssue {
  code: IssueCode;
  severity: IssueSeverity;
  sheet: string;
  row: number;
  itemKey: string;
  eqtId: string | null;
  message: string;
  detail?: Record<string, unknown>;
}

// Remark phrases the importer understands (ISO scope / status). Anything else is reported.
const KNOWN_REMARK_PATTERNS: RegExp[] = [
  /^not\s+iso\s*(17025)?\s*scope$/i,
  /^iso\s*17025\s*scope$/i,
  /^equipment\s+under\s+maintenance\.?$/i,
  /^under\s+maintenance\.?$/i,
  /^not\s+in\s+use\.?$/i,
  /^calibration\s+in[-\s]?progress\.?$/i,
  /^for\s+engineer\w*\s+purpose\s+only\.?$/i,
  // "VC Tool" remarks are ignored (lab decision, 14/12/2026)
  /^\(?vc\s+tool\)?(\s*\(passive\))?$/i,
];

// The lab's reference measuring tools. A remark naming one of them means the item
// is calibrated with that tool and shares its calibration date (lab decision, 14/12/2026).
export const REFERENCE_INSTRUMENTS = ["Digimatic Caliper", "Flow Meter", "Vacuum Gauge", "Steel Ruler"];

export function referenceInstrumentIn(segment: string): string | null {
  const s = segment.trim().toLowerCase();
  return REFERENCE_INSTRUMENTS.find((r) => r.toLowerCase() === s) ?? null;
}

function itemLabel(r: MasterListRow): string {
  return r.eqtId ?? [r.description?.split("\n")[0], r.modelNo].filter(Boolean).join(" ") ?? `row ${r.row}`;
}

function isNoDateToken(v: RawCell): boolean {
  if (v === null) return true;
  return typeof v === "string" && NO_DATE_TOKENS.includes(v.trim().toUpperCase());
}

function describeRaw(v: RawCell): string {
  if (v === null) return "blank";
  if (typeof v === "string") return `"${v.trim()}"`;
  return String(v);
}

/** Remark lines that are not ISO-scope/status phrases. */
export function otherRemarkSegments(remarks: string | null): string[] {
  if (!remarks) return [];
  return remarks
    .split("\n")
    .map((s) => s.trim())
    .filter((s) => s !== "" && !KNOWN_REMARK_PATTERNS.some((re) => re.test(s)));
}

export function checkQuality(rows: MasterListRow[]): QualityIssue[] {
  const issues: QualityIssue[] = [];
  const add = (r: MasterListRow, code: IssueCode, severity: IssueSeverity, message: string, detail?: Record<string, unknown>) =>
    issues.push({ code, severity, sheet: r.sheet, row: r.row, itemKey: r.importKey, eqtId: r.eqtId, message, detail });

  // Duplicate Eqt IDs (across both sheets)
  const byId = new Map<string, MasterListRow[]>();
  for (const r of rows) if (r.eqtId) byId.set(r.eqtId.toUpperCase(), [...(byId.get(r.eqtId.toUpperCase()) ?? []), r]);
  for (const [id, list] of byId)
    if (list.length > 1)
      for (const r of list)
        add(r, "DUPLICATE_EQT_ID", "ERROR", `Eqt ID ${id} appears ${list.length} times (${list.map((x) => `${x.sheet.trim()} row ${x.row}`).join(", ")}).`);

  for (const r of rows) {
    const label = itemLabel(r);

    if (!r.eqtId) {
      const where = r.parentImportKey ? ` (sub-component of ${r.parentImportKey})` : "";
      add(r, "MISSING_EQT_ID", "ERROR", `${label}${where} has no Eqt ID.`);
    }
    if (r.eqtIdRaw && r.eqtId && r.eqtIdRaw !== r.eqtId)
      add(r, "WHITESPACE_IN_EQT_ID", "WARNING", `Eqt ID cell is "${r.eqtIdRaw}" (leading/trailing spaces). Stored as "${r.eqtId}".`);

    // Dates
    for (const [field, raw, parsed] of [
      ["Calibration Date", r.calibrationDateRaw, r.calibrationDate],
      ["Calibration Due Date", r.dueDateRaw, r.dueDate],
    ] as const) {
      if (!parsed && !isNoDateToken(raw))
        add(r, "UNREADABLE_DATE", "ERROR", `${label}: ${field} is ${describeRaw(raw)}, which is not a date. Not imported as a date.`, { field, raw });
    }

    const hasCal = !!r.calibrationDate;
    const hasDue = !!r.dueDate;
    if (!hasCal && !hasDue) {
      add(
        r,
        "NO_CALIBRATION_DATA",
        "WARNING",
        `${label} has no calibration data (Calibration Date ${describeRaw(r.calibrationDateRaw)}, Due Date ${describeRaw(r.dueDateRaw)}, Interval ${describeRaw(r.intervalRaw)}).`,
      );
    } else if (hasCal !== hasDue) {
      add(r, "PARTIAL_CALIBRATION_DATA", "WARNING", `${label} has ${hasCal ? "a calibration date but no due date" : "a due date but no calibration date"}.`);
    }

    if (hasCal && r.intervalYears === null)
      add(r, "MISSING_INTERVAL", "WARNING", `${label} has a calibration date but no calibration interval (${describeRaw(r.intervalRaw)}).`);

    if (r.calibrationDate && r.dueDate) {
      if (diffDays(r.calibrationDate, r.dueDate) <= 0) {
        add(r, "DUE_BEFORE_CALIBRATION", "ERROR", `${label}: due date ${formatIsoDate(r.dueDate)} is not after calibration date ${formatIsoDate(r.calibrationDate)}.`);
      } else if (r.intervalYears !== null) {
        const expected = addYears(r.calibrationDate, r.intervalYears);
        const off = diffDays(expected, r.dueDate);
        if (off !== 0)
          add(
            r,
            "DUE_DATE_MISMATCH",
            "WARNING",
            `${label}: calibration ${formatIsoDate(r.calibrationDate)} + ${r.intervalYears} year(s) = ${formatIsoDate(expected)}, ` +
              `but due date is ${formatIsoDate(r.dueDate)} (${off > 0 ? "+" : ""}${off} day(s)).`,
            { expected, actual: r.dueDate, diffDays: off },
          );
      }
    }

    // Remarks
    for (const seg of otherRemarkSegments(r.remarks)) {
      const instrument = referenceInstrumentIn(seg);
      if (instrument) {
        // The reference tool itself, if it is in the master list (e.g. DC01 "Digimatic Caliper", RL01 "Steel Ruler")
        const tools = rows.filter((t) => t !== r && t.description?.trim().toLowerCase() === instrument.toLowerCase());
        const toolText = tools.length ? ` Reference tool in the master list: ${tools.map((t) => t.eqtId ?? t.importKey).join(", ")}.` : " This tool is not in the master list.";
        add(
          r,
          "REFERENCE_INSTRUMENT_REMARK",
          "WARNING",
          `${label}: remark "${seg}" – calibrated with the ${instrument} and shares its calibration date.${toolText} Confirm to store it in the "Calibrated via" field.`,
          { candidate: instrument, referenceTools: tools.map((t) => t.eqtId ?? t.importKey) },
        );
        for (const t of tools)
          if (t.calibrationDate !== r.calibrationDate)
            add(
              r,
              "REFERENCE_CAL_DATE_DIFFERS",
              "WARNING",
              `${label} is calibrated with ${t.eqtId ?? t.importKey} (${instrument}) but the calibration dates differ: ` +
                `${label} ${formatIsoDate(r.calibrationDate) || "none"}, ${t.eqtId ?? t.importKey} ${formatIsoDate(t.calibrationDate) || "none"}.`,
              { referenceTool: t.eqtId ?? t.importKey },
            );
      } else if (/emergency\s+use/i.test(seg)) {
        add(
          r,
          "UNRECOGNISED_REMARK",
          "WARNING",
          `${label}: remark "${seg}" is not a standard status. Imported with status "Engineering Use Only" (assumed) – confirm, or change the status after import.`,
          { segment: seg, assumedStatus: "ENGINEERING_USE_ONLY" },
        );
      } else {
        add(r, "UNRECOGNISED_REMARK", "INFO", `${label}: remark "${seg}" is not a known ISO-scope or status phrase. Kept as text only.`, { segment: seg });
      }
    }

    // Unusual characters (outside printable Latin-1), e.g. "memmerͰ"
    for (const [field, value] of [
      ["Eqt ID", r.eqtIdRaw],
      ["Manufacturer", r.manufacturer],
      ["Model No.", r.modelNo],
      ["Description", r.description],
      ["Remarks", r.remarks],
    ] as const) {
      const odd = value?.match(/[^\x20-\x7E -ÿ\n]/g);
      if (odd)
        add(r, "UNUSUAL_CHARACTER", "WARNING", `${label}: ${field} "${value}" contains unusual character(s) ${odd.map((c) => `"${c}" (U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")})`).join(", ")}.`, { field });
    }
  }

  return issues;
}
