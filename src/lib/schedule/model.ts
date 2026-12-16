// Schedule rules (pure): job state, effective dates, planned vs actual,
// double-booking and calibration-expiry flags, home-page widgets.
// Actual Test START/END are used when entered, otherwise Planned dates.
import type { JobStatus, TestCategory } from "@/generated/prisma/enums";
import { addDays, diffDays, toMytIsoDate, type IsoDate } from "@/lib/dates";

export interface ScheduleEquipment {
  id: string;
  label: string; // Eqt ID (or import key)
  dueDate: IsoDate | null; // current calibration due date
}

export interface ScheduleJobInput {
  id: string;
  jobNo: string | null;
  status: JobStatus;
  clientId: string | null;
  category: TestCategory | null;
  technicianId: string | null;
  technicianName: string | null;
  plannedStart: Date | null;
  plannedEnd: Date | null;
  testStart: Date | null;
  testEnd: Date | null;
  isDemo: boolean;
  version: number;
  equipment: ScheduleEquipment[];
}

export type JobState = "PAST" | "CURRENT" | "FUTURE" | "LATE" | "UNSCHEDULED" | "CANCELLED";

export const JOB_STATE_LABEL: Record<JobState, string> = {
  PAST: "Past",
  CURRENT: "Current",
  FUTURE: "Future",
  LATE: "Late (planned dates passed, not started)",
  UNSCHEDULED: "No dates",
  CANCELLED: "Cancelled",
};

export interface Conflict {
  equipmentId: string;
  equipmentLabel: string;
  otherJobId: string;
  otherJobNo: string | null;
}

export interface CalibrationExpiry {
  equipmentId: string;
  equipmentLabel: string;
  dueDate: IsoDate;
}

export interface ScheduleJob extends ScheduleJobInput {
  /** Effective bar start/end (actual when entered, else planned). Null when the job has no dates. */
  start: Date | null;
  end: Date | null;
  startIsActual: boolean;
  endIsActual: boolean;
  state: JobState;
  /** Actual start date − planned start date, in days (positive = started late). */
  startDelayDays: number | null;
  /** Actual (or, while in test, today's) end date − planned end date, in days; > 0 = overrun. */
  overrunDays: number | null;
  /** Past Planned End and not completed. */
  overdue: boolean;
  conflicts: Conflict[];
  calibrationExpiry: CalibrationExpiry[];
}

const DONE: JobStatus[] = ["TEST_COMPLETED", "VERIFIED", "CLOSED", "CANCELLED"];

/** Jobs that can be dragged on the Gantt: planned dates only, not started, not final. */
export function canReschedule(j: Pick<ScheduleJobInput, "status" | "plannedStart" | "plannedEnd" | "testStart">): boolean {
  return !!j.plannedStart && !!j.plannedEnd && !j.testStart && !["TEST_COMPLETED", "VERIFIED", "CLOSED", "CANCELLED"].includes(j.status);
}

function effective(j: ScheduleJobInput, now: Date) {
  const start = j.testStart ?? j.plannedStart;
  let end = j.testEnd ?? j.plannedEnd;
  // Running test without an END: the equipment stays busy until now at least.
  if (j.testStart && !j.testEnd && j.status === "IN_TEST") end = new Date(Math.max((end ?? j.testStart).getTime(), now.getTime()));
  if (start && !end) end = start;
  if (start && end && end < start) end = start;
  return { start, end, startIsActual: !!j.testStart, endIsActual: !!j.testEnd };
}

export function jobState(j: ScheduleJobInput, start: Date | null, end: Date | null, today: IsoDate): JobState {
  if (j.status === "CANCELLED") return "CANCELLED";
  if (j.status === "VERIFIED" || j.status === "CLOSED") return "PAST";
  if (j.testEnd && toMytIsoDate(j.testEnd) < today) return "PAST";
  if (j.status === "IN_TEST") return "CURRENT";
  if (start && end && toMytIsoDate(start) <= today && today <= toMytIsoDate(end)) return "CURRENT";
  if (j.plannedStart && toMytIsoDate(j.plannedStart) > today) return "FUTURE";
  if (!start) return "UNSCHEDULED";
  return j.status === "TEST_COMPLETED" ? "PAST" : "LATE";
}

