import { describe, expect, it } from "vitest";
import { mytLocalToUtc } from "@/lib/dates";
import { buildSchedule, canReschedule, coversDay, homeWidgets, type ScheduleJobInput } from "@/lib/schedule/model";

const now = mytLocalToUtc("2026-12-15T10:00")!; // today = 15/12/2026 MYT
const t = (s: string) => mytLocalToUtc(s)!;
const ES01 = { id: "es01", label: "ES01", dueDate: "2029-06-04" };
const TS02 = { id: "ts02", label: "TS02", dueDate: "2026-12-20" };

let n = 0;
function job(p: Partial<ScheduleJobInput>): ScheduleJobInput {
  n++;
  return {
    id: `j${n}`,
    jobNo: `J-${n}`,
    status: "REGISTERED",
    clientId: null,
    category: null,
    technicianId: null,
    technicianName: null,
    plannedStart: null,
    plannedEnd: null,
    testStart: null,
    testEnd: null,
    isDemo: false,
    version: 1,
    equipment: [],
    ...p,
  };
}

describe("job state", () => {
  it("Past / Current / Future / Late / no dates", () => {
    const [closed, ended, inTest, today, future, late, none] = buildSchedule(
      [
        job({ status: "CLOSED", plannedStart: t("2026-12-20T09:00"), plannedEnd: t("2026-12-21T17:00") }),
        job({ status: "TEST_COMPLETED", testStart: t("2026-12-10T09:00"), testEnd: t("2026-12-14T17:00") }),
        job({ status: "IN_TEST", plannedStart: t("2026-12-01T09:00"), plannedEnd: t("2026-12-05T17:00"), testStart: t("2026-12-01T09:00") }),
        job({ status: "SAMPLE_RECEIVED", plannedStart: t("2026-12-15T09:00"), plannedEnd: t("2026-12-16T17:00") }),
        job({ plannedStart: t("2026-12-16T09:00"), plannedEnd: t("2026-12-18T17:00") }),
        job({ plannedStart: t("2026-12-10T09:00"), plannedEnd: t("2026-12-12T17:00") }),
        job({}),
      ],
      now,
    );
    expect(closed.state).toBe("PAST");
    expect(ended.state).toBe("PAST");
    expect(inTest.state).toBe("CURRENT");
    expect(today.state).toBe("CURRENT");
    expect(future.state).toBe("FUTURE");
    expect(late.state).toBe("LATE");
    expect(none.state).toBe("UNSCHEDULED");
  });

  it("uses actual START/END when entered, otherwise planned; shows overrun in days", () => {
    const [a, b, running] = buildSchedule(
      [
        job({ status: "TEST_COMPLETED", plannedStart: t("2026-12-01T09:00"), plannedEnd: t("2026-12-03T17:00"), testStart: t("2026-12-02T09:00"), testEnd: t("2026-12-06T12:00") }),
        job({ plannedStart: t("2026-12-20T09:00"), plannedEnd: t("2026-12-22T17:00") }),
        job({ status: "IN_TEST", plannedStart: t("2026-12-08T09:00"), plannedEnd: t("2026-12-12T17:00"), testStart: t("2026-12-08T09:00") }),
      ],
      now,
    );
    expect(a.start).toEqual(t("2026-12-02T09:00"));
    expect(a.end).toEqual(t("2026-12-06T12:00"));
    expect(a.startIsActual && a.endIsActual).toBe(true);
    expect(a.startDelayDays).toBe(1);
    expect(a.overrunDays).toBe(3);
    expect(b.start).toEqual(t("2026-12-20T09:00"));
    expect(b.startIsActual).toBe(false);
    expect(b.overrunDays).toBeNull();
    // still running past its planned end: overrun counted to today, bar extends to now
    expect(running.overrunDays).toBe(3);
    expect(running.end).toEqual(now);
    expect(running.overdue).toBe(true);
  });
});

