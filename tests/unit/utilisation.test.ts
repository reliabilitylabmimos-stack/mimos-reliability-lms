import { describe, expect, it } from "vitest";
import { mytLocalToUtc } from "@/lib/dates";
import { computeUtilisation, dayAvailability, hoursInPeriod, periodFor, type UtilEquipment, type UtilJob } from "@/lib/utilisation/calc";

const t = (s: string) => mytLocalToUtc(s)!;
const now = t("2026-12-15T10:00");

const bench: UtilEquipment = {
  id: "dc01",
  label: "DC01",
  description: "Digimatic caliper",
  type: "TOOL",
  availabilityMode: "WORKING_DAYS_8H",
  hoursPerDay: null,
  statusHistory: [{ status: "ACTIVE", from: "2026-01-01" }],
  calibrations: [{ calibrationDate: "2025-12-01", dueDate: "2026-12-01" }],
};
const chamber: UtilEquipment = {
  id: "ts01",
  label: "TS01",
  description: "Thermal shock chamber",
  type: "EQUIPMENT",
  availabilityMode: "CONTINUOUS_24H",
  hoursPerDay: null,
  statusHistory: [],
  calibrations: [{ calibrationDate: "2025-06-01", dueDate: "2027-06-01" }],
};

function job(p: Partial<UtilJob>): UtilJob {
  return {
    id: "j",
    jobNo: "J",
    status: "CLOSED",
    clientId: "C1",
    category: "CLIMATIC",
    submissionDate: null,
    createdDate: "2026-03-01",
    closedAt: null,
    testStart: null,
    testEnd: null,
    equipmentIds: [],
    ...p,
  };
}

describe("hand-calculated demo job", () => {
  // Job: Test START 02/03/2026 09:00, Test END 04/03/2026 17:00 (MYT) on TS01 and DC01.
  //   Used hours = 2 days × 24 h + 8 h = 56 h per item.
  // March 2026: 31 days, 22 weekdays (1 March is a Sunday).
  //   TS01 (24 h/day, continuous): available = 31 × 24 = 744 h → 56 / 744 = 7.5 %
  //   DC01 (8 h × working days), with a public holiday on Tue 03/03: 21 × 8 = 168 h → 56 / 168 = 33.3 %
  const j = job({ testStart: t("2026-03-02T09:00"), testEnd: t("2026-03-04T17:00"), equipmentIds: ["ts01", "dc01"], submissionDate: "2026-02-27", closedAt: t("2026-03-10T12:00") });
  const r = computeUtilisation([chamber, bench], [j], ["2026-03-03"], periodFor(2026, 3), now);
  const ts = r.perEquipment.find((e) => e.id === "ts01")!;
  const dc = r.perEquipment.find((e) => e.id === "dc01")!;

  it("used hours = actual END − START", () => {
    expect(ts.usedHours).toBe(56);
    expect(dc.usedHours).toBe(56);
  });
  it("available hours and utilisation %", () => {
    expect(ts.availableHours).toBe(744);
    expect(ts.utilisation).toBe(7.5);
    expect(dc.availableHours).toBe(168);
    expect(dc.utilisation).toBe(33.3);
  });
  it("KPIs: jobs, completed, turnaround (submission → closed), overall % over test equipment", () => {
    expect(r.kpis.totalJobs).toBe(0); // submitted in February
    expect(r.kpis.jobsCompleted).toBe(1);
    expect(r.kpis.avgTurnaroundDays).toBe(11); // 27/02 → 10/03
    expect(r.kpis.overallUtilisation).toBe(7.5);
    expect(computeUtilisation([chamber, bench], [j], [], periodFor(2026, 2), now).kpis.totalJobs).toBe(1);
  });
  it("monthly trend, category and client totals count each job once (56 h, not 2 × 56 h)", () => {
    const year = computeUtilisation([chamber, bench], [j], ["2026-03-03"], periodFor(2026, null), now);
    expect(year.monthly).toHaveLength(12);
    expect(year.monthly.find((m) => m.month === "2026-03")!.usedHours).toBe(56);
    expect(year.byCategory).toEqual([{ name: "CLIMATIC", hours: 56 }]);
    expect(year.byClient).toEqual([{ name: "C1", hours: 56 }]);
  });
});

