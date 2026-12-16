// Demo data: at most 15 sample jobs, all flagged isDemo = true, dated relative to
// today, using real equipment from the master list. They show every schedule
// state plus one double-booking, one calibration expiry and overdue jobs.
// No test parameters, criteria, pricing or real customers are invented:
// test name/method/parameters stay empty, clients are "DEMO-CLIENT-n".
import type { JobStatus, TestCategory } from "@/generated/prisma/enums";
import { writeAudit } from "@/lib/audit";
import { calibrationStatus } from "@/lib/calibration/status";
import { addDays, dbDateToIso, isoToDbDate, mytLocalToUtc, todayMyt, type IsoDate } from "@/lib/dates";
import { db } from "@/lib/db";

export const MAX_DEMO_JOBS = 15;

interface DemoSpec {
  no: string;
  status: JobStatus;
  plan: [number, number]; // planned start/end, days from today
  actual?: [number, number | null]; // actual START/END, days from today
  slot: "A" | "B" | "C" | "D" | "ESD" | "EXPIRING";
  category: TestCategory;
  client: number;
  before?: JobStatus; // statusBeforeHold
}

const SPECS: DemoSpec[] = [
  { no: "DEMO-01", status: "CLOSED", plan: [-30, -25], actual: [-30, -25], slot: "A", category: "CLIMATIC", client: 1 },
  { no: "DEMO-02", status: "VERIFIED", plan: [-20, -17], actual: [-20, -16], slot: "ESD", category: "ESD", client: 2 },
  { no: "DEMO-03", status: "TEST_COMPLETED", plan: [-6, -3], actual: [-6, -3], slot: "B", category: "OTHER", client: 3 },
  { no: "DEMO-04", status: "IN_TEST", plan: [-2, 3], actual: [-2, null], slot: "A", category: "CLIMATIC", client: 1 },
  { no: "DEMO-05", status: "IN_TEST", plan: [-10, -2], actual: [-10, null], slot: "C", category: "OTHER", client: 2 },
  // overlaps DEMO-04 on the same equipment → double-booking flag
  { no: "DEMO-06", status: "SAMPLE_RECEIVED", plan: [2, 6], slot: "A", category: "CLIMATIC", client: 3 },
  { no: "DEMO-07", status: "REGISTERED", plan: [5, 9], slot: "ESD", category: "ESD", client: 1 },
  { no: "DEMO-08", status: "REGISTERED", plan: [12, 20], slot: "D", category: "OTHER", client: 2 },
  // ends after the equipment's calibration due date → calibration-expiry flag (dates set from that due date)
  { no: "DEMO-09", status: "DRAFT", plan: [0, 0], slot: "EXPIRING", category: "OTHER", client: 3 },
  { no: "DEMO-10", status: "ON_HOLD", plan: [-1, 4], slot: "B", category: "OTHER", client: 1, before: "SAMPLE_RECEIVED" },
  { no: "DEMO-11", status: "CANCELLED", plan: [7, 8], slot: "C", category: "OTHER", client: 2 },
  // planned dates passed, never started → late / overdue
  { no: "DEMO-12", status: "REGISTERED", plan: [-5, -1], slot: "D", category: "OTHER", client: 3 },
];

const at = (day: IsoDate, time: string) => mytLocalToUtc(`${day}T${time}`)!;

export async function demoJobCount() {
  return db.job.count({ where: { isDemo: true } });
}

/** Picks real equipment for the demo slots. */
async function pickEquipment(today: IsoDate) {
  const items = await db.equipment.findMany({ where: { deletedAt: null, eqtId: { not: null }, type: "EQUIPMENT" }, orderBy: { sourceRow: "asc" } });
  const withStatus = items.map((i) => ({ ...i, cal: calibrationStatus({ status: i.status, dueDate: dbDateToIso(i.dueDate) }, today) }));
  const valid = withStatus.filter((i) => i.cal.status === "VALID" && i.status === "ACTIVE");
  // Active item whose calibration falls due soonest (but not yet overdue): DEMO-09 is planned to end after it.
  const expiring = withStatus
    .filter((i) => i.status === "ACTIVE" && i.cal.daysRemaining !== null && i.cal.daysRemaining >= 2)
    .sort((a, b) => a.cal.daysRemaining! - b.cal.daysRemaining!)[0];
  const esd = valid.find((i) => i.eqtId === "ES01") ?? valid[0];
  const general = valid.filter((i) => i.id !== esd?.id);
  if (general.length < 4 || !esd || !expiring) throw new Error("Not enough valid equipment in the master list to build demo jobs.");
  return { slots: { A: general[0], B: general[1], C: general[2], D: general[3], ESD: esd, EXPIRING: expiring }, expiringDays: expiring.cal.daysRemaining! };
}