describe("double-booking", () => {
  it("flags overlapping jobs on the same equipment, both ways", () => {
    const [a, b, c, d] = buildSchedule(
      [
        job({ jobNo: "A", plannedStart: t("2026-12-16T09:00"), plannedEnd: t("2026-12-18T17:00"), equipment: [ES01] }),
        job({ jobNo: "B", plannedStart: t("2026-12-18T09:00"), plannedEnd: t("2026-12-19T17:00"), equipment: [ES01] }),
        job({ jobNo: "C", plannedStart: t("2026-12-16T09:00"), plannedEnd: t("2026-12-18T17:00"), equipment: [TS02] }),
        job({ jobNo: "D", plannedStart: t("2026-12-18T17:00"), plannedEnd: t("2026-12-19T09:00"), equipment: [TS02] }),
      ],
      now,
    );
    expect(a.conflicts.map((x) => x.otherJobNo)).toEqual(["B"]);
    expect(b.conflicts.map((x) => x.otherJobNo)).toEqual(["A"]);
    expect(b.conflicts[0].equipmentLabel).toBe("ES01");
    // back-to-back (end = next start) is not a double-booking
    expect(c.conflicts).toEqual([]);
    expect(d.conflicts).toEqual([]);
  });

  it("ignores cancelled jobs and jobs without dates; uses actual dates when entered", () => {
    const [a, cancelled, nodates, moved] = buildSchedule(
      [
        job({ plannedStart: t("2026-12-16T09:00"), plannedEnd: t("2026-12-18T17:00"), equipment: [ES01] }),
        job({ status: "CANCELLED", plannedStart: t("2026-12-16T09:00"), plannedEnd: t("2026-12-18T17:00"), equipment: [ES01] }),
        job({ equipment: [ES01] }),
        // planned overlaps, but the actual test ran earlier
        job({ status: "TEST_COMPLETED", plannedStart: t("2026-12-17T09:00"), plannedEnd: t("2026-12-17T17:00"), testStart: t("2026-12-14T09:00"), testEnd: t("2026-12-15T09:00"), equipment: [ES01] }),
      ],
      now,
    );
    expect(a.conflicts).toEqual([]);
    expect(cancelled.conflicts).toEqual([]);
    expect(nodates.conflicts).toEqual([]);
    expect(moved.conflicts).toEqual([]);
  });
});

describe("calibration expiry", () => {
  it("flags equipment whose calibration is due before the job ends", () => {
    const [ok, expires, past] = buildSchedule(
      [
        job({ plannedStart: t("2026-12-16T09:00"), plannedEnd: t("2026-12-19T17:00"), equipment: [TS02, ES01] }),
        job({ plannedStart: t("2026-12-18T09:00"), plannedEnd: t("2026-12-22T17:00"), equipment: [TS02, ES01] }),
        job({ status: "CLOSED", plannedStart: t("2026-12-18T09:00"), plannedEnd: t("2026-12-22T17:00"), equipment: [TS02] }),
      ],
      now,
    );
    expect(ok.calibrationExpiry).toEqual([]);
    expect(expires.calibrationExpiry).toEqual([{ equipmentId: "ts02", equipmentLabel: "TS02", dueDate: "2026-12-20" }]);
    expect(past.calibrationExpiry).toEqual([]);
  });
});

describe("home widgets and helpers", () => {
  it("in test today, starting in the next 14 days, overdue", () => {
    const jobs = buildSchedule(
      [
        job({ jobNo: "NOW", status: "IN_TEST", plannedStart: t("2026-12-14T09:00"), plannedEnd: t("2026-12-16T17:00"), testStart: t("2026-12-14T09:00") }),
        job({ jobNo: "SOON", plannedStart: t("2026-12-29T09:00"), plannedEnd: t("2026-12-30T17:00") }),
        job({ jobNo: "LATER", plannedStart: t("2026-12-30T09:00"), plannedEnd: t("2026-12-31T17:00") }),
        job({ jobNo: "LATE", status: "SAMPLE_RECEIVED", plannedStart: t("2026-12-10T09:00"), plannedEnd: t("2026-12-12T17:00") }),
        job({ jobNo: "DONE", status: "TEST_COMPLETED", plannedStart: t("2026-12-10T09:00"), plannedEnd: t("2026-12-12T17:00") }),
      ],
      now,
    );
    const w = homeWidgets(jobs, now);
    expect(w.inTestToday.map((j) => j.jobNo)).toEqual(["NOW"]);
    expect(w.startingSoon.map((j) => j.jobNo)).toEqual(["SOON"]);
    expect(w.overdue.map((j) => j.jobNo)).toEqual(["LATE"]);
  });

  it("only planned, not-started, non-final jobs can be dragged", () => {
    const p = { plannedStart: t("2026-12-16T09:00"), plannedEnd: t("2026-12-17T09:00"), testStart: null };
    expect(canReschedule({ ...p, status: "REGISTERED" })).toBe(true);
    expect(canReschedule({ ...p, status: "VERIFIED" })).toBe(false);
    expect(canReschedule({ ...p, status: "REGISTERED", testStart: t("2026-12-16T09:00") })).toBe(false);
    expect(canReschedule({ ...p, status: "REGISTERED", plannedEnd: null })).toBe(false);
  });

  it("calendar days use MYT dates", () => {
    // 23:30 MYT on 16/12 is 15:30 UTC – still 16/12 in Kuala Lumpur
    const j = { start: t("2026-12-16T23:30"), end: t("2026-12-17T01:00") };
    expect(coversDay(j, "2026-12-15")).toBe(false);
    expect(coversDay(j, "2026-12-16")).toBe(true);
    expect(coversDay(j, "2026-12-17")).toBe(true);
  });
});
