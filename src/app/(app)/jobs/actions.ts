"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { AttachmentKind, JobStatus } from "@/generated/prisma/enums";
import { writeAudit } from "@/lib/audit";
import { todayMyt } from "@/lib/dates";
import { db } from "@/lib/db";
import { suggestJobNo } from "@/lib/jis/job-no";
import { jobFormSchema } from "@/lib/jis/payload";
import { assertCanEdit, changeStatus, JobConflictError, JobError, loadJob, removeJob, saveJob, unlockJob } from "@/lib/jis/server";
import { requireUser } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { DRAWING_TYPES, IMAGE_TYPES, MAX_UPLOAD_BYTES, statFile } from "@/lib/storage";

/** New JIS: "esd" = ESD form (Test Category ESD, with Appendix B); "general" = all other tests. */
export async function createJobAction(formData: FormData) {
  const me = await requireUser("TECHNICIAN");
  const isEsd = formData.get("form") === "esd";
  const { jobNoPattern } = await getSettings();
  let jobNo: string | null = null;
  if (jobNoPattern) {
    const existing = await db.job.findMany({ where: { jobNo: { not: null } }, select: { jobNo: true } });
    jobNo = suggestJobNo(jobNoPattern, todayMyt(), existing.map((j) => j.jobNo!));
  }
  const job = await db.$transaction(async (tx) => {
    const created = await tx.job.create({
      data: { jobNo, createdById: me.id, testInfo: { create: isEsd ? { testCategory: "ESD" } : {} } },
    });
    await writeAudit(tx, { entityType: "Job", entityId: created.id, action: "CREATE", userId: me.id, changes: [
        { field: "jobNo", old: null, new: jobNo },
        { field: "form", old: null, new: isEsd ? "ESD form" : "General form" },
      ] });
    return created;
  });
  redirect(`/jobs/${job.id}`);
}

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string; conflict?: boolean };

function fail(e: unknown): { ok: false; error: string; conflict?: boolean } {
  if (e instanceof JobConflictError) return { ok: false, error: e.message, conflict: true };
  if (e instanceof JobError) return { ok: false, error: e.message };
  if (e instanceof z.ZodError) return { ok: false, error: `Invalid entry: ${e.issues[0]?.path.join(".")} – ${e.issues[0]?.message}` };
  throw e;
}

export async function saveJobAction(jobId: string, version: number, form: unknown): Promise<ActionResult<{ version: number; fieldErrors: Record<string, string> }>> {
  const me = await requireUser("TECHNICIAN");
  try {
    const parsed = jobFormSchema.parse(form);
    const res = await saveJob(jobId, version, parsed, me);
    return { ok: true, ...res };
  } catch (e) {
    return fail(e);
  }
}

export async function changeStatusAction(jobId: string, to: JobStatus, reason: string): Promise<ActionResult<{ errors: string[] }>> {
  const me = await requireUser("TECHNICIAN");
  try {
    const errors = await changeStatus(jobId, to, reason, me);
    if (!errors.length) revalidatePath(`/jobs/${jobId}`);
    return { ok: true, errors };
  } catch (e) {
    return fail(e);
  }
}

export async function removeJobAction(jobId: string, reason: string): Promise<ActionResult<{ errors: string[] }>> {
  const me = await requireUser("TECHNICIAN");
  try {
    const errors = await removeJob(jobId, reason, me);
    if (!errors.length) {
      revalidatePath("/jobs");
      revalidatePath("/schedule");
    }
    return { ok: true, errors };
  } catch (e) {
    return fail(e);
  }
}

export async function unlockJobAction(jobId: string, reason: string): Promise<ActionResult<{ errors: string[] }>> {
  const me = await requireUser("LAB_MANAGER");
  try {
    const errors = await unlockJob(jobId, reason, me);
    if (!errors.length) revalidatePath(`/jobs/${jobId}`);
    return { ok: true, errors };
  } catch (e) {
    return fail(e);
  }
}

