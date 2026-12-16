"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert, Button, Input, Label, Select, Textarea } from "@/components/ui";
import type { AvailabilityMode, EquipmentStatus } from "@/generated/prisma/enums";
import { computeDueDate, validateCalibrationInput } from "@/lib/calibration/record-rules";
import { isIsoDate } from "@/lib/dates";
import { EQUIPMENT_STATUS_LABEL } from "@/lib/equipment-labels";
import { MAX_BYTES, uploadCertificate } from "@/lib/jis/upload-client";
import type { StorageMode } from "@/lib/storage-mode";
import { addCalibrationAction, changeStatusAction, setAvailabilityAction, setOwnerAction } from "../actions";

export function CalibrationForm({ equipmentId, defaultInterval, today, storageMode }: { equipmentId: string; defaultInterval: string; today: string; storageMode: StorageMode }) {
  const router = useRouter();
  const [calibrationDate, setCalibrationDate] = useState("");
  const [intervalYears, setIntervalYears] = useState(defaultInterval);
  const [dueDate, setDueDate] = useState("");
  const [dueTouched, setDueTouched] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, start] = useTransition();

  const interval = intervalYears.trim() ? Number(intervalYears) : null;
  const computed = isIsoDate(calibrationDate) && (interval === null || Number.isFinite(interval)) ? computeDueDate(calibrationDate, interval) : null;
  // Due date follows the calculation until the user edits it.
  const effectiveDue = dueTouched ? dueDate : (computed ?? "");
  const differs = isIsoDate(effectiveDue) && effectiveDue !== computed;

  function submit() {
    setMessage(null);
    const input = { calibrationDate, intervalYears, dueDate: effectiveDue, overrideReason };
    const v = validateCalibrationInput(input, today);
    const errs: Record<string, string> = { ...v.errors };
    if (!file) errs.certificate = "Upload the calibration certificate (PDF).";
    else if (file.type !== "application/pdf") errs.certificate = "Certificate must be a PDF.";
    else if (file.size > MAX_BYTES) errs.certificate = "Certificate is larger than 10 MB.";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    start(async () => {
      try {
        const pathname = await uploadCertificate(storageMode, equipmentId, file!);
        const res = await addCalibrationAction({ equipmentId, ...input, certificatePathname: pathname, certificateFilename: file!.name });
        if (res.fieldErrors) return setErrors(res.fieldErrors);
        if (res.error) return setMessage({ tone: "error", text: res.error });
        setMessage({ tone: "success", text: "Calibration recorded." });
        setCalibrationDate("");
        setDueDate("");
        setDueTouched(false);
        setOverrideReason("");
        setFile(null);
        router.refresh();
      } catch (e) {
        setMessage({ tone: "error", text: e instanceof Error ? e.message : "Upload failed" });
      }
    });
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <Label htmlFor="cal-date">New calibration date</Label>
          <Input id="cal-date" type="date" max={today} value={calibrationDate} onChange={(e) => setCalibrationDate(e.target.value)} />
          <FieldError text={errors.calibrationDate} />
        </div>
        <div>
          <Label htmlFor="cal-interval">Calibration interval (years)</Label>
          <Input id="cal-interval" inputMode="decimal" value={intervalYears} onChange={(e) => setIntervalYears(e.target.value)} />
          <FieldError text={errors.intervalYears} />
        </div>
        <div>
          <Label htmlFor="cal-due">Calibration due date</Label>
          <Input
            id="cal-due"
            type="date"
            value={effectiveDue}
            onChange={(e) => {
              setDueTouched(true);
              setDueDate(e.target.value);
            }}
          />
          <p className="mt-1 text-xs text-muted-foreground">{intervalYears.trim() ? "Calculated from date + interval; you can change it with a reason." : "No interval: enter the due date and a reason."}</p>
          <FieldError text={errors.dueDate} />
        </div>
      </div>
      {(differs || errors.overrideReason) && (
        <div>
          <Label htmlFor="cal-reason">Reason for this due date</Label>
          <Textarea id="cal-reason" className="min-h-16" value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} />
          <FieldError text={errors.overrideReason} />
        </div>
      )}
      <div>
        <Label htmlFor="cal-cert">Calibration certificate (PDF, max 10 MB)</Label>
        <Input id="cal-cert" type="file" accept="application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <FieldError text={errors.certificate} />
      </div>
      <Button onClick={submit} disabled={pending}>
        {pending ? "Saving…" : "Save calibration record"}
      </Button>
      {message && <Alert tone={message.tone}>{message.text}</Alert>}
    </div>
  );
}

