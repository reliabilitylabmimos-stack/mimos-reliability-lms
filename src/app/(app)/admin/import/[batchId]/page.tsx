import Link from "next/link";
import { notFound } from "next/navigation";
import { CalibrationBadge } from "@/components/calibration-badge";
import { Alert, Badge, Card, CardTitle, Table, Td, Th } from "@/components/ui";
import { calibrationStatus } from "@/lib/calibration/status";
import { formatDateTime, formatIsoDate, todayMyt } from "@/lib/dates";
import { db } from "@/lib/db";
import type { MasterListRow } from "@/lib/master-list/parse";
import { importedItemsNotInFile } from "@/lib/master-list/match";
import { ISSUE_TITLE, type IssueCode } from "@/lib/master-list/quality";
import { requireUser } from "@/lib/session";
import { BatchActions, IssueGroupActions, IssueRow } from "./issue-controls";

function raw(v: unknown) {
  if (v === null || v === undefined) return "";
  return typeof v === "number" ? String(v) : `"${String(v)}"`;
}

export default async function ImportBatchPage({ params }: { params: Promise<{ batchId: string }> }) {
  await requireUser("ADMIN");
  const { batchId } = await params;
  const batch = await db.importBatch.findUnique({
    where: { id: batchId },
    include: { uploadedBy: { select: { name: true } }, issues: { include: { resolvedBy: { select: { name: true } } }, orderBy: [{ sheet: "asc" }, { row: "asc" }] } },
  });
  if (!batch) notFound();

  const rows = batch.parsedRows as unknown as MasterListRow[];
  const summary = (batch.summary ?? {}) as { equipment?: number; tools?: number; subComponents?: number; commit?: { created: string[]; updated: string[]; unchanged: number; notInFile: string[]; removed?: string[] } };
  const openCount = batch.issues.filter((i) => i.resolution === "OPEN").length;
  const groups = new Map<string, typeof batch.issues>();
  for (const i of batch.issues) groups.set(i.code, [...(groups.get(i.code) ?? []), i]);
  const today = todayMyt();
  const editable = batch.status === "PREVIEW";
  const missing = editable
    ? importedItemsNotInFile(await db.equipment.findMany({ select: { id: true, eqtId: true, importKey: true, sourceSheet: true, deletedAt: true } }), rows).map(
        (e) => e.eqtId ?? e.importKey,
      )
    : [];

  return (
    <div className="space-y-6">
      <Link href="/admin/import" className="text-sm text-primary">
        ← All imports
      </Link>
      <Card>
        <CardTitle>
          {batch.filename} <Badge tone={batch.status === "COMMITTED" ? "green" : batch.status === "PREVIEW" ? "amber" : "gray"}>{batch.status}</Badge>
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Uploaded {formatDateTime(batch.createdAt)} by {batch.uploadedBy.name}. Read: {summary.equipment} equipment, {summary.tools} tools,{" "}
          {summary.subComponents} sub-component(s). Data-quality flags: {batch.issues.length} ({openCount} open).
        </p>
        {summary.commit && (
          <Alert tone="success" className="mt-3">
            Committed {formatDateTime(batch.committedAt)}: {summary.commit.created.length} created, {summary.commit.updated.length} updated,{" "}
            {summary.commit.unchanged} unchanged.
            {(summary.commit.removed?.length ?? 0) > 0 && <> Removed (not in this file): {summary.commit.removed!.join(", ")}.</>}
            {summary.commit.notInFile.length > 0 && <> In the LMS but not in this file (left unchanged): {summary.commit.notInFile.join(", ")}.</>}
          </Alert>
        )}
        {editable && <BatchActions batchId={batch.id} openCount={openCount} missing={missing} />}
      </Card>

      <Card>
        <CardTitle>Import Data-Quality Report</CardTitle>
        <p className="mb-4 text-sm text-muted-foreground">
          Nothing is fixed automatically. Correct problems in the master list and upload it again, or acknowledge each flag to import the value as it
          is. For reference-instrument remarks, confirm the instrument to store it in the separate &quot;Calibrated via&quot; field.
        </p>
        {batch.issues.length === 0 && <p className="text-sm">No issues found.</p>}
        <div className="space-y-6">
          {[...groups.entries()].map(([code, issues]) => (
            <section key={code}>
              <div className="mb-2 flex flex-wrap items-center gap-3">
                <h3 className="font-semibold">
                  {ISSUE_TITLE[code as IssueCode] ?? code} <span className="font-normal text-muted-foreground">({issues.length})</span>
                </h3>
                {editable && issues.some((i) => i.resolution === "OPEN") && code !== "REFERENCE_INSTRUMENT_REMARK" && (
                  <IssueGroupActions batchId={batch.id} code={code} />
                )}
              </div>
              <Table>
                <thead>
                  <tr>
                    <Th>Sheet / row</Th>
                    <Th>Severity</Th>
                    <Th>Issue</Th>
                    <Th>Resolution</Th>
                  </tr>
                </thead>
                <tbody>
                  {issues.map((i) => (
                    <IssueRow
                      key={i.id}
                      editable={editable}
                      issue={{
                        id: i.id,
                        code: i.code,
                        sheet: i.sheet.trim(),
                        row: i.row,
                        severity: i.severity,
                        message: i.message,
                        resolution: i.resolution,
                        resolutionNote: i.resolutionNote,
                        resolutionValue: i.resolutionValue,
                        resolvedBy: i.resolvedBy?.name ?? null,
                        resolvedAt: i.resolvedAt ? formatDateTime(i.resolvedAt) : null,
                        candidate: (i.detail as { candidate?: string } | null)?.candidate ?? null,
                      }}
                    />
                  ))}
                </tbody>
              </Table>
            </section>
          ))}
        </div>
      </Card>

      <Card>
        <CardTitle>Preview ({rows.length} rows)</CardTitle>
        <Table>
          <thead>
            <tr>
              <Th>Sheet / row</Th>
              <Th>Eqt ID</Th>
              <Th>Description</Th>
              <Th>Model No.</Th>
              <Th>Cal. date</Th>
              <Th>Due date</Th>
              <Th>Interval (Y)</Th>
              <Th>Status</Th>
              <Th>ISO scope</Th>
              <Th>Calibration today</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const cal = calibrationStatus({ status: r.status, dueDate: r.dueDate }, today);
              return (
                <tr key={`${r.sheet}-${r.row}`}>
                  <Td className="whitespace-nowrap">
                    {r.sheet.trim()} / {r.row}
                  </Td>
                  <Td className="whitespace-nowrap font-medium">
                    {r.parentImportKey && <span className="text-muted-foreground">↳ </span>}
                    {r.eqtId ?? <Badge tone="red">none</Badge>}
                  </Td>
                  <Td className="whitespace-pre-line">{r.description}</Td>
                  <Td>{r.modelNo}</Td>
                  <Td className="whitespace-nowrap">{r.calibrationDate ? formatIsoDate(r.calibrationDate) : <span className="text-muted-foreground">{raw(r.calibrationDateRaw)}</span>}</Td>
                  <Td className="whitespace-nowrap">{r.dueDate ? formatIsoDate(r.dueDate) : <span className="text-muted-foreground">{raw(r.dueDateRaw)}</span>}</Td>
                  <Td>{r.intervalYears ?? <span className="text-muted-foreground">{raw(r.intervalRaw)}</span>}</Td>
                  <Td className="whitespace-nowrap">{r.status}</Td>
                  <Td className="whitespace-nowrap">{r.isoScope}</Td>
                  <Td>
                    <CalibrationBadge status={cal.status} daysRemaining={cal.daysRemaining} />
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
