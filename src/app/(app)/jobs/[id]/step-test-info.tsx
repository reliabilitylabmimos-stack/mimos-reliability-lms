"use client";

import { LMS_ADDITION_NOTE, TEST_CATEGORIES, TEST_CATEGORY_LABEL } from "@/lib/jis/form-text";
import { AreaField, SectionTitle, SelectField, TextField, UserField } from "./fields";
import type { StepProps } from "./types";

export function StepTestInfo({ form, patch, users }: StepProps) {
  const t = form.testInfo;
  const set = (k: "testName" | "testMethod" | "testParameter" | "specialInstruction") => (v: string) => patch((f) => void (f.testInfo[k] = v));
  const setDt = (k: "testStart" | "testEnd" | "plannedStart" | "plannedEnd") => (v: string) => patch((f) => void (f.testInfo[k] = v || null));
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Test Name" value={t.testName} onChange={set("testName")} />
        <TextField label="Test Method" value={t.testMethod} onChange={set("testMethod")} />
        <AreaField className="sm:col-span-2" label="Test Parameter" value={t.testParameter} onChange={set("testParameter")} />
        <AreaField className="sm:col-span-2" label="Special Instruction" value={t.specialInstruction} onChange={set("specialInstruction")} />
        <TextField label="Test START (Date / Time)" type="datetime-local" value={t.testStart} onChange={setDt("testStart")} />
        <TextField label="Test END (Date / Time)" type="datetime-local" value={t.testEnd} onChange={setDt("testEnd")} />
      </div>
      <fieldset className="rounded-md border border-dashed border-purple-300 p-4">
        <SectionTitle note={LMS_ADDITION_NOTE}>Scheduling</SectionTitle>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Planned Start" type="datetime-local" value={t.plannedStart} onChange={setDt("plannedStart")} />
          <TextField label="Planned End" type="datetime-local" value={t.plannedEnd} onChange={setDt("plannedEnd")} />
          <UserField label="Assigned Technician" value={t.assignedTechnicianId} users={users} onChange={(v) => patch((f) => void (f.testInfo.assignedTechnicianId = v))} />
          {t.testCategory === "ESD" ? (
            <div>
              <span className="mb-1 block text-sm font-medium">Test Category</span>
              <p className="rounded-md border border-border bg-muted px-3 py-2 text-sm" data-testid="category-fixed">
                ESD <span className="text-muted-foreground">(ESD form – fixed)</span>
              </p>
            </div>
          ) : (
            <SelectField
              label="Test Category"
              value={t.testCategory}
              onChange={(v) => patch((f) => void (f.testInfo.testCategory = v))}
              options={TEST_CATEGORIES.filter((c) => c !== "ESD").map((c) => ({ value: c, label: TEST_CATEGORY_LABEL[c] }))}
            />
          )}
        </div>
      </fieldset>
    </div>
  );
}
