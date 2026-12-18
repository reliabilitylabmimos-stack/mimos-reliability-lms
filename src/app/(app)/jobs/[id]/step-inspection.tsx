"use client";

import { useEffect, useState } from "react";
import { Alert, Button, Card } from "@/components/ui";
import { uploadJobFile, MAX_BYTES } from "@/lib/jis/upload-client";
import type { InspectionRowForm } from "@/lib/jis/payload";
import { registerAttachmentAction, removeAttachmentAction, removeInspectionRowAction } from "../actions";
import { MAX_SAMPLE_ROWS, rowsForQuantity, targetRowCount } from "@/lib/jis/sample-rows";
import { AreaField, NumberField, SectionTitle, SelectField, TextField, UserField } from "./fields";
import { FileDrop } from "./file-input";
import type { StepProps } from "./types";

function newRow(meId: string, today: string, no: number): InspectionRowForm {
  return {
    id: crypto.randomUUID().replace(/-/g, ""),
    testHour: "",
    date: today,
    no: String(no),
    clientUnitId: "",
    testUnitId: "",
    labTempC: "",
    labHumidityRh: "",
    labAtmPressKpa: "",
    pictureTaken: null,
    inspectionVisual: "",
    inspectionFunctional: "",
    performedById: meId, // defaults to the logged-in user
  };
}

function useRowRemoval(props: StepProps, setError: (e: string | null) => void) {
  const { patch, jobId } = props;
  return async function removeRow(row: InspectionRowForm) {
    const reason = window.prompt(`Reason for removing sample row ${row.no || ""}?`);
    if (!reason) return;
    const res = await removeInspectionRowAction(jobId, row.id, reason);
    if (!res.ok) return setError(res.error);
    patch((f) => void (f.inspectionRows = f.inspectionRows.filter((r) => r.id !== row.id)));
    props.setAttachments((a) => a.filter((x) => x.inspectionRowId !== row.id));
  };
}

/** Step 2 – TEST SAMPLE Incoming Inspection: Lab Condition once, then one row per sample (rows follow Quantity). */
export function StepInspection(props: StepProps) {
  const { form, patch, editable, meId, today, attachments } = props;
  const [error, setError] = useState<string | null>(null);
  const removeRow = useRowRemoval(props, setError);
  const quantity = form.header.quantity;
  const target = targetRowCount(quantity);

  // Add a row for each unit in Quantity; drop blank rows at the end when Quantity goes down.
  useEffect(() => {
    if (!editable) return;
    const next = rowsForQuantity(
      form.inspectionRows,
      quantity,
      (id) => attachments.some((a) => a.inspectionRowId === id),
      (no) => newRow(meId, today, no),
    );
    if (next) patch((f) => void (f.inspectionRows = next));
  }, [editable, form.inspectionRows, quantity, attachments, meId, today, patch]);

  const lab = form.labCondition;
  const setLab = (k: keyof typeof lab) => (v: string) => patch((f) => void (f.labCondition[k] = v));
  const extra = form.inspectionRows.length - target;
  return (
    <div className="space-y-4">
      <Card className="p-4">
        <SectionTitle>Lab Condition</SectionTitle>
        <p className="mb-3 text-sm text-muted-foreground">Enter once for this job, before the sample rows.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <NumberField label="Lab Condition Temp (°C)" value={lab.tempC} onChange={setLab("tempC")} />
          <NumberField label="Lab Condition Humidity (%RH)" value={lab.humidityRh} onChange={setLab("humidityRh")} />
          <NumberField label="Lab Condition Atm Press (kPa)" value={lab.atmPressKpa} onChange={setLab("atmPressKpa")} />
        </div>
      </Card>
      {error && <Alert tone="error">{error}</Alert>}
      {target === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="rows-hint">
          Enter <b>Quantity</b> in step 1 (Job header): one sample row is added for each unit.
        </p>
      ) : (
        <p className="text-sm text-muted-foreground" data-testid="rows-hint">
          {target} sample row{target === 1 ? "" : "s"} from Quantity {quantity}.
          {Number.parseInt(quantity, 10) > MAX_SAMPLE_ROWS && ` Rows are limited to ${MAX_SAMPLE_ROWS} on screen.`}
        </p>
      )}
      {extra > 0 && (
        <Alert tone="warning">
          {extra} row{extra === 1 ? " has" : "s have"} more than Quantity and already contain entries. Remove {extra === 1 ? "it" : "them"} (a reason is recorded), or increase Quantity.
        </Alert>
      )}
      {form.inspectionRows.map((row, i) => (
        <InspectionRowCard key={row.id} {...props} row={row} index={i} canRemove={i >= target} onRemove={() => removeRow(row)} onError={setError} />
      ))}
    </div>
  );
}