export async function createDemoJobs(userId: string): Promise<number> {
  if ((await demoJobCount()) > 0) throw new Error("Demo jobs already exist. Delete them first.");
  const today = todayMyt();
  const eq = await pickEquipment(today);
  const technician = await db.user.findFirst({ where: { role: "TECHNICIAN", isActive: true, deletedAt: null, NOT: { username: { startsWith: "e2e-" } } } });
  const specs = SPECS.slice(0, MAX_DEMO_JOBS);
  await db.$transaction(
    async (tx) => {
      for (const spec of specs) {
        // DEMO-09: planned to run across the equipment's calibration due date.
        const s: DemoSpec = spec.slot === "EXPIRING" ? { ...spec, plan: [Math.max(1, eq.expiringDays - 3), eq.expiringDays + 2] } : spec;
        if (await tx.job.findUnique({ where: { jobNo: s.no } })) throw new Error(`Job No. ${s.no} is already used by a real JIS.`);
        const item = eq.slots[s.slot];
        const job = await tx.job.create({
          data: {
            jobNo: s.no,
            clientId: `DEMO-CLIENT-${s.client}`,
            productDescription: "Demo sample – not a real job",
            quantity: 1,
            submissionDate: isoToDbDate(addDays(today, s.plan[0] - 3)),
            status: s.status,
            statusBeforeHold: s.before ?? null,
            isDemo: true,
            createdById: userId,
            verifiedById: s.status === "VERIFIED" || s.status === "CLOSED" ? userId : null,
            verifiedAt: s.status === "VERIFIED" || s.status === "CLOSED" ? at(addDays(today, (s.actual?.[1] ?? 0) + 1), "10:00") : null,
            lockedAt: s.status === "VERIFIED" || s.status === "CLOSED" ? at(addDays(today, (s.actual?.[1] ?? 0) + 1), "10:00") : null,
            closedAt: s.status === "CLOSED" ? at(addDays(today, (s.actual?.[1] ?? 0) + 2), "10:00") : null,
            testInfo: {
              create: {
                testCategory: s.category,
                plannedStart: at(addDays(today, s.plan[0]), "09:00"),
                plannedEnd: at(addDays(today, s.plan[1]), "17:00"),
                testStart: s.actual ? at(addDays(today, s.actual[0]), "09:00") : null,
                testEnd: s.actual && s.actual[1] !== null ? at(addDays(today, s.actual[1]), "17:00") : null,
                assignedTechnicianId: technician?.id ?? null,
              },
            },
            equipment: {
              create: {
                equipmentId: item.id,
                calibrationDateAtUse: item.calibrationDate,
                dueDateAtUse: item.dueDate,
                notForAccredited: item.status === "ENGINEERING_USE_ONLY",
              },
            },
          },
        });
        await writeAudit(tx, { entityType: "Job", entityId: job.id, action: "CREATE", userId, reason: "Demo data" });
      }
      await writeAudit(tx, { entityType: "DemoData", entityId: "jobs", action: "CREATE", userId, changes: [{ field: "jobs", old: 0, new: specs.length }] });
    },
    { timeout: 60_000 },
  );
  return specs.length;
}

/** Permanently removes every isDemo job and everything attached to it (the one allowed hard delete). */
export async function deleteAllDemoData(userId: string): Promise<number> {
  const jobs = await db.job.findMany({ where: { isDemo: true }, select: { id: true } });
  const ids = jobs.map((j) => j.id);
  if (ids.length === 0) return 0;
  await db.$transaction(
    async (tx) => {
      const atts = await tx.attachment.findMany({ where: { jobId: { in: ids } }, select: { id: true } });
      const attIds = atts.map((a) => a.id);
      await tx.testPoint.deleteMany({ where: { attachmentId: { in: attIds } } });
      await tx.attachment.deleteMany({ where: { id: { in: attIds } } });
      await tx.esdCriteriaResult.deleteMany({ where: { esdPlan: { jobId: { in: ids } } } });
      await tx.esdPlan.deleteMany({ where: { jobId: { in: ids } } });
      await tx.checklistItem.deleteMany({ where: { jobId: { in: ids } } });
      await tx.jobEquipment.deleteMany({ where: { jobId: { in: ids } } });
      await tx.inspectionRow.deleteMany({ where: { jobId: { in: ids } } });
      await tx.testInfo.deleteMany({ where: { jobId: { in: ids } } });
      await tx.auditLog.deleteMany({ where: { entityType: "Job", entityId: { in: ids } } });
      await tx.job.deleteMany({ where: { id: { in: ids } } });
      await writeAudit(tx, { entityType: "DemoData", entityId: "jobs", action: "DELETE_ALL", userId, changes: [{ field: "jobs", old: ids.length, new: 0 }] });
    },
    { timeout: 60_000 },
  );
  return ids.length;
}
