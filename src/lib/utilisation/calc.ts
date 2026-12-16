// Utilisation maths (pure).
// Used hours: actual Test END − Test START of each job, per selected item, clipped
// to the period. Planned dates are never used for actual utilisation.
// Available hours per day: CONTINUOUS_24H → hoursPerDay ?? 24 every day;
// WORKING_DAYS_8H → hoursPerDay ?? 8 on Mon–Fri that are not public holidays.
// Days the item was out of service (status history) or overdue for calibration
// (calibration history) are "unavailable": their hours are excluded from available.
// Available hours are counted up to today only (the rest of the period has not happened).
import type { AvailabilityMode, EquipmentStatus, EquipmentType, JobStatus, TestCategory } from "@/generated/prisma/enums";
import { addDays, diffDays, toMytIsoDate, type IsoDate } from "@/lib/dates";

export interface UtilEquipment {
  id: string;
  label: string;
  description: string;
  type: EquipmentType;
  availabilityMode: AvailabilityMode;
  hoursPerDay: number | null;
  /** Status changes; a status applies from its `from` date until the next change. Days before the first record count as available (no history). */
  statusHistory: { status: EquipmentStatus; from: IsoDate }[];
  /** Calibration history; on a day the latest record with calibrationDate ≤ day decides whether it is overdue. */
  calibrations: { calibrationDate: IsoDate | null; dueDate: IsoDate | null }[];
}

export interface UtilJob {
  id: string;
  jobNo: string | null;
  status: JobStatus;
  clientId: string | null;
  category: TestCategory | null;
  submissionDate: IsoDate | null;
  createdDate: IsoDate;
  closedAt: Date | null;
  testStart: Date | null;
  testEnd: Date | null;
  equipmentIds: string[];
}

export interface Period {
  from: IsoDate; // inclusive
  to: IsoDate; // inclusive
}

const OUT_OF_SERVICE: EquipmentStatus[] = ["UNDER_MAINTENANCE", "NOT_IN_USE", "CALIBRATION_IN_PROGRESS"];
const NO_CALIBRATION: EquipmentStatus[] = ["ENGINEERING_USE_ONLY", "NO_CALIBRATION_REQUIRED"];
const COMPLETED: JobStatus[] = ["TEST_COMPLETED", "VERIFIED", "CLOSED"];
const HOUR_MS = 3_600_000;

const mytMidnightMs = (d: IsoDate) => Date.parse(`${d}T00:00:00+08:00`);
const round1 = (n: number) => Math.round(n * 10) / 10;

export function isWorkingDay(day: IsoDate, holidays: Set<IsoDate>): boolean {
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
  return dow !== 0 && dow !== 6 && !holidays.has(day);
}

/** Scheduled hours for one day, and whether the item was unavailable that day (with the reason). */
export function dayAvailability(eq: UtilEquipment, day: IsoDate, holidays: Set<IsoDate>): { hours: number; unavailable: null | "OUT_OF_SERVICE" | "CALIBRATION_OVERDUE" } {
  const hours =
    eq.availabilityMode === "CONTINUOUS_24H" ? (eq.hoursPerDay ?? 24) : isWorkingDay(day, holidays) ? (eq.hoursPerDay ?? 8) : 0;
  const status = latestBefore(eq.statusHistory, (h) => h.from, day)?.status ?? null;
  if (status && OUT_OF_SERVICE.includes(status)) return { hours, unavailable: "OUT_OF_SERVICE" };
  if (!status || !NO_CALIBRATION.includes(status)) {
    const cal = latestBefore(
      eq.calibrations.filter((c) => c.calibrationDate),
      (c) => c.calibrationDate!,
      day,
    );
    if (cal?.dueDate && day > cal.dueDate) return { hours, unavailable: "CALIBRATION_OVERDUE" };
  }
  return { hours, unavailable: null };
}

/** The entry with the latest date ≤ day (later entries win ties). */
function latestBefore<T>(list: T[], date: (t: T) => IsoDate, day: IsoDate): T | undefined {
  let best: T | undefined;
  for (const x of list) if (date(x) <= day && (best === undefined || date(x) >= date(best))) best = x;
  return best;
}

/** Hours of [start, end) inside the MYT calendar period, clipped to `now`. */
export function hoursInPeriod(start: Date, end: Date, period: Period, now: Date): number {
  const from = Math.max(start.getTime(), mytMidnightMs(period.from));
  const to = Math.min(end.getTime(), mytMidnightMs(addDays(period.to, 1)), now.getTime());
  return to > from ? (to - from) / HOUR_MS : 0;
}

export interface EquipmentUtilisation {
  id: string;
  label: string;
  description: string;
  type: EquipmentType;
  usedHours: number;
  availableHours: number;
  unavailableHours: number;
  utilisation: number | null; // %, null when no available hours
  jobs: number;
}