/** Step 5 – Monitoring: Monitoring and Observation, Perform By, Verified By, Date (all samples are in step 2). */
export function StepMonitoring({ form, patch, users, engineers }: StepProps) {
  return (
    <div className="space-y-4">
      <SectionTitle>Monitoring</SectionTitle>
      <div className="grid gap-4 sm:grid-cols-3">
        <AreaField
          className="sm:col-span-3"
          rows={8}
          label="Monitoring and Observation :"
          value={form.monitoringObservation}
          onChange={(v) => patch((f) => void (f.monitoringObservation = v))}
        />
        <UserField label="Perform By :" value={form.monitoringPerformedById} users={users} onChange={(v) => patch((f) => void (f.monitoringPerformedById = v))} />
        <UserField label="Verified By :" value={form.inspectionVerifiedById} users={engineers} onChange={(v) => patch((f) => void (f.inspectionVerifiedById = v))} />
        <TextField label="Date :" type="date" value={form.inspectionVerifiedDate} onChange={(v) => patch((f) => void (f.inspectionVerifiedDate = v || null))} />
      </div>
    </div>
  );
}

function InspectionRowCard(props: StepProps & { row: InspectionRowForm; index: number; canRemove: boolean; onRemove: () => void; onError: (e: string | null) => void }) {
  const { row, index, patch, editable, users, attachments, setAttachments, jobId, storageMode, saveNow, onError } = props;
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof InspectionRowForm>(k: K) => (v: InspectionRowForm[K]) =>
    patch((f) => {
      const r = f.inspectionRows.find((x) => x.id === row.id);
      if (r) r[k] = v;
    });
  const photos = attachments.filter((a) => a.inspectionRowId === row.id);

  async function upload(files: File[]) {
    onError(null);
    setBusy(true);
    try {
      if (!(await saveNow())) throw new Error("Could not save the row before uploading.");
      for (const file of files) {
        if (!["image/jpeg", "image/png"].includes(file.type)) throw new Error(`${file.name}: only JPG or PNG photos.`);
        if (file.size > MAX_BYTES) throw new Error(`${file.name} is larger than 10 MB.`);
        const pathname = await uploadJobFile(storageMode, jobId, "INSPECTION_PHOTO", file);
        const res = await registerAttachmentAction({ jobId, kind: "INSPECTION_PHOTO", pathname, previewPathname: null, originalFilename: file.name, inspectionRowId: row.id });
        if (!res.ok) throw new Error(res.error);
        setAttachments((a) => [...a, res.attachment]);
      }
      set("pictureTaken")(true);
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function removePhoto(id: string) {
    const reason = window.prompt("Reason for removing this photo?");
    if (!reason) return;
    const res = await removeAttachmentAction(id, reason);
    if (!res.ok) return onError(res.error);
    setAttachments((a) => a.filter((x) => x.id !== id));
  }

  return (
    <Card className="p-4" data-testid={`inspection-row-${index}`}>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-semibold">Sample row {index + 1}</h3>
        {editable && props.canRemove && (
          <Button type="button" size="sm" variant="ghost" onClick={props.onRemove}>
            Remove row
          </Button>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <TextField label="Test Hour" value={row.testHour} onChange={set("testHour")} />
        <TextField label="Date" type="date" value={row.date} onChange={(v) => set("date")(v || null)} />
        <TextField label="No" value={row.no} onChange={set("no")} />
        <TextField label="Client Unit ID" value={row.clientUnitId} onChange={set("clientUnitId")} />
        <TextField label="Test Unit ID" value={row.testUnitId} onChange={set("testUnitId")} />
        <SelectField
          label="Picture Taken"
          value={row.pictureTaken === null ? null : row.pictureTaken ? "Y" : "N"}
          onChange={(v) => set("pictureTaken")(v === null ? null : v === "Y")}
          options={[
            { value: "Y", label: "Y" },
            { value: "N", label: "N" },
          ]}
        />
        <TextField label="Inspection Result Visual" value={row.inspectionVisual} onChange={set("inspectionVisual")} />
        <TextField label="Inspection Result Functional" value={row.inspectionFunctional} onChange={set("inspectionFunctional")} />
        <UserField label="Performed By" value={row.performedById} users={users} onChange={set("performedById")} />
      </div>
      <div className="mt-3 space-y-2">
        {photos.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {photos.map((p) => (
              <div key={p.id} className="relative">
                <a href={`/api/files/${p.id}`} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/files/${p.id}`} alt={p.originalFilename} className="h-24 w-24 rounded border object-cover" />
                </a>
                {editable && (
                  <button type="button" aria-label="Remove photo" onClick={() => removePhoto(p.id)} className="absolute -right-2 -top-2 h-6 w-6 rounded-full bg-red-700 text-xs text-white">
                    ×
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        {editable && <FileDrop accept="image/jpeg,image/png" onFiles={upload} disabled={busy} label={busy ? "Uploading…" : "Photos of this sample (JPG/PNG, max 10 MB each)"} />}
      </div>
    </Card>
  );
}
