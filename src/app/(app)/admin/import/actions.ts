"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { commitImportBatch, createImportBatch, ImportBlockedError, type CommitSummary } from "@/lib/master-list/import";
import { requireUser } from "@/lib/session";

export async function createImportBatchAction(input: unknown): Promise<{ batchId?: string; error?: string }> {
  const me = await requireUser("ADMIN");
  try {
    const batch = await createImportBatch(input, me.id);
    revalidatePath("/admin/import");
    return { batchId: batch.id };
  } catch (e) {
    if (e instanceof z.ZodError) return { error: `The file content is not valid: ${e.issues[0]?.path.join(".")} – ${e.issues[0]?.message}` };
    throw e;
  }
}

async function openPreviewIssue(issueId: string) {
  const issue = await db.importIssue.findUniqueOrThrow({ where: { id: issueId }, include: { batch: { select: { status: true } } } });
  if (issue.batch.status !== "PREVIEW") throw new ImportBlockedError("This import is no longer in preview.");
  return issue;
}

export async function resolveIssueAction(
  issueId: string,
  resolution: "ACKNOWLEDGED" | "RESOLVED" | "OPEN",
  note: string,
  value?: string,
): Promise<{ error?: string }> {
  const me = await requireUser("ADMIN");
  const issue = await openPreviewIssue(issueId);
  if (resolution === "RESOLVED") {
    if (issue.code !== "REFERENCE_INSTRUMENT_REMARK") return { error: "Only reference-instrument remarks can be resolved here. Fix other issues in the master list and upload it again, or acknowledge them." };
    if (!value?.trim()) return { error: "Enter the reference instrument (\"Calibrated via\")." };
  }
  await db.$transaction(async (tx) => {
    await tx.importIssue.update({
      where: { id: issue.id },
      data: {
        resolution,
        resolutionNote: note.trim() || null,
        resolutionValue: resolution === "RESOLVED" ? value!.trim() : null,
        resolvedById: resolution === "OPEN" ? null : me.id,
        resolvedAt: resolution === "OPEN" ? null : new Date(),
      },
    });
    await writeAudit(tx, {
      entityType: "ImportIssue",
      entityId: issue.id,
      action: resolution === "OPEN" ? "REOPEN" : resolution,
      userId: me.id,
      changes: [
        { field: "resolution", old: issue.resolution, new: resolution },
        ...(resolution === "RESOLVED" ? [{ field: "calibratedVia", old: null, new: value!.trim() }] : []),
      ],
      reason: note.trim() || null,
    });
  });
  revalidatePath(`/admin/import/${issue.batchId}`);
  return {};
}

export async function acknowledgeAllAction(batchId: string, code: string, note: string): Promise<{ error?: string }> {
  const me = await requireUser("ADMIN");
  const batch = await db.importBatch.findUniqueOrThrow({ where: { id: batchId } });
  if (batch.status !== "PREVIEW") return { error: "This import is no longer in preview." };
  const open = await db.importIssue.findMany({ where: { batchId, code, resolution: "OPEN" } });
  await db.$transaction(async (tx) => {
    for (const issue of open) {
      await tx.importIssue.update({
        where: { id: issue.id },
        data: { resolution: "ACKNOWLEDGED", resolutionNote: note.trim() || null, resolvedById: me.id, resolvedAt: new Date() },
      });
      await writeAudit(tx, {
        entityType: "ImportIssue",
        entityId: issue.id,
        action: "ACKNOWLEDGED",
        userId: me.id,
        changes: [{ field: "resolution", old: "OPEN", new: "ACKNOWLEDGED" }],
        reason: note.trim() || null,
      });
    }
  });
  revalidatePath(`/admin/import/${batchId}`);
  return {};
}

export async function commitImportAction(batchId: string, removeMissing = false): Promise<{ error?: string; summary?: CommitSummary }> {
  const me = await requireUser("ADMIN");
  try {
    const summary = await commitImportBatch(batchId, me.id, { removeMissing: removeMissing === true });
    revalidatePath(`/admin/import/${batchId}`);
    revalidatePath("/equipment");
    return { summary };
  } catch (e) {
    if (e instanceof ImportBlockedError) return { error: e.message };
    throw e;
  }
}

export async function discardImportAction(batchId: string): Promise<{ error?: string }> {
  const me = await requireUser("ADMIN");
  const batch = await db.importBatch.findUniqueOrThrow({ where: { id: batchId } });
  if (batch.status !== "PREVIEW") return { error: "Only a preview can be discarded." };
  await db.$transaction(async (tx) => {
    await tx.importBatch.update({ where: { id: batchId }, data: { status: "DISCARDED" } });
    await writeAudit(tx, { entityType: "ImportBatch", entityId: batchId, action: "DISCARD", userId: me.id });
  });
  revalidatePath("/admin/import");
  return {};
}