export async function removeInspectionRowAction(jobId: string, rowId: string, reason: string): Promise<ActionResult> {
  const me = await requireUser("TECHNICIAN");
  try {
    const job = await loadJob(jobId);
    if (!job) throw new JobError("JIS not found.");
    assertCanEdit(job, me);
    if (reason.trim().length < 3) return { ok: false, error: "Give a reason for removing the row." };
    const row = job.inspectionRows.find((r) => r.id === rowId);
    if (!row) return { ok: true }; // never saved: nothing to remove
    await db.$transaction(async (tx) => {
      await tx.inspectionRow.update({ where: { id: row.id }, data: { deletedAt: new Date(), deleteReason: reason.trim() } });
      await tx.attachment.updateMany({ where: { inspectionRowId: row.id, deletedAt: null }, data: { deletedAt: new Date(), deleteReason: `Inspection row removed: ${reason.trim()}` } });
      await writeAudit(tx, {
        entityType: "Job",
        entityId: job.id,
        action: "SOFT_DELETE",
        userId: me.id,
        changes: [{ field: `inspectionRows[${row.id}]`, old: { no: row.no, testUnitId: row.testUnitId }, new: "removed" }],
        reason: reason.trim(),
      });
    });
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

const registerSchema = z.object({
  jobId: z.string().min(8).max(40),
  kind: z.enum(["INSPECTION_PHOTO", "ESD_CD_DRAWING", "ESD_AD_DRAWING"]),
  pathname: z.string().max(300),
  previewPathname: z.string().max(300).nullable(),
  originalFilename: z.string().min(1).max(255),
  inspectionRowId: z.string().max(40).nullable(),
});

export interface AttachmentView {
  id: string;
  kind: AttachmentKind;
  originalFilename: string;
  contentType: string;
  inspectionRowId: string | null;
  hasPreview: boolean;
}

export async function registerAttachmentAction(input: unknown): Promise<ActionResult<{ attachment: AttachmentView }>> {
  const me = await requireUser("TECHNICIAN");
  try {
    const a = registerSchema.parse(input);
    const job = await loadJob(a.jobId);
    if (!job) throw new JobError("JIS not found.");
    assertCanEdit(job, me);
    const prefix = `jobs/${job.id}/${a.kind.toLowerCase()}/`;
    if (!a.pathname.startsWith(prefix) || (a.previewPathname && !a.previewPathname.startsWith(prefix))) throw new JobError("Invalid file location.");
    if (a.kind === "INSPECTION_PHOTO" && !job.inspectionRows.some((r) => r.id === a.inspectionRowId)) throw new JobError("Save the inspection row first.");

    const file = await statFile(a.pathname);
    if (!file) throw new JobError("The upload did not arrive. Try again.");
    const allowed = a.kind === "INSPECTION_PHOTO" ? IMAGE_TYPES : DRAWING_TYPES;
    if (!allowed.includes(file.contentType)) throw new JobError(`File type ${file.contentType} is not allowed.`);
    if (file.size > MAX_UPLOAD_BYTES) throw new JobError("File is larger than 10 MB.");
    if (file.contentType === "application/pdf") {
      if (!a.previewPathname) throw new JobError("PDF drawings need a first-page preview.");
      const prev = await statFile(a.previewPathname);
      if (!prev || prev.contentType !== "image/png") throw new JobError("PDF preview missing.");
    }

    const attachment = await db.$transaction(async (tx) => {
      const created = await tx.attachment.create({
        data: {
          kind: a.kind,
          blobPathname: a.pathname,
          previewBlobPathname: file.contentType === "application/pdf" ? a.previewPathname : null,
          originalFilename: a.originalFilename,
          contentType: file.contentType,
          sizeBytes: file.size,
          jobId: job.id,
          inspectionRowId: a.kind === "INSPECTION_PHOTO" ? a.inspectionRowId : null,
          uploadedById: me.id,
        },
      });
      await writeAudit(tx, {
        entityType: "Job",
        entityId: job.id,
        action: "ATTACH",
        userId: me.id,
        changes: [{ field: `attachments[${created.id}]`, old: null, new: { kind: a.kind, filename: a.originalFilename, size: file.size } }],
      });
      return created;
    });
    return {
      ok: true,
      attachment: {
        id: attachment.id,
        kind: attachment.kind,
        originalFilename: attachment.originalFilename,
        contentType: attachment.contentType,
        inspectionRowId: attachment.inspectionRowId,
        hasPreview: !!attachment.previewBlobPathname,
      },
    };
  } catch (e) {
    return fail(e);
  }
}

export async function removeAttachmentAction(attachmentId: string, reason: string): Promise<ActionResult> {
  const me = await requireUser("TECHNICIAN");
  try {
    if (reason.trim().length < 3) return { ok: false, error: "Give a reason for removing the file." };
    const att = await db.attachment.findUnique({ where: { id: attachmentId } });
    if (!att?.jobId || att.deletedAt) return { ok: true };
    const job = await loadJob(att.jobId);
    if (!job) throw new JobError("JIS not found.");
    assertCanEdit(job, me); // files are immutable once the JIS is verified
    await db.$transaction(async (tx) => {
      await tx.attachment.update({ where: { id: att.id }, data: { deletedAt: new Date(), deleteReason: reason.trim() } });
      await tx.testPoint.updateMany({ where: { attachmentId: att.id, deletedAt: null }, data: { deletedAt: new Date(), deleteReason: `Drawing removed: ${reason.trim()}` } });
      await writeAudit(tx, {
        entityType: "Job",
        entityId: job.id,
        action: "SOFT_DELETE",
        userId: me.id,
        changes: [{ field: `attachments[${att.id}]`, old: { kind: att.kind, filename: att.originalFilename }, new: "removed" }],
        reason: reason.trim(),
      });
    });
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
