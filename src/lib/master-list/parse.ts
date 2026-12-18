// Parses REL-L4-08 Equipment Master List workbooks.
// Isomorphic (browser + server): the 40+ MB file is parsed in the browser and
// only the normalised rows are sent to the server, then re-validated there.
import * as XLSX from "xlsx";
import { excelSerialToIso, type IsoDate } from "@/lib/dates";

export type ItemType = "EQUIPMENT" | "TOOL";
export type ParsedIsoScope = "ISO_SCOPE" | "NOT_ISO_SCOPE" | "NOT_STATED";
export type ParsedStatus =
  | "ACTIVE"
  | "UNDER_MAINTENANCE"
  | "NOT_IN_USE"
  | "CALIBRATION_IN_PROGRESS"
  | "ENGINEERING_USE_ONLY"
  | "NO_CALIBRATION_REQUIRED";

/** A raw cell value as found in the sheet (number, text or empty). */
export type RawCell = string | number | null;

export interface MasterListRow {
  sheet: string; // sheet name exactly as in the workbook (e.g. "Tool List ")
  row: number; // 1-based Excel row number
  type: ItemType;
  no: string | null;
  eqtIdRaw: string | null; // exactly as in the cell
  eqtId: string | null; // trimmed
  parentImportKey: string | null; // set for sub-components (e.g. load cells under UT01)
  importKey: string;
  manufacturer: string | null;
  name: string | null;
  modelNo: string | null;
  description: string | null;
  specification: string | null; // "Specification" column (2026 list); null in older files
  calibrationDateRaw: RawCell;
  dueDateRaw: RawCell;
  intervalRaw: RawCell;
  calibrationDate: IsoDate | null;
  dueDate: IsoDate | null;
  intervalYears: number | null;
  remarks: string | null;
  isoScope: ParsedIsoScope;
  status: ParsedStatus;
}

export interface ParseResult {
  rows: MasterListRow[];
  /** Problems that stop the file from being read at all (wrong sheet / header). */
  fatal: string[];
}

export const SHEETS: { name: string; type: ItemType; nameHeader: string; keyPrefix: string }[] = [
  { name: "Eqt List", type: "EQUIPMENT", nameHeader: "Equipment", keyPrefix: "EQT" },
  { name: "Tool List", type: "TOOL", nameHeader: "Tools", keyPrefix: "TOOL" },
];

export const HEADER_ROW = 4;
const FIRST_DATA_ROW = 5;
/** Rows read per sheet; the real data ends long before this (file is padded to row 1,048,576). */
export const MAX_ROWS_READ = 1000;

// Required columns in this order. The 2026 list inserts an optional
// "Specification" column (header may continue, e.g. "Specification (Dimension : W x L x H)")
// after "Description"; columns are located by their header text.
const EXPECTED_HEADERS = [
  "No",
  "Eqt ID",
  "Manufacturer",
  null, // "Equipment" or "Tools" – checked per sheet
  "Model No.",
  "Description",
  "Calibration Date",
  "Calibration Due Date",
  "Calibration Interval (Y)",
  "Remarks",
];

/** Text values that mean "no calibration date" – never converted to dates. */
export const NO_DATE_TOKENS = ["", "NA", "N/A", "-", "–", "—"];

export function readWorkbook(data: ArrayBuffer | Uint8Array): XLSX.WorkBook {
  return XLSX.read(data, { type: "array", sheetRows: MAX_ROWS_READ, cellDates: false, cellStyles: false });
}

function clean(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value).replace(/\r\n?/g, "\n");
  return s.trim() === "" ? null : s;
}

function cleanText(value: unknown): string | null {
  const s = clean(value);
  if (s === null) return null;
  // collapse per-line trailing/leading spaces but keep line breaks
  const t = s
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "")
    .join("\n");
  return t === "" ? null : t;
}

function rawCell(value: unknown): RawCell {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return value;
  return String(value);
}

function parseDateCell(value: RawCell): IsoDate | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return excelSerialToIso(value);
  return null; // "NA", "-", blanks and any other text are NOT dates
}

function parseInterval(value: RawCell): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
  if (typeof value === "string" && /^\s*\d+(\.\d+)?\s*$/.test(value)) return Number(value);
  return null;
}

export function parseIsoScope(remarks: string | null): ParsedIsoScope {
  if (!remarks) return "NOT_STATED";
  if (/not\s+iso\s*(17025)?\s*scope/i.test(remarks)) return "NOT_ISO_SCOPE";
  if (/iso\s*17025\s*scope/i.test(remarks)) return "ISO_SCOPE";
  return "NOT_STATED";
}

