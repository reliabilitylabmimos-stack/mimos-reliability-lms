import { notFound } from "next/navigation";
import { dbDateToIso, formatDateTime, todayMyt } from "@/lib/dates";
import { db } from "@/lib/db";
import { isJobLocked, loadJob, toForm } from "@/lib/jis/server";
import { allowedTransitions, canEditJob } from "@/lib/jis/workflow";
import { hasRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { storageMode } from "@/lib/storage";
import { StorageWarning } from "@/components/storage-warning";
import { JisEditor } from "./jis-editor";

export default async function JobPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const me = await requireUser();
  const { id } = await params;
  const job = await loadJob(id);
  if (!job) notFound();

  const [users, equipment] = await Promise.all([
    db.user.findMany({
      where: { isActive: true, deletedAt: null },
      select: { id: true, name: true, role: true },
      orderBy: { name: "asc" },
    }),
    db.equipment.findMany({
      where: { deletedAt: null },
      orderBy: [{ type: "asc" }, { sourceRow: "asc" }],
      include: { parent: { select: { eqtId: true } } },
    }),
  ]);

  const locked = isJobLocked(job);
  const editable = canEditJob(
    {
      ...job,
      assignedTechnicianId: job.testInfo?.assignedTechnicianId ?? null,
    },
    me,
  );
  const transitions =
    editable || hasRole(me.role, "ENGINEER")
      ? allowedTransitions(job.status, me.role, job.statusBeforeHold)
      : [];

  return (
    <>
      <StorageWarning />
      <JisEditor
        key={job.version}
        jobId={job.id}
        version={job.version}
        form={toForm(job)}
        status={job.status}
        locked={locked}
        editable={editable}
        canUnlock={locked && hasRole(me.role, "LAB_MANAGER")}
        transitions={transitions}
        verifiedText={
          job.verifiedAt
            ? `Verified by ${job.verifiedBy?.name} on ${formatDateTime(job.verifiedAt)}`
            : null
        }
        attachments={job.attachments.map((a) => ({
          id: a.id,
          kind: a.kind,
          originalFilename: a.originalFilename,
          contentType: a.contentType,
          inspectionRowId: a.inspectionRowId,
          hasPreview: !!a.previewBlobPathname,
        }))}
        users={users}
        engineers={users.filter((u) => hasRole(u.role, "ENGINEER"))}
        equipmentOptions={equipment.map((e) => ({
          id: e.id,
          eqtId: e.eqtId,
          type: e.type,
          description: (e.description ?? "")
            .split("\n")[0]
            .replace(/:$/, "")
            .trim(),
          modelNo: e.modelNo,
          status: e.status,
          isoScope: e.isoScope,
          calibrationDate: dbDateToIso(e.calibrationDate),
          dueDate: dbDateToIso(e.dueDate),
          parentEqtId: e.parent?.eqtId ?? null,
        }))}
        meId={me.id}
        today={todayMyt()}
        storageMode={storageMode()}
      />
    </>
  );
}
