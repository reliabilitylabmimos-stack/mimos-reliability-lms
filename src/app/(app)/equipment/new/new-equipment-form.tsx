"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert, Button, Input, Label, Select, Textarea } from "@/components/ui";
import type {
  EquipmentStatus,
  EquipmentType,
  IsoScope,
} from "@/generated/prisma/enums";
import { EQUIPMENT_STATUS_LABEL, ISO_LABEL } from "@/lib/equipment-labels";
import { createEquipmentAction } from "./actions";

type Parent = { id: string; label: string; type: EquipmentType };

const EMPTY = {
  type: "EQUIPMENT" as EquipmentType,
  eqtId: "",
  parentId: "",
  name: "",
  manufacturer: "",
  modelNo: "",
  description: "",
  specification: "",
  intervalYears: "",
  isoScope: "NOT_STATED" as IsoScope,
  status: "ACTIVE" as EquipmentStatus,
  remarks: "",
};

export function NewEquipmentForm({ parents }: { parents: Parent[] }) {
  const router = useRouter();
  const [f, setF] = useState(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof typeof EMPTY>(k: K, v: (typeof EMPTY)[K]) =>
    setF((p) => ({ ...p, [k]: v }));

  const field = (
    k: keyof typeof EMPTY,
    label: string,
    input: React.ReactNode,
    hint?: string,
  ) => (
    <div>
      <Label htmlFor={`ne-${k}`}>{label}</Label>
      {input}
      {hint && !errors[k] && (
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      )}
      {errors[k] && <p className="mt-1 text-xs text-red-700">{errors[k]}</p>}
    </div>
  );
  const text = (
    k: "eqtId" | "name" | "manufacturer" | "modelNo" | "intervalYears",
  ) => (
    <Input
      id={`ne-${k}`}
      value={f[k]}
      onChange={(e) => set(k, e.target.value)}
      inputMode={k === "intervalYears" ? "decimal" : undefined}
    />
  );

  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const res = await createEquipmentAction(f);
          if ("error" in res) return setError(res.error);
          if ("fieldErrors" in res) return setErrors(res.fieldErrors);
          router.push(`/equipment/${res.id}`);
        });
      }}
    >
      {field(
        "type",
        "Type",
        <Select
          id="ne-type"
          value={f.type}
          onChange={(e) => set("type", e.target.value as EquipmentType)}
        >
          <option value="EQUIPMENT">Test equipment (Part 1)</option>
          <option value="TOOL">Support tool (Part 2)</option>
        </Select>,
      )}
      {field("eqtId", "Eqt ID *", text("eqtId"))}
      {field("name", f.type === "TOOL" ? "Tool" : "Equipment", text("name"))}
      {field("manufacturer", "Manufacturer", text("manufacturer"))}
      {field("modelNo", "Model no.", text("modelNo"))}
      {field(
        "parentId",
        "Sub-component of",
        <Select
          id="ne-parentId"
          value={f.parentId}
          onChange={(e) => set("parentId", e.target.value)}
        >
          <option value="">– none (main item) –</option>
          {parents.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </Select>,
      )}
      <div className="sm:col-span-2">
        {field(
          "description",
          "Description *",
          <Textarea
            id="ne-description"
            rows={3}
            value={f.description}
            onChange={(e) => set("description", e.target.value)}
          />,
        )}
      </div>
      <div className="sm:col-span-2">
        {field(
          "specification",
          "Specification",
          <Textarea
            id="ne-specification"
            rows={3}
            value={f.specification}
            onChange={(e) => set("specification", e.target.value)}
          />,
        )}
      </div>
      {field(
        "intervalYears",
        "Calibration interval (years)",
        text("intervalYears"),
        "Leave empty if not stated.",
      )}
      {field(
        "isoScope",
        "ISO 17025 scope",
        <Select
          id="ne-isoScope"
          value={f.isoScope}
          onChange={(e) => set("isoScope", e.target.value as IsoScope)}
        >
          {(Object.keys(ISO_LABEL) as IsoScope[]).map((k) => (
            <option key={k} value={k}>
              {ISO_LABEL[k]}
            </option>
          ))}
        </Select>,
      )}
      {field(
        "status",
        "Status",
        <Select
          id="ne-status"
          value={f.status}
          onChange={(e) => set("status", e.target.value as EquipmentStatus)}
        >
          {(Object.keys(EQUIPMENT_STATUS_LABEL) as EquipmentStatus[]).map(
            (k) => (
              <option key={k} value={k}>
                {EQUIPMENT_STATUS_LABEL[k]}
              </option>
            ),
          )}
        </Select>,
      )}
      <div className="sm:col-span-2">
        {field(
          "remarks",
          "Remarks",
          <Textarea
            id="ne-remarks"
            rows={2}
            value={f.remarks}
            onChange={(e) => set("remarks", e.target.value)}
          />,
        )}
      </div>
      {error && (
        <div className="sm:col-span-2">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Add item"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => router.push("/equipment")}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
