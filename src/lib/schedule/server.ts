import { writeAudit } from "@/lib/audit";
import { dbDateToIso } from "@/lib/dates";
import { db } from "@/lib/db";
import type { CurrentUser } from "@/lib/session";
import { buildSchedule, canReschedule, type ScheduleJobInput } from "./model";

/** All non-deleted jobs with their selected equipment, as schedule input. */
export async function loadScheduleInput(): Promise<ScheduleJobInput[]> {
  const jobs = await db.job.findMany({
    where: { deletedAt: null },
    include: {
      testInfo: { include: { assignedTechnician: { select: { id: true, name: true } } } },
      equipment: { where: { deletedAt: null }, include: { equipment: { select: { id: true, eqtId: true, importKey: true, dueDate: true } } } },
    },
  });
  return jobs.map((j) => ({
    id: j.id,
    jobNo: j.jobNo,
    status: j.status,
    clientId: j.clientId,
    category: j.testInfo?.testCategory ?? null,
    technicianId: j.testInfo?.assignedTechnician?.id ?? null,
    technicianName: j.testInfo?.assignedTechnician?.name ?? null,
    plannedStart: j.testInfo?.plannedStart ?? null,
    plannedEnd: j.testInfo?.plannedEnd ?? null,
    testStart: j.testInfo?.testStart ?? null,
    testEnd: j.testInfo?.testEnd ?? null,
    isDemo: j.isDemo,
    version: j.version,
    equipment: j.equipment.map((e) => ({ id: e.equipment.id, label: e.equipment.eqtId ?? e.equipment.importKey, dueDate: dbDateToIso(e.equipment.dueDate) })),
  }));
}

export async function loadSchedule(now = new Date()) {
  return buildSchedule(await loadScheduleInput(), now);
}

export class RescheduleError extends Error {}

const DAY_MS = 86_400_000;

/** Moves a job's Planned Start and Planned End by whole days (Lab Manager, from the Gantt). */
export async function rescheduleJob(jobId: string, baseVersion: number, deltaDays: number, user: CurrentUser) {
  if (!Number.isInteger(deltaDays) || deltaDays === 0 || Math.abs(deltaDays) > 366) throw new RescheduleError("Invalid move.");
  const job = await db.job.findFirst({ where: { id: jobId, deletedAt: null }, include: { testInfo: true } });
  if (!job || !job.testInfo) throw new RescheduleError("JIS not found.");
  const t = job.testInfo;
  if (!canReschedule({ status: job.status, plannedStart: t.plannedStart, plannedEnd: t.plannedEnd, testStart: t.testStart }))
    throw new RescheduleError("Only jobs with planned dates that have not started can be moved.");
  const plannedStart = new Date(t.plannedStart!.getTime() + deltaDays * DAY_MS);
  const plannedEnd = new Date(t.plannedEnd!.getTime() + deltaDays * DAY_MS);
  await db.$transaction(async (tx) => {
    const bumped = await tx.job.updateMany({ where: { id: job.id, version: baseVersion }, data: { version: { increment: 1 } } });
    if (bumped.count !== 1) throw new RescheduleError("This JIS was changed by someone else. The schedule has been reloaded.");
    await tx.testInfo.update({ where: { jobId: job.id }, data: { plannedStart, plannedEnd } });
    await writeAudit(tx, {
      entityType: "Job",
      entityId: job.id,
      action: "RESCHEDULE",
      userId: user.id,
      changes: [
        { field: "plannedStart", old: t.plannedStart!.toISOString(), new: plannedStart.toISOString() },
        { field: "plannedEnd", old: t.plannedEnd!.toISOString(), new: plannedEnd.toISOString() },
      ],
      reason: `Moved ${deltaDays > 0 ? "+" : ""}${deltaDays} day(s) on the schedule`,
    });
  });
}
