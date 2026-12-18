import { describe, expect, it } from "vitest";
import { mytLocalToUtc, utcToMytLocal } from "@/lib/dates";
import { checkEquipmentSelection } from "@/lib/jis/equipment-rules";
import { suggestJobNo, validateJobNoPattern } from "@/lib/jis/job-no";
import { allowedTransitions, canEditJob, canRemoveJob, pinCountErrors, transitionErrors, type JobForChecks } from "@/lib/jis/workflow";

describe("Job No. pattern", () => {
  it("is manual when empty", () => {
    expect(suggestJobNo("", "2026-12-14", [])).toBeNull();
  });
  it("validates tokens", () => {
    expect(validateJobNoPattern("REL-{YYYY}-{SEQ:4}")).toBeNull();
    expect(validateJobNoPattern("REL-{YYYY}")).toMatch(/exactly one/);
    expect(validateJobNoPattern("{FOO}-{SEQ}")).toMatch(/Unknown token/);
  });
  it("continues the running number for the same prefix", () => {
    expect(suggestJobNo("REL-{YYYY}-{SEQ:4}", "2026-12-14", ["REL-2026-0007", "REL-2025-0099", "OTHER"])).toBe("REL-2026-0008");
    expect(suggestJobNo("J{YY}{MM}/{SEQ}", "2027-01-02", [])).toBe("J2701/1");
  });
});

describe("MYT date-time conversion", () => {
  it("round-trips datetime-local values", () => {
    const utc = mytLocalToUtc("2026-12-11T08:30")!;
    expect(utc.toISOString()).toBe("2026-12-11T00:30:00.000Z");
    expect(utcToMytLocal(utc)).toBe("2026-12-11T08:30");
    expect(mytLocalToUtc("garbage")).toBeNull();
  });
});

describe("equipment selection rules", () => {
  const today = "2026-12-11";
  it("blocks overdue calibration", () => {
    expect(checkEquipmentSelection({ eqtId: "TS01", status: "ACTIVE", dueDate: "2026-10-21" }, today, null).kind).toBe("BLOCK");
  });
  it("blocks Under Maintenance / Not in use / away for calibration", () => {
    for (const status of ["UNDER_MAINTENANCE", "NOT_IN_USE", "CALIBRATION_IN_PROGRESS"] as const)
      expect(checkEquipmentSelection({ eqtId: "X", status, dueDate: "2030-01-01" }, today, null).kind).toBe("BLOCK");
  });
  it("warns when the due date falls before Planned End", () => {
    const r = checkEquipmentSelection({ eqtId: "CL02", status: "ACTIVE", dueDate: "2026-12-15" }, today, "2026-12-20");
    expect(r.kind).toBe("WARN");
    expect(checkEquipmentSelection({ eqtId: "CL02", status: "ACTIVE", dueDate: "2026-12-15" }, today, "2026-12-14").kind).toBe("OK");
  });
  it("labels engineering-use items as not for accredited results", () => {
    const r = checkEquipmentSelection({ eqtId: "TH02", status: "ENGINEERING_USE_ONLY", dueDate: "2025-07-10" }, today, null);
    expect(r).toMatchObject({ kind: "OK", notForAccredited: true });
  });
});

const ready: JobForChecks = {
  jobNo: "J1",
  testCategory: "ESD",
  testStart: new Date("2026-12-10T01:00:00Z"),
  testEnd: new Date("2026-12-10T05:00:00Z"),
  equipment: [{ label: "ES01", blockReason: null, warnReason: null, reasonGiven: null }],
  esd: { cdTestPointCount: 2, adTestPointCount: 1 },
  cdPins: 2,
  adPins: 1,
};