function FieldError({ text }: { text?: string }) {
  return text ? <p className="mt-1 text-sm text-red-700">{text}</p> : null;
}

export function StatusForm({ equipmentId, current }: { equipmentId: string; current: EquipmentStatus }) {
  const router = useRouter();
  const [status, setStatus] = useState<EquipmentStatus>(current);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2">
      <Label htmlFor="eq-status">Change status</Label>
      <Select id="eq-status" value={status} onChange={(e) => setStatus(e.target.value as EquipmentStatus)}>
        {(Object.keys(EQUIPMENT_STATUS_LABEL) as EquipmentStatus[]).map((s) => (
          <option key={s} value={s}>
            {EQUIPMENT_STATUS_LABEL[s]}
          </option>
        ))}
      </Select>
      <Input aria-label="Reason for status change" placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} />
      <Button
        size="sm"
        disabled={pending || status === current}
        onClick={() =>
          start(async () => {
            const res = await changeStatusAction(equipmentId, status, reason);
            setError(res.error ?? null);
            if (!res.error) {
              setReason("");
              router.refresh();
            }
          })
        }
      >
        Save status
      </Button>
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}

export function AvailabilityForm({ equipmentId, mode, hoursPerDay }: { equipmentId: string; mode: AvailabilityMode; hoursPerDay: string }) {
  const router = useRouter();
  const [m, setM] = useState<AvailabilityMode>(mode);
  const [h, setH] = useState(hoursPerDay);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2">
      <Label htmlFor="eq-avail">Available hours (utilisation)</Label>
      <Select id="eq-avail" value={m} onChange={(e) => setM(e.target.value as AvailabilityMode)}>
        <option value="CONTINUOUS_24H">Runs continuously – every day</option>
        <option value="WORKING_DAYS_8H">Bench – working days only (Mon–Fri, not public holidays)</option>
      </Select>
      <Input aria-label="Hours per day" inputMode="decimal" placeholder={`Hours per day (default ${m === "CONTINUOUS_24H" ? 24 : 8})`} value={h} onChange={(e) => setH(e.target.value)} />
      <Button
        size="sm"
        disabled={pending || (m === mode && h === hoursPerDay)}
        onClick={() =>
          start(async () => {
            const res = await setAvailabilityAction(equipmentId, m, h);
            setError(res.error ?? null);
            if (!res.error) router.refresh();
          })
        }
      >
        Save availability
      </Button>
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}

export function OwnerForm({ equipmentId, current, users }: { equipmentId: string; current: string; users: { id: string; name: string }[] }) {
  const router = useRouter();
  const [owner, setOwner] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2">
      <Label htmlFor="eq-owner">Owner</Label>
      <Select id="eq-owner" value={owner} onChange={(e) => setOwner(e.target.value)}>
        <option value="">– none –</option>
        {users.map((u) => (
          <option key={u.id} value={u.id}>
            {u.name}
          </option>
        ))}
      </Select>
      <Button
        size="sm"
        disabled={pending || owner === current}
        onClick={() =>
          start(async () => {
            const res = await setOwnerAction(equipmentId, owner);
            setError(res.error ?? null);
            if (!res.error) router.refresh();
          })
        }
      >
        Save owner
      </Button>
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}
