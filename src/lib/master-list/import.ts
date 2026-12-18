// Server-side master-list import: preview batch → Admin resolves/acknowledges
// every data-quality issue → commit (create/update by Eqt ID, never duplicate).
import type { Prisma } from "@/generated/prisma/client";
import type { AvailabilityMode, EquipmentStatus } from "@/generated/prisma/enums";
import { diffFields, writeAudit } from "@/lib/audit";
import { dbDateToIso, isoToDbDate, todayMyt } from "@/lib/dates";
import { db } from "@/lib/db";
import type { MasterListRow } from "./parse";
import { checkQuality } from "./quality";
import { importedItemsNotInFile, legacyKeys } from "./match";
import { masterListUploadSchema } from "./schema";

export async function createImportBatch(input: unknown, userId: string) {
  const { filename, rows } = masterListUploadSchema.parse(input);
  const issues = checkQuality(rows); // recomputed on the server – the browser's report is not trusted
  return db.$transaction(async (tx) => {
    const batch = await tx.importBatch.create({
      data: {
        filename,
        uploadedById: userId,
        parsedRows: rows as unknown as Prisma.InputJsonValue,
        summary: {
          equipment: rows.filter((r) => r.type === "EQUIPMENT" && !r.parentImportKey).length,
          tools: rows.filter((r) => r.type === "TOOL" && !r.parentImportKey).length,
          subComponents: rows.filter((r) => r.parentImportKey).length,
          issues: issues.length,
        },
      },
    });
    if (issues.length)
      await tx.importIssue.createMany({
        data: issues.map((i) => ({
          batchId: batch.id,
          code: i.code,
          severity: i.severity,
          sheet: i.sheet,
          row: i.row,
          itemKey: i.itemKey,
          eqtId: i.eqtId,
          message: i.message,
          detail: (i.detail ?? undefined) as Prisma.InputJsonValue | undefined,
        })),
      });
    await writeAudit(tx, { entityType: "ImportBatch", entityId: batch.id, action: "IMPORT_PREVIEW", userId, changes: [{ field: "filename", old: null, new: filename }] });
    return batch;
  });
}

/** Default available-hours mode: chambers/ovens run continuously, everything else is a bench tool. */
export function defaultAvailability(row: Pick<MasterListRow, "type" | "description">): AvailabilityMode {
  if (row.type === "EQUIPMENT" && /chamber|oven|ometer/i.test(row.description ?? "")) return "CONTINUOUS_24H";
  return "WORKING_DAYS_8H";
}

export interface CommitSummary {
  created: string[];
  updated: string[];
  unchanged: number;
  notInFile: string[];
  removed?: string[];
}

export class ImportBlockedError extends Error {}