export function parseStatus(remarks: string | null): ParsedStatus {
  if (!remarks) return "ACTIVE";
  if (/under\s+maintenance/i.test(remarks)) return "UNDER_MAINTENANCE";
  if (/not\s+in\s+use/i.test(remarks)) return "NOT_IN_USE";
  if (/calibration\s+in[-\s]?progress/i.test(remarks)) return "CALIBRATION_IN_PROGRESS";
  // "For engineerng purpose only" (sic) and "For engineering purpose only"
  if (/engineer\w*\s+purpose/i.test(remarks)) return "ENGINEERING_USE_ONLY";
  // "For emergency use on high vibration only" – flagged for Admin (see quality.ts)
  if (/emergency\s+use/i.test(remarks)) return "ENGINEERING_USE_ONLY";
  return "ACTIVE";
}

function findSheetName(wb: XLSX.WorkBook, wanted: string): string | undefined {
  return wb.SheetNames.find((n) => n.trim().toLowerCase() === wanted.toLowerCase());
}

function normaliseHeader(v: unknown): string {
  return String(v ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

export function parseMasterList(wb: XLSX.WorkBook): ParseResult {
  const rows: MasterListRow[] = [];
  const fatal: string[] = [];

  for (const def of SHEETS) {
    const sheetName = findSheetName(wb, def.name);
    if (!sheetName) {
      fatal.push(`Sheet "${def.name}" not found. Sheets in file: ${wb.SheetNames.map((s) => `"${s}"`).join(", ")}`);
      continue;
    }
    const ws = wb.Sheets[sheetName];
    const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      raw: true,
      defval: null,
      blankrows: true,
      range: 0,
    });

    const header = (grid[HEADER_ROW - 1] ?? []).map(normaliseHeader);
    const expected = EXPECTED_HEADERS.map((h) => h ?? def.nameHeader);
    const specCol = header.findIndex((h) => h.startsWith("specification"));
    // Header without the optional Specification column must match the expected order exactly.
    const withoutSpec = specCol >= 0 ? [...header.slice(0, specCol), ...header.slice(specCol + 1)] : header;
    const mismatched = expected.filter((h, i) => withoutSpec[i] !== normaliseHeader(h));
    if (mismatched.length || (specCol >= 0 && specCol !== 6)) {
      fatal.push(
        `Sheet "${sheetName}" row ${HEADER_ROW}: expected headers ${expected.map((h) => `"${h}"`).join(", ")} ` +
          `(optionally "Specification" after "Description"); found ${header.slice(0, 11).map((h) => `"${h}"`).join(", ")}`,
      );
      continue;
    }
    const width = specCol >= 0 ? 11 : 10;

    let lastParentKey: string | null = null;
    for (let r = FIRST_DATA_ROW; r <= grid.length; r++) {
      const cells = (grid[r - 1] ?? []).slice(0, width);
      const blank = cells.length === 0 || cells.every((c) => clean(c) === null);
      if (blank) break; // first fully blank row ends the list

      const spec = specCol >= 0 ? cells[specCol] : null;
      const rest = specCol >= 0 ? [...cells.slice(0, specCol), ...cells.slice(specCol + 1)] : cells;
      const [no, eqtId, manufacturer, name, model, description, calDate, dueDate, interval, remarks] = rest;
      const eqtIdRaw = clean(eqtId);
      const trimmedId = eqtIdRaw?.trim() || null;
      const noText = clean(no)?.trim() ?? null;
      const modelText = cleanText(model);

      // A row with neither "No" nor "Eqt ID" directly under an item is a
      // sub-component of that item (e.g. load cells under UT01).
      const isSubComponent = !noText && !trimmedId && lastParentKey !== null;

      let importKey: string;
      if (trimmedId) importKey = trimmedId;
      else if (isSubComponent) importKey = `${lastParentKey}/${modelText ?? `row${r}`}`;
      else importKey = `${def.keyPrefix}:${modelText ?? `row${r}`}`;

      const remarksText = cleanText(remarks);
      const item: MasterListRow = {
        sheet: sheetName,
        row: r,
        type: def.type,
        no: noText,
        eqtIdRaw,
        eqtId: trimmedId,
        parentImportKey: isSubComponent ? lastParentKey : null,
        importKey,
        manufacturer: cleanText(manufacturer),
        name: cleanText(name),
        modelNo: modelText,
        description: cleanText(description),
        specification: cleanText(spec),
        calibrationDateRaw: rawCell(calDate),
        dueDateRaw: rawCell(dueDate),
        intervalRaw: rawCell(interval),
        calibrationDate: parseDateCell(rawCell(calDate)),
        dueDate: parseDateCell(rawCell(dueDate)),
        intervalYears: parseInterval(rawCell(interval)),
        remarks: remarksText,
        isoScope: parseIsoScope(remarksText),
        status: parseStatus(remarksText),
      };
      rows.push(item);
      if (!isSubComponent) lastParentKey = importKey;
    }
  }

  return { rows, fatal };
}
