// Date helpers. Rule: store UTC, display Asia/Kuala_Lumpur, format DD/MM/YYYY.
// Calendar dates (calibration, holidays) are handled as ISO "YYYY-MM-DD" strings
// in pure logic so no timezone shift can move them by a day.

export const LAB_TIMEZONE = "Asia/Kuala_Lumpur";

export type IsoDate = string; // "YYYY-MM-DD"

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: unknown): value is IsoDate {
  if (typeof value !== "string" || !ISO_DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Today's calendar date in Malaysia (MYT, UTC+8). */
export function todayMyt(now: Date = new Date()): IsoDate {
  return toMytIsoDate(now);
}

/** The MYT calendar date of an instant. */
export function toMytIsoDate(instant: Date): IsoDate {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: LAB_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

/** A Prisma @db.Date value (UTC midnight) as an ISO calendar date. */
export function dbDateToIso(value: Date | null | undefined): IsoDate | null {
  if (!value) return null;
  return value.toISOString().slice(0, 10);
}

/** An ISO calendar date as the Date Prisma expects for a @db.Date column. */
export function isoToDbDate(value: IsoDate | null | undefined): Date | null {
  if (!value) return null;
  return new Date(`${value}T00:00:00.000Z`);
}

/** Excel 1900 date system serial → ISO date (the master list uses serials). */
export function excelSerialToIso(serial: number): IsoDate {
  const ms = Math.round(serial) * 86_400_000 + Date.UTC(1899, 11, 30);
  return new Date(ms).toISOString().slice(0, 10);
}

/** Whole days from a to b (b − a). */
export function diffDays(a: IsoDate, b: IsoDate): number {
  const da = Date.parse(`${a}T00:00:00Z`);
  const dbb = Date.parse(`${b}T00:00:00Z`);
  return Math.round((dbb - da) / 86_400_000);
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Same calendar date N years later (the convention used in REL-L4-08:
 * 12/10/2026 + 1 year = 12/10/2027). 29 Feb rolls to 28 Feb in non-leap years.
 * Fractional years are converted to whole months.
 */
export function addYears(date: IsoDate, years: number): IsoDate {
  const [y, m, d] = date.split("-").map(Number);
  const totalMonths = (m - 1) + Math.round(years * 12);
  const ty = y + Math.floor(totalMonths / 12);
  const tm = ((totalMonths % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  const out = new Date(Date.UTC(ty, tm, Math.min(d, lastDay)));
  return out.toISOString().slice(0, 10);
}

/** DD/MM/YYYY for an ISO calendar date. */
export function formatIsoDate(value: IsoDate | null | undefined): string {
  if (!value) return "";
  const [y, m, d] = value.split("-");
  return `${d}/${m}/${y}`;
}

/** DD/MM/YYYY for an instant, in MYT. */
export function formatDate(value: Date | null | undefined): string {
  if (!value) return "";
  return formatIsoDate(toMytIsoDate(value));
}

/** DD/MM/YYYY HH:mm (24 h) for an instant, in MYT. */
export function formatDateTime(value: Date | null | undefined): string {
  if (!value) return "";
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: LAB_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(value);
  return `${formatDate(value)} ${time}`;
}

/** "YYYY-MM-DDTHH:mm" typed in MYT (datetime-local input) → UTC instant. */
export function mytLocalToUtc(value: string | null | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const d = new Date(`${value}:00+08:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** UTC instant → "YYYY-MM-DDTHH:mm" in MYT (for datetime-local inputs). */
export function utcToMytLocal(value: Date | null | undefined): string | null {
  if (!value) return null;
  // MYT has no daylight saving: fixed UTC+8
  return new Date(value.getTime() + 8 * 3_600_000).toISOString().slice(0, 16);
}

/** DD/MM/YYYY for a @db.Date column value. */
export function formatDbDate(value: Date | null | undefined): string {
  return formatIsoDate(dbDateToIso(value));
}
