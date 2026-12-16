"use client";

import { useMemo, useState } from "react";
import { CalibrationBadge } from "@/components/calibration-badge";
import { Alert, Badge, Button, Input, Label, Table, Td, Th } from "@/components/ui";
import { calibrationStatus } from "@/lib/calibration/status";
import { formatIsoDate } from "@/lib/dates";
import { checkEquipmentSelection } from "@/lib/jis/equipment-rules";
import { checklistFor, TEST_CATEGORY_LABEL } from "@/lib/jis/form-text";
import { SectionTitle, TextField, UserField, YesNo } from "./fields";
import type { EquipmentOption, StepProps } from "./types";

function label(e: EquipmentOption) {
  return `${e.eqtId ?? (e.parentEqtId ? `${e.parentEqtId} / ${e.modelNo}` : e.modelNo ?? "?")}`;
}

export function StepSetup({ form, patch, editable, users, engineers, today, equipmentOptions, fieldErrors }: StepProps) {
  const [query, setQuery] = useState("");
  const plannedEnd = form.testInfo.plannedEnd?.slice(0, 10) ?? null;
  const byId = useMemo(() => new Map(equipmentOptions.map((e) => [e.id, e])), [equipmentOptions]);
  const selectedIds = new Set(form.equipment.map((e) => e.equipmentId));
  const check = (e: EquipmentOption) => checkEquipmentSelection({ eqtId: e.eqtId, status: e.status, dueDate: e.dueDate }, today, plannedEnd);

  const q = query.trim().toLowerCase();
  const matches = q
    ? equipmentOptions.filter((e) => !selectedIds.has(e.id) && `${e.eqtId ?? ""} ${e.description} ${e.modelNo ?? ""}`.toLowerCase().includes(q)).slice(0, 12)
    : [];
  const items = checklistFor(form.testInfo.testCategory);

  return (
    <div className="space-y-6">
      <section>
        <SectionTitle>General</SectionTitle>
        <Label>Equipment ID</Label>
        {form.equipment.length > 0 && (
          <Table className="mb-3">
            <thead>
              <tr>
                <Th>Equipment ID</Th>
                <Th>Description</Th>
                <Th>Calibration date</Th>
                <Th>Due date</Th>
                <Th>Status</Th>
                <Th></Th>
              </tr>
            </thead>
            <tbody>
              {form.equipment.map((sel) => {
                const e = byId.get(sel.equipmentId);
                if (!e) return null;
                const c = check(e);
                const cal = calibrationStatus({ status: e.status, dueDate: e.dueDate }, today);
                return (
                  <tr key={sel.equipmentId}>
                    <Td className="font-medium whitespace-nowrap">{label(e)}</Td>
                    <Td>
                      {e.description}
                      {c.kind === "OK" && c.notForAccredited && <div className="text-xs font-semibold text-red-700">NOT for accredited results (for engineering purpose only)</div>}
                      {c.kind === "OK" && c.note && !c.notForAccredited && <div className="text-xs text-muted-foreground">{c.note}</div>}
                      {c.kind === "BLOCK" && <div className="text-xs font-semibold text-red-700">{c.reason}</div>}
                      {c.kind === "WARN" && (
                        <div className="mt-2 space-y-1">
                          <div className="text-xs font-semibold text-amber-800">⚠ Calibration due {formatIsoDate(e.dueDate)} falls before the Planned End. Reason required:</div>
                          <Input
                            aria-label={`Reason for using ${label(e)}`}
                            value={sel.dueBeforePlannedEndReason}
                            onChange={(ev) =>
                              patch((f) => {
                                const s = f.equipment.find((x) => x.equipmentId === sel.equipmentId);
                                if (s) s.dueBeforePlannedEndReason = ev.target.value;
                              })
                            }
                          />
                        </div>
                      )}
                    </Td>
                    <Td className="whitespace-nowrap">{formatIsoDate(e.calibrationDate)}</Td>
                    <Td className="whitespace-nowrap">{formatIsoDate(e.dueDate)}</Td>
                    <Td>
                      <CalibrationBadge status={cal.status} daysRemaining={cal.daysRemaining} />
                    </Td>
                    <Td>
                      {editable && (
                        <Button type="button" size="sm" variant="ghost" onClick={() => patch((f) => void (f.equipment = f.equipment.filter((x) => x.equipmentId !== sel.equipmentId)))}>
                          Remove
                        </Button>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
        {Object.entries(fieldErrors)
          .filter(([k]) => k.startsWith("equipment."))
          .map(([k, v]) => (
            <Alert key={k} tone="error" className="mb-2">
              {v}
            </Alert>
          ))}
        {editable && (
          <div className="space-y-2">
            <Input aria-label="Search equipment" placeholder="Search Eqt ID or description, e.g. ES01" value={query} onChange={(e) => setQuery(e.target.value)} />
            {matches.length > 0 && (
              <ul className="divide-y divide-border rounded-md border border-border">
                {matches.map((e) => {
                  const c = check(e);
                  return (
                    <li key={e.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                      <span className="w-20 font-medium">{label(e)}</span>
                      <span className="flex-1">{e.description}</span>
                      {c.kind === "BLOCK" ? (
                        <Badge tone="red">{c.reason}</Badge>
                      ) : (
                        <>
                          {c.kind === "WARN" && <Badge tone="amber">Due before Planned End</Badge>}
                          {c.kind === "OK" && c.notForAccredited && <Badge tone="purple">Engineering use only</Badge>}
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => {
                              patch((f) => void f.equipment.push({ equipmentId: e.id, dueBeforePlannedEndReason: "" }));
                              setQuery("");
                            }}
                          >
                            Add {label(e)}
                          </Button>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <TextField label="Program File Name" value={form.setup.programFileName} onChange={(v) => patch((f) => void (f.setup.programFileName = v))} />
        </div>
      </section>

      <section>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {form.testInfo.testCategory ? "No checklist block on REL-F4-04 for this category." : "Select the Test Category in Step 3 to show its checklist."}
          </p>
        ) : (
          <>
            <SectionTitle>{TEST_CATEGORY_LABEL[form.testInfo.testCategory!]}</SectionTitle>
            {items.map((i) => (
              <YesNo
                key={i.key}
                label={i.label}
                value={form.checklist[i.key] ?? null}
                onChange={(v) => patch((f) => void (f.checklist[i.key] = v))}
              />
            ))}
          </>
        )}
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        <UserField label="Perform By :" value={form.setup.setupPerformedById} users={users} onChange={(v) => patch((f) => void (f.setup.setupPerformedById = v))} />
        <UserField label="Verified By :" value={form.setup.setupVerifiedById} users={engineers} onChange={(v) => patch((f) => void (f.setup.setupVerifiedById = v))} />
        <TextField label="Date :" type="date" value={form.setup.setupDate} onChange={(v) => patch((f) => void (f.setup.setupDate = v || null))} />
      </section>
    </div>
  );
}
