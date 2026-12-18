"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert, Badge, Button, Input, Td } from "@/components/ui";
import { acknowledgeAllAction, commitImportAction, discardImportAction, resolveIssueAction } from "../actions";

interface IssueView {
  id: string;
  code: string;
  sheet: string;
  row: number;
  severity: string;
  message: string;
  resolution: string;
  resolutionNote: string | null;
  resolutionValue: string | null;
  resolvedBy: string | null;
  resolvedAt: string | null;
  candidate: string | null;
}

const SEVERITY_TONE = { ERROR: "red", WARNING: "amber", INFO: "blue" } as const;

export function IssueRow({ issue, editable }: { issue: IssueView; editable: boolean }) {
  const [note, setNote] = useState("");
  const [value, setValue] = useState(issue.candidate ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (resolution: "ACKNOWLEDGED" | "RESOLVED" | "OPEN") =>
    start(async () => {
      const res = await resolveIssueAction(issue.id, resolution, note, value);
      setError(res.error ?? null);
    });
  const isRef = issue.code === "REFERENCE_INSTRUMENT_REMARK";

  return (
    <tr>
      <Td className="whitespace-nowrap">
        {issue.sheet} / {issue.row}
      </Td>
      <Td>
        <Badge tone={SEVERITY_TONE[issue.severity as keyof typeof SEVERITY_TONE] ?? "gray"}>{issue.severity}</Badge>
      </Td>
      <Td className="min-w-64">{issue.message}</Td>
      <Td className="min-w-72">
        {issue.resolution === "OPEN" ? (
          editable ? (
            <div className="space-y-2">
              {isRef && (
                <Input aria-label="Calibrated via" placeholder="Calibrated via (instrument)" value={value} onChange={(e) => setValue(e.target.value)} />
              )}
              <Input aria-label="Note" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
              <div className="flex flex-wrap gap-2">
                {isRef && (
                  <Button size="sm" disabled={pending} onClick={() => run("RESOLVED")}>
                    Confirm “calibrated via”
                  </Button>
                )}
                <Button size="sm" variant="outline" disabled={pending} onClick={() => run("ACKNOWLEDGED")}>
                  {isRef ? "Keep as plain remark" : "Acknowledge"}
                </Button>
              </div>
              {error && <Alert tone="error">{error}</Alert>}
            </div>
          ) : (
            <Badge tone="amber">Open</Badge>
          )
        ) : (
          <div className="space-y-1">
            <Badge tone="green">{issue.resolution === "RESOLVED" ? "Resolved" : "Acknowledged"}</Badge>
            {issue.resolutionValue && <div>Calibrated via: {issue.resolutionValue}</div>}
            {issue.resolutionNote && <div className="text-muted-foreground">“{issue.resolutionNote}”</div>}
            <div className="text-xs text-muted-foreground">
              {issue.resolvedBy} · {issue.resolvedAt}
            </div>
            {editable && (
              <Button size="sm" variant="link" className="h-auto p-0" disabled={pending} onClick={() => run("OPEN")}>
                Re-open
              </Button>
            )}
          </div>
        )}
      </Td>
    </tr>
  );
}

export function IssueGroupActions({ batchId, code }: { batchId: string; code: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() => {
        const note = window.prompt("Acknowledge all open flags in this group. Note (optional):");
        if (note === null) return;
        start(async () => {
          await acknowledgeAllAction(batchId, code, note);
        });
      }}
    >
      Acknowledge all in group
    </Button>
  );
}

export function BatchActions({ batchId, openCount, missing }: { batchId: string; openCount: number; missing: string[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [removeMissing, setRemoveMissing] = useState(false);
  const [pending, start] = useTransition();
  return (
    <div className="mt-4 space-y-3">
      {missing.length > 0 && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm" data-testid="not-in-file">
          <p>
            <b>{missing.length} item(s) in the LMS are not in this file:</b> {missing.join(", ")}
          </p>
          <label className="mt-2 flex items-center gap-2">
            <input type="checkbox" checked={removeMissing} onChange={(e) => setRemoveMissing(e.target.checked)} />
            Remove these items from the LMS when committing (kept in history and on past JIS records; reason recorded)
          </label>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={pending || openCount > 0}
          onClick={() =>
            start(async () => {
              if (removeMissing && !window.confirm(`Commit and remove ${missing.length} item(s) not in this file?`)) return;
              const res = await commitImportAction(batchId, removeMissing);
              if (res.error) setMsg({ tone: "error", text: res.error });
              else {
                setMsg({ tone: "success", text: "Import committed." });
                router.refresh();
              }
            })
          }
        >
          Commit import
        </Button>
        <Button
          variant="outline"
          disabled={pending}
          onClick={() => {
            if (!window.confirm("Discard this preview? Nothing will be imported.")) return;
            start(async () => {
              const res = await discardImportAction(batchId);
              if (res.error) setMsg({ tone: "error", text: res.error });
              else router.push("/admin/import");
            });
          }}
        >
          Discard
        </Button>
      </div>
      {openCount > 0 && <p className="text-sm text-muted-foreground">Resolve or acknowledge all {openCount} open flag(s) to enable commit.</p>}
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
    </div>
  );
}
