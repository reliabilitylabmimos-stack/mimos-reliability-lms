"use client";

import { useState, useTransition } from "react";
import { Alert, Button, Input, Label } from "@/components/ui";
import type { CheckSummary } from "@/lib/calibration/check";
import { CALIBRATION_STATUS_LABEL, type CalibrationStatus } from "@/lib/calibration/status";
import { runCheckNowAction, sendTestEmailAction } from "./actions";

export function TestEmailForm({ defaultAddress }: { defaultAddress: string }) {
  const [to, setTo] = useState(defaultAddress);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2">
      <Label htmlFor="test-to">Send test e-mail to</Label>
      <div className="flex flex-wrap gap-2">
        <Input id="test-to" type="email" className="max-w-sm" value={to} onChange={(e) => setTo(e.target.value)} />
        <Button disabled={pending || !to} onClick={() => start(async () => setResult(await sendTestEmailAction(to)))}>
          {pending ? "Sending…" : "Send test email"}
        </Button>
      </div>
      {result && <Alert tone={result.ok ? "success" : "error"}>{result.message}</Alert>}
    </div>
  );
}

export function RunCheckForm() {
  const [asOf, setAsOf] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <Label htmlFor="as-of">As of date (optional, for testing)</Label>
          <Input id="as-of" type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
        </div>
        <Button
          disabled={pending}
          onClick={() => {
            if (asOf && !window.confirm(`Run the check as if today were ${asOf}? Reminders and e-mails it creates are real and are recorded.`)) return;
            start(async () => {
              const res = await runCheckNowAction(asOf);
              setError(res.ok ? null : res.message ?? "Failed");
            });
          }}
        >
          {pending ? "Running…" : "Run check now"}
        </Button>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}

const ORDER: CalibrationStatus[] = ["OVERDUE", "DUE_30", "DUE_60", "OUT_OF_SERVICE", "NO_CAL_REQUIRED", "NO_CAL_DATA", "VALID"];

export function CheckResult({ summary }: { summary: CheckSummary }) {
  return (
    <div className="space-y-3 text-sm" data-testid="check-result">
      <div className="grid gap-2 sm:grid-cols-2">
        {ORDER.map((s) => (
          <div key={s} data-testid={`check-${s}`}>
            <b>
              {CALIBRATION_STATUS_LABEL[s]} ({summary.byStatus[s].length}):
            </b>{" "}
            <span className="text-muted-foreground">{s === "VALID" ? `${summary.byStatus[s].length} item(s)` : summary.byStatus[s].join(", ") || "–"}</span>
          </div>
        ))}
      </div>
      <div>
        <b>New reminders this run ({summary.newTriggers.length}):</b>{" "}
        {summary.newTriggers.map((t) => `${t.eqtId} (${t.type})`).join(", ") || "none – nothing new to send"}
      </div>
    </div>
  );
}