export interface UtilisationResult {
  period: Period;
  perEquipment: EquipmentUtilisation[];
  monthly: { month: string; usedHours: number }[];
  byCategory: { name: string; hours: number }[];
  byClient: { name: string; hours: number }[];
  kpis: { totalJobs: number; jobsCompleted: number; avgTurnaroundDays: number | null; overallUtilisation: number | null };
}

export function computeUtilisation(
  equipment: UtilEquipment[],
  jobs: UtilJob[],
  holidayList: IsoDate[],
  period: Period,
  now: Date,
  categoryLabel: (c: TestCategory | null) => string = (c) => c ?? "Not set",
): UtilisationResult {
  const holidays = new Set(holidayList);
  const today = toMytIsoDate(now);
  const lastDay = period.to < today ? period.to : today;
  const actual = jobs.filter((j) => j.testStart && j.testEnd && j.testEnd > j.testStart);

  const perEquipment: EquipmentUtilisation[] = equipment.map((eq) => {
    let available = 0;
    let unavailable = 0;
    for (let d = period.from; d <= lastDay; d = addDays(d, 1)) {
      const a = dayAvailability(eq, d, holidays);
      if (a.unavailable) unavailable += a.hours;
      else available += a.hours;
    }
    let used = 0;
    let jobCount = 0;
    for (const j of actual) {
      if (!j.equipmentIds.includes(eq.id)) continue;
      const h = hoursInPeriod(j.testStart!, j.testEnd!, period, now);
      if (h > 0) {
        used += h;
        jobCount++;
      }
    }
    return {
      id: eq.id,
      label: eq.label,
      description: eq.description,
      type: eq.type,
      usedHours: round1(used),
      availableHours: round1(available),
      unavailableHours: round1(unavailable),
      utilisation: available > 0 ? round1((used / available) * 100) : null,
      jobs: jobCount,
    };
  });

  // Monthly trend: each month of the period's year(s) touched by the period.
  const monthly: UtilisationResult["monthly"] = [];
  for (let m = period.from.slice(0, 7); m <= period.to.slice(0, 7); m = nextMonth(m)) {
    const mp: Period = { from: `${m}-01`, to: addDays(`${nextMonth(m)}-01`, -1) };
    let h = 0;
    for (const j of actual) h += hoursInPeriod(j.testStart!, j.testEnd!, mp, now);
    monthly.push({ month: m, usedHours: round1(h) });
  }

  // Test hours by test category and by client: each job counts once, however many items it used.
  const cat = new Map<string, number>();
  const client = new Map<string, number>();
  for (const j of actual) {
    const h = hoursInPeriod(j.testStart!, j.testEnd!, period, now);
    if (h <= 0) continue;
    const c = categoryLabel(j.category);
    cat.set(c, (cat.get(c) ?? 0) + h);
    const k = j.clientId || "Not set";
    client.set(k, (client.get(k) ?? 0) + h);
  }
  const ranked = (m: Map<string, number>) =>
    [...m.entries()].map(([name, hours]) => ({ name, hours: round1(hours) })).sort((a, b) => b.hours - a.hours || a.name.localeCompare(b.name));

  // KPIs
  const inPeriod = (d: IsoDate | null) => !!d && d >= period.from && d <= period.to;
  const live = jobs.filter((j) => j.status !== "CANCELLED");
  const totalJobs = live.filter((j) => inPeriod(j.submissionDate ?? j.createdDate)).length;
  const jobsCompleted = live.filter((j) => COMPLETED.includes(j.status) && j.testEnd && inPeriod(toMytIsoDate(j.testEnd))).length;
  const turnaround = live
    .filter((j) => j.closedAt && j.submissionDate && inPeriod(toMytIsoDate(j.closedAt)))
    .map((j) => diffDays(j.submissionDate!, toMytIsoDate(j.closedAt!)));
  const testEquipment = perEquipment.filter((e) => e.type === "EQUIPMENT");
  const sumAvail = testEquipment.reduce((s, e) => s + e.availableHours, 0);
  const sumUsed = testEquipment.reduce((s, e) => s + e.usedHours, 0);

  return {
    period,
    perEquipment,
    monthly,
    byCategory: ranked(cat),
    byClient: ranked(client),
    kpis: {
      totalJobs,
      jobsCompleted,
      avgTurnaroundDays: turnaround.length ? round1(turnaround.reduce((a, b) => a + b, 0) / turnaround.length) : null,
      overallUtilisation: sumAvail > 0 ? round1((sumUsed / sumAvail) * 100) : null,
    },
  };
}

function nextMonth(m: string): string {
  const [y, mo] = m.split("-").map(Number);
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
}

/** Period for a year, or one month of it. */
export function periodFor(year: number, month: number | null): Period {
  if (month === null) return { from: `${year}-01-01`, to: `${year}-12-31` };
  const m = `${year}-${String(month).padStart(2, "0")}`;
  return { from: `${m}-01`, to: addDays(`${nextMonth(m)}-01`, -1) };
}