describe("rules", () => {
  it("planned dates never count as used hours", () => {
    const r = computeUtilisation([chamber], [job({ testStart: null, testEnd: null, equipmentIds: ["ts01"] })], [], periodFor(2026, 3), now);
    expect(r.perEquipment[0].usedHours).toBe(0);
    expect(r.perEquipment[0].jobs).toBe(0);
  });

  it("a job crossing the period boundary is clipped (MYT midnight)", () => {
    expect(hoursInPeriod(t("2026-03-31T20:00"), t("2026-04-01T06:00"), periodFor(2026, 3), now)).toBe(4);
    expect(hoursInPeriod(t("2026-03-31T20:00"), t("2026-04-01T06:00"), periodFor(2026, 4), now)).toBe(6);
  });

  it("available hours stop at today", () => {
    const r = computeUtilisation([chamber], [], [], periodFor(2026, 12), now);
    expect(r.perEquipment[0].availableHours).toBe(15 * 24);
    expect(computeUtilisation([chamber], [], [], periodFor(2027, 1), now).perEquipment[0].utilisation).toBeNull();
  });

  it("out-of-service days and calibration-overdue days are unavailable", () => {
    const eq: UtilEquipment = {
      ...chamber,
      statusHistory: [
        { status: "ACTIVE", from: "2026-01-01" },
        { status: "UNDER_MAINTENANCE", from: "2026-03-10" },
        { status: "ACTIVE", from: "2026-03-12" },
      ],
      calibrations: [
        { calibrationDate: "2025-03-20", dueDate: "2026-03-20" },
        { calibrationDate: "2026-03-25", dueDate: "2027-03-25" },
      ],
    };
    expect(dayAvailability(eq, "2026-03-09", new Set()).unavailable).toBeNull();
    expect(dayAvailability(eq, "2026-03-10", new Set()).unavailable).toBe("OUT_OF_SERVICE");
    expect(dayAvailability(eq, "2026-03-11", new Set()).unavailable).toBe("OUT_OF_SERVICE");
    expect(dayAvailability(eq, "2026-03-12", new Set()).unavailable).toBeNull();
    expect(dayAvailability(eq, "2026-03-20", new Set()).unavailable).toBeNull(); // due date itself is still valid
    expect(dayAvailability(eq, "2026-03-21", new Set()).unavailable).toBe("CALIBRATION_OVERDUE");
    expect(dayAvailability(eq, "2026-03-24", new Set()).unavailable).toBe("CALIBRATION_OVERDUE");
    expect(dayAvailability(eq, "2026-03-25", new Set()).unavailable).toBeNull();
    const r = computeUtilisation([eq], [], [], periodFor(2026, 3), now);
    expect(r.perEquipment[0].unavailableHours).toBe((2 + 4) * 24);
    expect(r.perEquipment[0].availableHours).toBe((31 - 6) * 24);
  });

  it("engineering-use / no-calibration items are never calibration-overdue; hoursPerDay overrides the default", () => {
    const eq: UtilEquipment = { ...bench, hoursPerDay: 10, statusHistory: [{ status: "ENGINEERING_USE_ONLY", from: "2026-01-01" }], calibrations: [{ calibrationDate: "2020-01-01", dueDate: "2021-01-01" }] };
    expect(dayAvailability(eq, "2026-03-02", new Set())).toEqual({ hours: 10, unavailable: null });
    expect(dayAvailability(eq, "2026-03-01", new Set())).toEqual({ hours: 0, unavailable: null }); // Sunday
  });

  it("cancelled jobs are excluded from job counts", () => {
    const r = computeUtilisation([], [job({ status: "CANCELLED", submissionDate: "2026-03-05" }), job({ status: "REGISTERED", submissionDate: "2026-03-05" })], [], periodFor(2026, 3), now);
    expect(r.kpis.totalJobs).toBe(1);
  });
});
