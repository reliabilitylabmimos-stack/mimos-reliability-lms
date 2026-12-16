"use client";

import { AreaField, NumberField, TextField } from "./fields";
import type { StepProps } from "./types";

export function StepHeader({ form, patch, fieldErrors }: StepProps) {
  const h = form.header;
  const set = (k: keyof typeof h) => (v: string) => patch((f) => void ((f.header[k] as string) = v));
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <TextField label="Job No." value={h.jobNo} onChange={set("jobNo")} error={fieldErrors["header.jobNo"]} hint="Must be unique." />
      <TextField label="PO No." value={h.poNo} onChange={set("poNo")} />
      <TextField label="Client ID." value={h.clientId} onChange={set("clientId")} />
      <TextField label="Submission Date" type="date" value={h.submissionDate} onChange={(v) => patch((f) => void (f.header.submissionDate = v || null))} />
      <AreaField className="sm:col-span-2" label="Product Description:" value={h.productDescription} onChange={set("productDescription")} />
      <NumberField label="Quantity" integer value={h.quantity} onChange={set("quantity")} />
      <TextField label="Dimension (mm)" value={h.dimensionMm} onChange={set("dimensionMm")} />
      <NumberField label="Weight (kg)" value={h.weightKg} onChange={set("weightKg")} />
    </div>
  );
}