export function buildSchedule(input: ScheduleJobInput[], now: Date): ScheduleJob[] {
  const today = toMytIsoDate(now);
  const jobs: ScheduleJob[] = input.map((j) => {
    const e = effective(j, now);
    const state = jobState(j, e.start, e.end, today);
    const startDelayDays = j.testStart && j.plannedStart ? diffDays(toMytIsoDate(j.plannedStart), toMytIsoDate(j.testStart)) : null;
    const actualEnd = j.testEnd ? toMytIsoDate(j.testEnd) : j.testStart && j.status === "IN_TEST" ? today : null;
    const overrunDays = actualEnd && j.plannedEnd ? diffDays(toMytIsoDate(j.plannedEnd), actualEnd) : null;
    const overdue = !!j.plannedEnd && j.plannedEnd < now && !DONE.includes(j.status);
    return { ...j, ...e, state, startDelayDays, overrunDays, overdue, conflicts: [], calibrationExpiry: [] };
  });

  // Double-booking: same equipment, overlapping effective intervals (cancelled jobs ignored).
  const byEquipment = new Map<string, ScheduleJob[]>();
  for (const j of jobs) {
    if (j.state === "CANCELLED" || !j.start || !j.end) continue;
    for (const e of j.equipment) byEquipment.set(e.id, [...(byEquipment.get(e.id) ?? []), j]);
  }
  for (const [equipmentId, list] of byEquipment) {
    for (let a = 0; a < list.length; a++)
      for (let b = a + 1; b < list.length; b++) {
        const x = list[a];
        const y = list[b];
        // Zero-length jobs (start = end) still count as occupying that instant.
        const overlap = (x.start! < y.end! && y.start! < x.end!) || x.start!.getTime() === y.start!.getTime();
        if (!overlap) continue;
        const label = x.equipment.find((e) => e.id === equipmentId)!.label;
        x.conflicts.push({ equipmentId, equipmentLabel: label, otherJobId: y.id, otherJobNo: y.jobNo });
        y.conflicts.push({ equipmentId, equipmentLabel: label, otherJobId: x.id, otherJobNo: x.jobNo });
      }
  }

  // Calibration expires before the job ends (not checked for past/cancelled jobs).
  for (const j of jobs) {
    if (j.state === "PAST" || j.state === "CANCELLED" || !j.end) continue;
    const endDate = toMytIsoDate(j.end);
    for (const e of j.equipment) if (e.dueDate && e.dueDate < endDate) j.calibrationExpiry.push({ equipmentId: e.id, equipmentLabel: e.label, dueDate: e.dueDate });
  }
  return jobs;
}

export interface HomeWidgets {
  inTestToday: ScheduleJob[];
  startingSoon: ScheduleJob[];
  overdue: ScheduleJob[];
}

/** Jobs in test today; jobs starting in the next 14 days; overdue jobs. */
export function homeWidgets(jobs: ScheduleJob[], now: Date): HomeWidgets {
  const today = toMytIsoDate(now);
  const horizon = addDays(today, 14);
  const byStart = (a: ScheduleJob, b: ScheduleJob) => (a.start?.getTime() ?? 0) - (b.start?.getTime() ?? 0);
  return {
    inTestToday: jobs.filter((j) => j.state === "CURRENT").sort(byStart),
    startingSoon: jobs
      .filter((j) => j.state === "FUTURE" && j.plannedStart && toMytIsoDate(j.plannedStart) <= horizon)
      .sort(byStart),
    overdue: jobs.filter((j) => j.overdue).sort((a, b) => a.plannedEnd!.getTime() - b.plannedEnd!.getTime()),
  };
}

/** Does the job's effective interval touch the MYT calendar day `day`? */
export function coversDay(j: Pick<ScheduleJob, "start" | "end">, day: IsoDate): boolean {
  if (!j.start || !j.end) return false;
  return toMytIsoDate(j.start) <= day && day <= toMytIsoDate(j.end);
}
