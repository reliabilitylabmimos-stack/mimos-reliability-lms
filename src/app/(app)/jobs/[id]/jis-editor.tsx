"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Badge, Button, buttonVariants, Card } from "@/components/ui";
import type { JobStatus } from "@/generated/prisma/enums";
import { FORM_CODE, FORM_REV } from "@/lib/jis/form-text";
import type { JobForm } from "@/lib/jis/payload";
import { STATUS_LABEL, STATUS_TONE, type TransitionOption } from "@/lib/jis/workflow";
import type { StorageMode } from "@/lib/storage-mode";
import { cn } from "@/lib/utils";
import { changeStatusAction, saveJobAction, unlockJobAction, type AttachmentView } from "../actions";
import type { UserOption } from "./fields";
import { StepEsd } from "./step-esd";
import { StepHeader } from "./step-header";
import { StepInspection, StepMonitoring } from "./step-inspection";
import { StepSetup } from "./step-setup";
import { StepTestInfo } from "./step-test-info";
import type { EquipmentOption, StepProps } from "./types";

const AUTOSAVE_MS = 30_000;

export interface JisEditorProps {
  jobId: string;
  version: number;
  form: JobForm;
  status: JobStatus;
  locked: boolean;
  editable: boolean;
  canUnlock: boolean;
  transitions: TransitionOption[];
  verifiedText: string | null;
  attachments: AttachmentView[];
  users: UserOption[];
  engineers: UserOption[];
  equipmentOptions: EquipmentOption[];
  meId: string;
  today: string;
  storageMode: StorageMode;
}

