"use client";

import { useId } from "react";
import { Input, Label, Select } from "@/components/ui";
import { AreaField, NumberField, TextField } from "./fields";

/** A value with a unit picker next to it (Dimension mm/m, Weight g/kg). */
function ValueWithUnit<U extends string>(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  unit: U;
  units: readonly U[];
  onUnit: (u: U) => void;
  numeric?: boolean;
}) {
  const id = useId();
  return (
    <div>
      <Label htmlFor={id}>{props.label}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          className="flex-1"
          inputMode={props.numeric ? "decimal" : undefined}
          value={props.value}
          onChange={(e) => {
            if (!props.numeric || /^\d*(\.\d*)?$/.test(e.target.value)) props.onChange(e.target.value);
          }}
        />
        <Select aria-label={`${props.label} unit`} className="w-20" value={props.unit} onChange={(e) => props.onUnit(e.target.value as U)}>
          {props.units.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </Select>
      </div>
    </div>
  );
}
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
      <ValueWithUnit
        label="Dimension"
        value={h.dimensionMm}
        onChange={set("dimensionMm")}
        unit={h.dimensionUnit}
        units={["mm", "m"] as const}
        onUnit={(u) => patch((f) => void (f.header.dimensionUnit = u))}
      />
      <ValueWithUnit
        label="Weight"
        numeric
        value={h.weightKg}
        onChange={set("weightKg")}
        unit={h.weightUnit}
        units={["g", "kg"] as const}
        onUnit={(u) => patch((f) => void (f.header.weightUnit = u))}
      />
    </div>
  );
}