describe("workflow", () => {
  it("only Engineer+ can verify", () => {
    expect(allowedTransitions("TEST_COMPLETED", "TECHNICIAN", null).map((t) => t.to)).not.toContain("VERIFIED");
    expect(allowedTransitions("TEST_COMPLETED", "ENGINEER", null).map((t) => t.to)).not.toContain("VERIFIED");
    expect(allowedTransitions("TEST_COMPLETED", "LAB_MANAGER", null).map((t) => t.to)).toContain("VERIFIED");
    expect(allowedTransitions("TEST_COMPLETED", "ADMIN", null).map((t) => t.to)).toContain("VERIFIED");
  });
  it("verified records cannot be edited and offer no further edits except close", () => {
    expect(canEditJob({ status: "VERIFIED", lockedAt: new Date(), createdById: "u1", assignedTechnicianId: null }, { id: "u1", role: "ADMIN" })).toBe(false);
    expect(allowedTransitions("VERIFIED", "ENGINEER", null).map((t) => t.to)).toEqual(["CLOSED"]);
  });
  it("technicians edit their own or assigned JIS only", () => {
    const job = { status: "DRAFT" as const, lockedAt: null, createdById: "a", assignedTechnicianId: "b" };
    expect(canEditJob(job, { id: "a", role: "TECHNICIAN" })).toBe(true);
    expect(canEditJob(job, { id: "b", role: "TECHNICIAN" })).toBe(true);
    expect(canEditJob(job, { id: "c", role: "TECHNICIAN" })).toBe(false);
    expect(canEditJob(job, { id: "c", role: "ENGINEER" })).toBe(true);
  });
  it("on hold resumes to the previous status", () => {
    expect(allowedTransitions("ON_HOLD", "TECHNICIAN", "IN_TEST").map((t) => t.to)).toContain("IN_TEST");
  });
  it("passes a complete ESD job", () => {
    expect(transitionErrors("TEST_COMPLETED", ready)).toEqual([]);
  });
  it("requires pin counts to match the number of test points", () => {
    expect(pinCountErrors({ cdTestPointCount: 3, adTestPointCount: 1 }, 2, 1)).toEqual([
      "Contact Discharge: 2 pin(s) placed on the drawings but “CD No. of Test Point” is 3.",
    ]);
    expect(transitionErrors("VERIFIED", { ...ready, adPins: 0 })).toHaveLength(1);
  });
  it("requires blocked equipment to be removed and warn reasons to be given", () => {
    const errs = transitionErrors("IN_TEST", {
      ...ready,
      equipment: [
        { label: "TS01", blockReason: "Calibration overdue", warnReason: null, reasonGiven: null },
        { label: "CL02", blockReason: null, warnReason: "Due before end.", reasonGiven: "" },
      ],
    });
    expect(errs).toHaveLength(2);
  });
  it("requires END after START", () => {
    expect(transitionErrors("TEST_COMPLETED", { ...ready, testEnd: ready.testStart })).toContain("Test END must be after Test START.");
  });
});

describe("canRemoveJob", () => {
  const tech = { id: "t1", role: "TECHNICIAN" as const };
  const other = { id: "t2", role: "TECHNICIAN" as const };
  const lm = { id: "m1", role: "LAB_MANAGER" as const };
  const job = (status: "DRAFT" | "CANCELLED" | "REGISTERED" | "VERIFIED", lockedAt: Date | null = null) => ({ status, lockedAt, createdById: "t1" });

  it("lets the creator remove their own Draft, but not someone else's", () => {
    expect(canRemoveJob(job("DRAFT"), tech)).toBe(true);
    expect(canRemoveJob(job("DRAFT"), other)).toBe(false);
  });
  it("lets only a Lab Manager+ remove a Cancelled job", () => {
    expect(canRemoveJob(job("CANCELLED"), tech)).toBe(false);
    expect(canRemoveJob(job("CANCELLED"), lm)).toBe(true);
  });
  it("never allows removing active, verified or locked jobs", () => {
    expect(canRemoveJob(job("REGISTERED"), lm)).toBe(false);
    expect(canRemoveJob(job("VERIFIED", new Date()), lm)).toBe(false);
    expect(canRemoveJob(job("DRAFT", new Date()), lm)).toBe(false);
  });
});