export function JisEditor(p: JisEditorProps) {
  const router = useRouter();
  const [form, setForm] = useState<JobForm>(p.form);
  const [attachments, setAttachments] = useState(p.attachments);
  const [step, setStep] = useState(0);
  const [saveState, setSaveState] = useState<"saved" | "dirty" | "saving" | "error">("saved");
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "success" | "warning"; text: string; list?: string[] } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [conflict, setConflict] = useState(false);

  const version = useRef(p.version);
  const formRef = useRef(form);
  const editCounter = useRef(0);
  const savedCounter = useRef(0);
  const inflight = useRef<Promise<boolean> | null>(null);

  const patch = useCallback((fn: (f: JobForm) => void) => {
    setForm((prev) => {
      const next = structuredClone(prev);
      fn(next);
      formRef.current = next;
      return next;
    });
    editCounter.current++;
    setSaveState("dirty");
  }, []);

  const saveNow = useCallback(async (): Promise<boolean> => {
    if (!p.editable || conflict) return !p.editable ? true : false;
    if (inflight.current) await inflight.current;
    if (editCounter.current === savedCounter.current) return true;
    const counterAtSend = editCounter.current;
    const run = (async () => {
      setSaveState("saving");
      const res = await saveJobAction(p.jobId, version.current, formRef.current);
      if (!res.ok) {
        setSaveState("error");
        if (res.conflict) setConflict(true);
        setMessage({ tone: "error", text: res.error });
        return false;
      }
      version.current = res.version;
      savedCounter.current = counterAtSend;
      setFieldErrors(res.fieldErrors);
      setLastSaved(new Date());
      setSaveState(editCounter.current === counterAtSend ? "saved" : "dirty");
      return true;
    })();
    inflight.current = run;
    try {
      return await run;
    } finally {
      inflight.current = null;
    }
  }, [p.editable, p.jobId, conflict]);

  // Autosave every 30 s while there are unsaved changes
  useEffect(() => {
    if (!p.editable) return;
    const t = setInterval(() => {
      if (editCounter.current !== savedCounter.current) void saveNow();
    }, AUTOSAVE_MS);
    return () => clearInterval(t);
  }, [p.editable, saveNow]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (editCounter.current !== savedCounter.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const isEsd = form.testInfo.testCategory === "ESD";
  const steps = [
    { title: "1. Job header", el: StepHeader },
    { title: "2. Incoming Inspection", el: StepInspection },
    { title: "3. Test Information", el: StepTestInfo },
    { title: "4. Test Setup Checklist", el: StepSetup },
    { title: "5. Monitoring", el: StepMonitoring },
    ...(isEsd ? [{ title: "6. Appendix B – ESD", el: StepEsd }] : []),
  ];
  const current = steps[Math.min(step, steps.length - 1)];

  async function goStep(i: number) {
    await saveNow();
    setStep(i);
    window.scrollTo({ top: 0 });
  }

  async function transition(t: TransitionOption) {
    setMessage(null);
    let reason = "";
    if (t.needsReason) {
      reason = window.prompt(`${t.label}: reason?`) ?? "";
      if (!reason.trim()) return;
    }
    if (t.to === "VERIFIED" && !window.confirm("Verify and lock this JIS? After this it can only be changed if a Lab Manager unlocks it.")) return;
    if (!(await saveNow())) return;
    const res = await changeStatusAction(p.jobId, t.to, reason);
    if (!res.ok) return setMessage({ tone: "error", text: res.error });
    if (res.errors.length) return setMessage({ tone: "error", text: `Cannot change to “${STATUS_LABEL[t.to]}” yet:`, list: res.errors });
    router.refresh();
  }

  async function unlock() {
    const reason = window.prompt("Reason for unlocking this verified JIS (mandatory, kept in the audit trail):") ?? "";
    if (!reason.trim()) return;
    const res = await unlockJobAction(p.jobId, reason);
    if (!res.ok) return setMessage({ tone: "error", text: res.error });
    if (res.errors.length) return setMessage({ tone: "error", text: res.errors.join(" ") });
    router.refresh();
  }

  const stepProps: StepProps = {
    jobId: p.jobId,
    form,
    patch,
    editable: p.editable,
    users: p.users,
    engineers: p.engineers,
    meId: p.meId,
    today: p.today,
    fieldErrors,
    attachments,
    setAttachments,
    storageMode: p.storageMode,
    saveNow,
    equipmentOptions: p.equipmentOptions,
  };
  const Step = current.el;

  return (
    <div className="space-y-4">
      <Card className="no-print space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/jobs" className="text-sm text-primary">
            ← JIS list
          </Link>
          <h1 className="text-lg font-semibold">
            {FORM_CODE} Job Information Sheet {form.header.jobNo && `– ${form.header.jobNo}`}
          </h1>
          <Badge tone={isEsd ? "blue" : "gray"} data-testid="form-type">
            {isEsd ? "ESD form" : "General form"}
          </Badge>
          <Badge tone={STATUS_TONE[p.status]} data-testid="job-status">
            {STATUS_LABEL[p.status]}
          </Badge>
          {p.locked && <Badge tone="green">🔒 Locked</Badge>}
          <span className="ml-auto text-xs text-muted-foreground" data-testid="save-state">
            {p.editable &&
              (saveState === "saving"
                ? "Saving…"
                : saveState === "dirty"
                  ? "Unsaved changes (autosave every 30 s)"
                  : saveState === "error"
                    ? "Not saved"
                    : lastSaved
                      ? `Saved ${lastSaved.toLocaleTimeString("en-GB", { timeZone: "Asia/Kuala_Lumpur", hour: "2-digit", minute: "2-digit" })}`
                      : "Saved")}
          </span>
          {p.editable && (
            <Button size="sm" variant="outline" onClick={() => void saveNow()} disabled={saveState === "saving"}>
              Save now
            </Button>
          )}
          <Link href={`/jobs/${p.jobId}/print`} target="_blank" className={buttonVariants({ size: "sm", variant: "outline" })}>
            Print / Export PDF
          </Link>
        </div>
        <div className="flex flex-wrap gap-2">
          {p.transitions.map((t) => (
            <Button key={t.to} size="sm" variant={t.to === "CANCELLED" || t.to === "ON_HOLD" ? "outline" : "default"} onClick={() => void transition(t)}>
              {t.label}
            </Button>
          ))}
          {p.canUnlock && (
            <Button size="sm" variant="destructive" onClick={() => void unlock()}>
              Unlock (Lab Manager)
            </Button>
          )}
        </div>
        {p.verifiedText && <p className="text-xs text-muted-foreground">{p.verifiedText}</p>}
        {message && (
          <Alert tone={message.tone}>
            {message.text}
            {message.list && (
              <ul className="mt-1 list-disc pl-5">
                {message.list.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            )}
          </Alert>
        )}
        {conflict && (
          <Button size="sm" onClick={() => window.location.reload()}>
            Reload
          </Button>
        )}
        <nav className="flex gap-1 overflow-x-auto" aria-label="Form steps">
          {steps.map((s, i) => (
            <button
              key={s.title}
              type="button"
              onClick={() => void goStep(i)}
              aria-current={i === step ? "step" : undefined}
              className={cn("whitespace-nowrap rounded-md px-3 py-2 text-sm", i === step ? "bg-primary text-white" : "bg-muted hover:bg-slate-200")}
            >
              {s.title}
            </button>
          ))}
        </nav>
      </Card>

      <Card>
        <h2 className="mb-1 text-lg font-semibold">{current.title}</h2>
        <p className="mb-4 text-xs text-muted-foreground">
          {FORM_CODE} {FORM_REV} · MIMOS Internal Use Only
        </p>
        <fieldset disabled={!p.editable} className="min-w-0">
          <Step {...stepProps} />
        </fieldset>
        <div className="mt-6 flex justify-between">
          <Button variant="outline" disabled={step === 0} onClick={() => void goStep(step - 1)}>
            ← Back
          </Button>
          {step < steps.length - 1 && <Button onClick={() => void goStep(step + 1)}>Next →</Button>}
        </div>
      </Card>
    </div>
  );
}
