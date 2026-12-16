import { calibrationStatus } from "@/lib/calibration/status";
import { dbDateToIso, toMytIsoDate, todayMyt } from "@/lib/dates";
import { db } from "@/lib/db";
import { TEST_CATEGORY_LABEL } from "@/lib/jis/form-text";
import { computeUtilisation, periodFor, type UtilEquipment, type UtilJob } from "./calc";

export async function loadDashboard(year: number, month: number | null, now = new Date()) {
  const [equipment, jobs, holidays] = await Promise.all([
    db.equipment.findMany({
      where: { deletedAt: null },
      orderBy: [{ type: "asc" }, { sourceRow: "asc" }],
      include: {
        statusHistory: { select: { status: true, fromDate: true } },
        calibrationRecords: { where: { deletedAt: null }, select: { calibrationDate: true, dueDate: true } },
      },
    }),
    db.job.findMany({
      where: { deletedAt: null },
      include: { testInfo: true, equipment: { where: { deletedAt: null }, select: { equipmentId: true } } },
    }),
    db.publicHoliday.findMany({ where: { deletedAt: null }, select: { date: true } }),
  ]);

  const utilEquipment: UtilEquipment[] = equipment.map((e) => ({
    id: e.id,
    label: e.eqtId ?? e.importKey,
    description: (e.description ?? "").split("\n")[0].replace(/:$/, "").trim(),
    type: e.type,
    availabilityMode: e.availabilityMode,
    hoursPerDay: e.hoursPerDay === null ? null : Number(e.hoursPerDay),
    statusHistory: e.statusHistory.map((h) => ({ status: h.status, from: dbDateToIso(h.fromDate)! })),
    calibrations: e.calibrationRecords.map((c) => ({ calibrationDate: dbDateToIso(c.calibrationDate), dueDate: dbDateToIso(c.dueDate) })),
  }));
  const utilJobs: UtilJob[] = jobs.map((j) => ({
    id: j.id,
    jobNo: j.jobNo,
    status: j.status,
    clientId: j.clientId,
    category: j.testInfo?.testCategory ?? null,
    submissionDate: dbDateToIso(j.submissionDate),
    createdDate: toMytIsoDate(j.createdAt),
    closedAt: j.closedAt,
    testStart: j.testInfo?.testStart ?? null,
    testEnd: j.testInfo?.testEnd ?? null,
    equipmentIds: j.equipment.map((e) => e.equipmentId),
  }));

  const result = computeUtilisation(
    utilEquipment,
    utilJobs,
    holidays.map((h) => dbDateToIso(h.date)!),
    periodFor(year, month),
    now,
    (c) => (c ? TEST_CATEGORY_LABEL[c] : "Not set"),
  );
  // Current calibration state (KPI tile), not period-based.
  const today = todayMyt(now);
  const overdue = equipment.filter((e) => calibrationStatus({ status: e.status, dueDate: dbDateToIso(e.dueDate) }, today).status === "OVERDUE").map((e) => e.eqtId ?? e.importKey);
  // Monthly trend always covers the whole selected year.
  const trend = month === null ? result.monthly : computeUtilisation(utilEquipment, utilJobs, holidays.map((h) => dbDateToIso(h.date)!), periodFor(year, null), now).monthly;
  return { ...result, monthly: trend, overdue, jobCount: jobs.length };
}

export type DashboardData = Awaited<ReturnType<typeof loadDashboard>>;
