"use client";

import { useState } from "react";
import { Alert, Button, Input, Select, Table, Td, Th } from "@/components/ui";
import {
  AD_LEVELS,
  CD_LEVELS,
  CRITERIA_CLASSES,
  CRITERIA_TEXT,
  ESD_OPERATION_MODES,
  ESD_GROUNDING,
  ESD_TEST_SETUPS,
  LEVEL_X_NOTE,
  POLARITY_LABEL,
} from "@/lib/jis/form-text";
import { toInt, type JobForm, type TestPointForm } from "@/lib/jis/payload";
import { MAX_BYTES, pdfFirstPageToPng, uploadJobFile } from "@/lib/jis/upload-client";
import { cn } from "@/lib/utils";
import { registerAttachmentAction, removeAttachmentAction } from "../actions";
import { AreaField, NumberField, SectionTitle, TextField } from "./fields";
import { FileDrop } from "./file-input";
import { PinBoard } from "./pin-board";
import type { StepProps } from "./types";

type Level = JobForm["esd"]["cdLevel"];

function LevelPicker({
  title,
  levels,
  value,
  special,
  onChange,
  onSpecial,
}: {
  title: string;
  levels: { level: string; kv: number | null }[];
  value: Level;
  special: string;
  onChange: (l: Level) => void;
  onSpecial: (v: string) => void;
}) {
  return (
    <div>
      <h4 className="mb-2 font-medium">{title}</h4>
      <div role="radiogroup" aria-label={title} className="divide-y divide-border rounded-md border border-border">
        <div className="grid grid-cols-2 bg-muted px-3 py-1 text-xs font-medium">
          <span>Level</span>
          <span>Test Voltage (kV)</span>
        </div>
        {levels.map((l) => (
          <label key={l.level} className={cn("grid cursor-pointer grid-cols-2 items-center px-3 py-2 text-sm", value === l.level && "bg-blue-50 font-semibold")}>
            <span className="flex items-center gap-2">
              <input
                type="radio"
                name={title}
                aria-label={`${title} level ${l.level}`}
                checked={value === l.level}
                onChange={() => onChange(l.level as Level)}
              />
              {l.level}
            </span>
            <span>
              {l.kv ?? (
                <span className="flex items-center gap-2">
                  Special
                  <Input
                    aria-label={`${title} special kV`}
                    inputMode="decimal"
                    className="h-8 w-24"
                    value={special}
                    disabled={value !== "X"}
                    onChange={(e) => /^\d*(\.\d*)?$/.test(e.target.value) && onSpecial(e.target.value)}
                  />
                  kV
                </span>
              )}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}

export function StepEsd(props: StepProps) {
  const { form, patch } = props;
  const e = form.esd;
  const set = <K extends keyof JobForm["esd"]>(k: K) => (v: JobForm["esd"][K]) => patch((f) => void (f.esd[k] = v));

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <SectionTitle>APPENDIX B : ESD Test Information (Part.1) – TEST PLAN</SectionTitle>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Test Method :" value={e.testMethod} onChange={set("testMethod")} />
          <TextField label="Impedance Module:" value={e.impedanceModule} onChange={set("impedanceModule")} />
          <Choice label="Operation Mode :" options={ESD_OPERATION_MODES} value={e.operationMode} onChange={set("operationMode")} />
          <Choice label="Test Setup :" options={ESD_TEST_SETUPS} value={e.testSetup} onChange={set("testSetup")} />
          <Choice label="Test Setup grounding :" options={ESD_GROUNDING} value={e.testSetupGrounding} onChange={set("testSetupGrounding")} />
        </div>
        <p className="text-sm font-medium">Test Levels (circle the requirement)</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <LevelPicker title="Contact Discharge (CD)" levels={CD_LEVELS} value={e.cdLevel} special={e.cdSpecialKv} onChange={set("cdLevel")} onSpecial={set("cdSpecialKv")} />
          <LevelPicker title="Air Discharge (AD)" levels={AD_LEVELS} value={e.adLevel} special={e.adSpecialKv} onChange={set("adLevel")} onSpecial={set("adSpecialKv")} />
        </div>
        <p className="text-xs text-muted-foreground">{LEVEL_X_NOTE}</p>
        <div className="grid gap-4 sm:grid-cols-4">
          <NumberField integer label="CD No. of Test Point :" value={e.cdTestPointCount} onChange={set("cdTestPointCount")} />
          <NumberField integer label="No. of Discharge (CD)" value={e.cdDischargeCount} onChange={set("cdDischargeCount")} />
          <NumberField integer label="AD No. of Test Point :" value={e.adTestPointCount} onChange={set("adTestPointCount")} />
          <NumberField integer label="No. of Discharge (AD)" value={e.adDischargeCount} onChange={set("adDischargeCount")} />
        </div>
      </section>

      <section className="space-y-3">
        <SectionTitle>TEST RESULT – Performance Criteria</SectionTitle>
        <Table>
          <thead>
            <tr>
              <Th>Class</Th>
              <Th>Criteria</Th>
              <Th>Requirement</Th>
              <Th>CD Result</Th>
              <Th>AD Result</Th>
            </tr>
          </thead>
          <tbody>
            {CRITERIA_CLASSES.map((c) => {
              const r = e.criteria[c];
              const setC = (k: "cdResult" | "adResult") => (v: string) => patch((f) => void (f.esd.criteria[c][k] = v));
              return (
                <tr key={c}>
                  <Td className="font-semibold">{c}</Td>
                  <Td className="min-w-64">{CRITERIA_TEXT[c]}</Td>
                  <Td>
                    <Select
                      aria-label={`Requirement class ${c}`}
                      className="w-28"
                      value={r.requirement === null ? "" : r.requirement ? "Y" : "N"}
                      onChange={(ev) => patch((f) => void (f.esd.criteria[c].requirement = ev.target.value === "" ? null : ev.target.value === "Y"))}
                    >
                      <option value="">—</option>
                      <option value="Y">Required</option>
                      <option value="N">Not required</option>
                    </Select>
                  </Td>
                  <Td>
                    <Input aria-label={`CD Result class ${c}`} value={r.cdResult} onChange={(ev) => setC("cdResult")(ev.target.value)} />
                  </Td>
                  <Td>
                    <Input aria-label={`AD Result class ${c}`} value={r.adResult} onChange={(ev) => setC("adResult")(ev.target.value)} />
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
        <AreaField label="Observation :" rows={4} value={e.observation} onChange={set("observation")} />
      </section>

      <DrawingSection {...props} type="CD" />
      <DrawingSection {...props} type="AD" />
    </div>
  );
}

function Choice<T extends string>({ label, options, value, onChange }: { label: string; options: readonly T[]; value: string | null; onChange: (v: T | null) => void }) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            type="button"
            key={o}
            aria-pressed={value === o}
            onClick={() => onChange(value === o ? null : o)}
            className={cn("h-10 rounded-md border px-3 text-sm", value === o ? "border-primary bg-primary text-white" : "border-border bg-background")}
          >
            {o}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Renumbers pins of one type 1..n in drawing order, keeping their relative order. */
function renumber(points: TestPointForm[], type: "CD" | "AD", drawingOrder: string[]): TestPointForm[] {
  const ofType = points
    .filter((p) => p.type === type)
    .sort((a, b) => drawingOrder.indexOf(a.attachmentId) - drawingOrder.indexOf(b.attachmentId) || a.number - b.number);
  ofType.forEach((p, i) => (p.number = i + 1));
  return points;
}

function DrawingSection(props: StepProps & { type: "CD" | "AD" }) {
  const { type, form, patch, editable, attachments, setAttachments, jobId, storageMode, saveNow } = props;
  const kind = type === "CD" ? "ESD_CD_DRAWING" : "ESD_AD_DRAWING";
  const drawings = attachments.filter((a) => a.kind === kind);
  const order = drawings.map((d) => d.id);
  const pins = form.testPoints.filter((p) => p.type === type);
  const required = toInt(type === "CD" ? form.esd.cdTestPointCount : form.esd.adTestPointCount);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const title = type === "CD" ? "Test Points : Contact Discharge" : "Test Points : Air Discharge";

  async function upload(files: File[]) {
    setError(null);
    try {
      if (!(await saveNow())) throw new Error("Could not save before uploading.");
      for (const file of files) {
        if (!["image/jpeg", "image/png", "application/pdf"].includes(file.type)) throw new Error(`${file.name}: use JPG, PNG or PDF.`);
        if (file.size > MAX_BYTES) throw new Error(`${file.name} is larger than 10 MB.`);
        setBusy(`Uploading ${file.name}…`);
        let previewPathname: string | null = null;
        if (file.type === "application/pdf") {
          setBusy(`Rendering first page of ${file.name}…`);
          const png = await pdfFirstPageToPng(file);
          previewPathname = await uploadJobFile(storageMode, jobId, kind, png, "-preview");
        }
        const pathname = await uploadJobFile(storageMode, jobId, kind, file);
        const res = await registerAttachmentAction({ jobId, kind, pathname, previewPathname, originalFilename: file.name, inspectionRowId: null });
        if (!res.ok) throw new Error(res.error);
        setAttachments((a) => [...a, res.attachment]);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function removeDrawing(id: string) {
    const reason = window.prompt("Reason for removing this drawing? Its pins are removed too.");
    if (!reason) return;
    if (!(await saveNow())) return setError("Could not save first.");
    const res = await removeAttachmentAction(id, reason);
    if (!res.ok) return setError(res.error);
    setAttachments((a) => a.filter((x) => x.id !== id));
    patch((f) => void (f.testPoints = renumber(f.testPoints.filter((p) => p.attachmentId !== id), type, order.filter((o) => o !== id))));
  }

  const addPin = (attachmentId: string) => (x: number, y: number) =>
    patch((f) => {
      f.testPoints.push({
        id: crypto.randomUUID().replace(/-/g, ""),
        attachmentId,
        type,
        number: 9999,
        x,
        y,
        location: "",
        voltageKv: "",
        polarity: null,
        resultClass: null,
        remarks: "",
      });
      f.testPoints = renumber(f.testPoints, type, order);
    });
  const movePin = (id: string, x: number, y: number) =>
    patch((f) => {
      const p = f.testPoints.find((t) => t.id === id);
      if (p) Object.assign(p, { x, y });
    });
  const removePin = (id: string) => patch((f) => void (f.testPoints = renumber(f.testPoints.filter((p) => p.id !== id), type, order)));
  const setPin = <K extends keyof TestPointForm>(id: string, k: K, v: TestPointForm[K]) =>
    patch((f) => {
      const p = f.testPoints.find((t) => t.id === id);
      if (p) p[k] = v;
    });

  const mismatch = required === null ? `Enter “${type} No. of Test Point” above.` : required !== pins.length ? `${pins.length} pin(s) placed but “${type} No. of Test Point” is ${required}.` : null;

  return (
    <section className="space-y-3" data-testid={`drawings-${type}`}>
      <SectionTitle>APPENDIX B (Part.2) – {title}</SectionTitle>
      {mismatch ? (
        <Alert tone="error" data-testid={`pin-mismatch-${type}`}>
          {mismatch}
        </Alert>
      ) : (
        <Alert tone="success">
          {pins.length} pin(s) – matches “{type} No. of Test Point”.
        </Alert>
      )}
      {error && <Alert tone="error">{error}</Alert>}
      {drawings.map((d) => (
        <div key={d.id} className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium">{d.originalFilename}</span>
            {editable && (
              <Button type="button" size="sm" variant="ghost" onClick={() => removeDrawing(d.id)}>
                Remove drawing
              </Button>
            )}
          </div>
          {editable && <p className="text-xs text-muted-foreground">Tap the drawing to add {type}{pins.length + 1}. Drag a pin to move it.</p>}
          <PinBoard
            src={`/api/files/${d.id}${d.hasPreview ? "?variant=preview" : ""}`}
            alt={d.originalFilename}
            pins={pins.filter((p) => p.attachmentId === d.id)}
            editable={editable}
            onAdd={addPin(d.id)}
            onMove={movePin}
            color={type === "CD" ? "blue" : "red"}
          />
        </div>
      ))}
      {editable && <FileDrop accept="image/jpeg,image/png,application/pdf" onFiles={upload} disabled={!!busy} label={busy ?? `Drawings or photos of the ${type === "CD" ? "contact" : "air"} discharge test points (JPG, PNG or PDF – first page; max 10 MB)`} />}
      {pins.length > 0 && (
        <Table>
          <thead>
            <tr>
              <Th>Point</Th>
              <Th>Location description</Th>
              <Th>Test voltage (kV)</Th>
              <Th>Polarity</Th>
              <Th>Result class</Th>
              <Th>Remarks</Th>
              <Th></Th>
            </tr>
          </thead>
          <tbody>
            {[...pins]
              .sort((a, b) => a.number - b.number)
              .map((p) => (
                <tr key={p.id} data-testid={`pin-row-${p.type}${p.number}`}>
                  <Td className="font-semibold">
                    {p.type}
                    {p.number}
                  </Td>
                  <Td>
                    <Input aria-label={`Location ${p.type}${p.number}`} value={p.location} onChange={(e) => setPin(p.id, "location", e.target.value)} />
                  </Td>
                  <Td>
                    <Input
                      aria-label={`Voltage ${p.type}${p.number}`}
                      inputMode="decimal"
                      className="w-24"
                      value={p.voltageKv}
                      onChange={(e) => /^\d*(\.\d*)?$/.test(e.target.value) && setPin(p.id, "voltageKv", e.target.value)}
                    />
                  </Td>
                  <Td>
                    <Select
                      aria-label={`Polarity ${p.type}${p.number}`}
                      className="w-32"
                      value={p.polarity ?? ""}
                      onChange={(e) => setPin(p.id, "polarity", (e.target.value || null) as TestPointForm["polarity"])}
                    >
                      <option value="">—</option>
                      {(Object.keys(POLARITY_LABEL) as (keyof typeof POLARITY_LABEL)[]).map((k) => (
                        <option key={k} value={k}>
                          {POLARITY_LABEL[k]}
                        </option>
                      ))}
                    </Select>
                  </Td>
                  <Td>
                    <Select
                      aria-label={`Result class ${p.type}${p.number}`}
                      className="w-20"
                      value={p.resultClass ?? ""}
                      onChange={(e) => setPin(p.id, "resultClass", (e.target.value || null) as TestPointForm["resultClass"])}
                    >
                      <option value="">—</option>
                      {CRITERIA_CLASSES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </Select>
                  </Td>
                  <Td>
                    <Input aria-label={`Remarks ${p.type}${p.number}`} value={p.remarks} onChange={(e) => setPin(p.id, "remarks", e.target.value)} />
                  </Td>
                  <Td>
                    {editable && (
                      <Button type="button" size="sm" variant="ghost" aria-label={`Delete ${p.type}${p.number}`} onClick={() => removePin(p.id)}>
                        Delete
                      </Button>
                    )}
                  </Td>
                </tr>
              ))}
          </tbody>
        </Table>
      )}
    </section>
  );
}
