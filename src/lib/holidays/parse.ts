// Reads a list of public holidays from a spreadsheet grid (Excel or CSV,
// first sheet, rows of cells). Pure: used in the browser for the preview and
// again on the server before saving.
import { excelSerialToIso, isIsoDate, type IsoDate } from "@/lib/dates";

export const MAX_HOLIDAY_ROWS = 100;

export type HolidayRow = { date: IsoDate; name: string };
export type HolidayParse = {
  rows: HolidayRow[];
  errors: { row: number; message: string }[];
};

const MONTHS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];

/** A holiday date cell → ISO date. Day comes before month (Malaysian format). */
export function parseHolidayDate(value: unknown): IsoDate | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    if (value < 32874 || value > 73051) return null; // 1990-01-01 … 2099-12-31
    return excelSerialToIso(value);
  }
  if (value instanceof Date && !Number.isNaN(value.getTime()))
    return value.toISOString().slice(0, 10);
  if (typeof value !== "string") return null;
  const s = value.trim();
  let y: number, m: number, d: number;
  let match = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)))
    [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if (
    (match = s.match(/^(\d{1,2})[\s-]+([A-Za-z]{3,9})[\s,-]+(\d{4})$/))
  ) {
    const mi = MONTHS.indexOf(match[2].slice(0, 3).toLowerCase());
    if (mi < 0) return null;
    [d, m, y] = [Number(match[1]), mi + 1, Number(match[3])];
  } else return null;
  const iso = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return isIsoDate(iso) ? iso : null;
}

function cellText(v: unknown): string {
  return v === null || v === undefined ? "" : String(v).trim();
}

/**
 * Finds the "Date" and "Holiday" columns from a header row (if any) and reads
 * every following row. Empty rows are skipped; bad rows are reported, not saved.
 */
export function parseHolidayGrid(grid: unknown[][]): HolidayParse {
  let start = 0;
  let dateCol = 0;
  let nameCol = 1;
  for (let r = 0; r < Math.min(5, grid.length); r++) {
    const cells = (grid[r] ?? []).map((c) => cellText(c).toLowerCase());
    const dc = cells.findIndex((c) => /^(date|tarikh)\b/.test(c));
    if (dc >= 0) {
      dateCol = dc;
      const nc = cells.findIndex(
        (c, i) =>
          i !== dc && /holiday|name|cuti|occasion|description|perayaan/.test(c),
      );
      nameCol = nc >= 0 ? nc : dc + 1;
      start = r + 1;
      break;
    }
  }

  const rows: HolidayRow[] = [];
  const errors: HolidayParse["errors"] = [];
  const seen = new Map<IsoDate, number>();
  for (let r = start; r < grid.length; r++) {
    const line = grid[r] ?? [];
    const rawDate = line[dateCol];
    const name = cellText(line[nameCol]).replace(/\s+/g, " ").slice(0, 100);
    if (!cellText(rawDate) && !name) continue;
    const rowNo = r + 1;
    const date = parseHolidayDate(rawDate);
    if (!date) {
      errors.push({
        row: rowNo,
        message: `Date "${cellText(rawDate)}" not understood – use DD/MM/YYYY.`,
      });
      continue;
    }
    if (!name) {
      errors.push({ row: rowNo, message: "Holiday name is empty." });
      continue;
    }
    if (seen.has(date)) {
      errors.push({
        row: rowNo,
        message: `Same date as row ${seen.get(date)}.`,
      });
      continue;
    }
    seen.set(date, rowNo);
    rows.push({ date, name });
  }
  if (rows.length > MAX_HOLIDAY_ROWS) {
    errors.push({
      row: 0,
      message: `Too many rows (${rows.length}); upload at most ${MAX_HOLIDAY_ROWS} at a time.`,
    });
  }
  return { rows, errors };
}