export async function commitImportBatch(batchId: string, userId: string, opts: { removeMissing?: boolean } = {}): Promise<CommitSummary> {
  return db.$transaction(
    async (tx) => {
      const batch = await tx.importBatch.findUniqueOrThrow({ where: { id: batchId }, include: { issues: true } });
      if (batch.status !== "PREVIEW") throw new ImportBlockedError("This import has already been committed or discarded.");
      const open = batch.issues.filter((i) => i.resolution === "OPEN");
      if (open.length) throw new ImportBlockedError(`${open.length} data-quality issue(s) still need to be resolved or acknowledged.`);
      if (batch.issues.some((i) => i.code === "DUPLICATE_EQT_ID"))
        throw new ImportBlockedError("The file contains duplicate Eqt IDs. Correct the master list and upload it again.");

      const rows = batch.parsedRows as unknown as MasterListRow[];
      const calibratedVia = new Map<string, string>();
      for (const i of batch.issues)
        if (i.code === "REFERENCE_INSTRUMENT_REMARK" && i.resolution === "RESOLVED" && i.resolutionValue)
          calibratedVia.set(i.itemKey, i.resolutionValue);

      const existing = await tx.equipment.findMany();
      const byEqtId = new Map(existing.filter((e) => e.eqtId).map((e) => [e.eqtId!.toUpperCase(), e]));
      const byKey = new Map(existing.map((e) => [e.importKey, e]));
      const idByImportKey = new Map<string, string>();
      const seen = new Set<string>();
      const summary: CommitSummary = { created: [], updated: [], unchanged: 0, notInFile: [] };
      const today = todayMyt();

      for (const row of rows) {
        const match =
          (row.eqtId && byEqtId.get(row.eqtId.toUpperCase())) ||
          byKey.get(row.importKey) ||
          legacyKeys(row).map((k) => byKey.get(k)).find(Boolean) ||
          null;

        const parentId = row.parentImportKey ? idByImportKey.get(row.parentImportKey) ?? null : null;
        const data = {
          importKey: row.importKey,
          eqtId: row.eqtId,
          type: row.type,
          parentId,
          sourceSheet: row.sheet,
          sourceRow: row.row,
          sourceNo: row.no,
          manufacturer: row.manufacturer,
          name: row.name,
          modelNo: row.modelNo,
          description: row.description,
          specification: row.specification ?? null,
          calibrationDate: isoToDbDate(row.calibrationDate),
          dueDate: isoToDbDate(row.dueDate),
          intervalYears: row.intervalYears,
          remarks: row.remarks,
          isoScope: row.isoScope,
          status: row.status as EquipmentStatus,
          ...(calibratedVia.has(row.importKey) ? { calibratedVia: calibratedVia.get(row.importKey)! } : {}),
        };
        const label = row.eqtId ?? row.importKey;

        if (!match) {
          const created = await tx.equipment.create({ data: { ...data, availabilityMode: defaultAvailability(row) } });
          idByImportKey.set(row.importKey, created.id);
          seen.add(created.id);
          summary.created.push(label);
          await writeAudit(tx, {
            entityType: "Equipment",
            entityId: created.id,
            action: "CREATE",
            userId,
            changes: diffFields(null, data),
            reason: `Master-list import ${batch.filename}`,
          });
          await tx.equipmentStatusHistory.create({ data: { equipmentId: created.id, status: created.status, fromDate: isoToDbDate(today)! } });
          if (row.calibrationDate || row.dueDate)
            await tx.calibrationRecord.create({
              data: {
                equipmentId: created.id,
                calibrationDate: data.calibrationDate,
                dueDate: data.dueDate,
                intervalYears: data.intervalYears,
                source: "IMPORT",
                importBatchId: batch.id,
                createdById: userId,
              },
            });
          continue;
        }

        idByImportKey.set(row.importKey, match.id);
        seen.add(match.id);
        const changes = diffFields(
          {
            ...match,
            intervalYears: match.intervalYears === null ? null : Number(match.intervalYears),
            calibrationDate: match.calibrationDate,
            dueDate: match.dueDate,
          },
          data,
        );
        if (!changes.length) {
          summary.unchanged++;
          continue;
        }
        await tx.equipment.update({ where: { id: match.id }, data });
        summary.updated.push(label);
        await writeAudit(tx, { entityType: "Equipment", entityId: match.id, action: "UPDATE", userId, changes, reason: `Master-list import ${batch.filename}` });

        if (match.status !== data.status) {
          await tx.equipmentStatusHistory.updateMany({ where: { equipmentId: match.id, toDate: null }, data: { toDate: isoToDbDate(today) } });
          await tx.equipmentStatusHistory.create({ data: { equipmentId: match.id, status: data.status, fromDate: isoToDbDate(today)! } });
        }
        const calChanged =
          dbDateToIso(match.calibrationDate) !== row.calibrationDate ||
          dbDateToIso(match.dueDate) !== row.dueDate ||
          (match.intervalYears === null ? null : Number(match.intervalYears)) !== row.intervalYears;
        if (calChanged)
          await tx.calibrationRecord.create({
            data: {
              equipmentId: match.id,
              calibrationDate: data.calibrationDate,
              dueDate: data.dueDate,
              intervalYears: data.intervalYears,
              source: "IMPORT",
              importBatchId: batch.id,
              createdById: userId,
            },
          });
      }

      if (opts.removeMissing) {
        // Soft delete with reason (ISO 17025: no hard deletes); history and past JIS records are kept.
        summary.removed = [];
        for (const e of importedItemsNotInFile(existing, rows).filter((x) => !seen.has(x.id))) {
          const reason = `Not in master list ${batch.filename}`;
          await tx.equipment.update({ where: { id: e.id }, data: { deletedAt: new Date(), deleteReason: reason } });
          await writeAudit(tx, { entityType: "Equipment", entityId: e.id, action: "SOFT_DELETE", userId, changes: [{ field: "deletedAt", old: null, new: "removed" }], reason });
          seen.add(e.id);
          summary.removed.push(e.eqtId ?? e.importKey);
        }
      }
      summary.notInFile = existing.filter((e) => !seen.has(e.id) && !e.deletedAt).map((e) => e.eqtId ?? e.importKey);

      await tx.importBatch.update({
        where: { id: batch.id },
        data: {
          status: "COMMITTED",
          committedAt: new Date(),
          summary: { ...(batch.summary as Record<string, unknown>), commit: summary } as unknown as Prisma.InputJsonValue,
        },
      });
      await writeAudit(tx, {
        entityType: "ImportBatch",
        entityId: batch.id,
        action: "IMPORT_COMMIT",
        userId,
        changes: [
          { field: "created", old: null, new: summary.created.length },
          { field: "updated", old: null, new: summary.updated.length },
        ],
      });
      return summary;
    },
    { timeout: 120_000, maxWait: 20_000 },
  );
}
