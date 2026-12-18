// JIS workflow: Draft → Registered → Sample Received → In Test → Test Completed
// → Verified (locked) → Closed, plus On Hold and Cancelled.
import type { JobStatus, Role } from "@/generated/prisma/enums";
import { hasRole } from "@/lib/roles";

export const STATUS_LABEL: Record<JobStatus, string> = {
  DRAFT: "Draft",
  REGISTERED: "Registered",
  SAMPLE_RECEIVED: "Sample Received",
  IN_TEST: "In Test",
  TEST_COMPLETED: "Test Completed",
  VERIFIED: "Verified",
  CLOSED: "Closed",
  ON_HOLD: "On Hold",
  CANCELLED: "Cancelled",
};

export const STATUS_TONE: Record<JobStatus, "gray" | "blue" | "amber" | "green" | "purple" | "red" | "yellow"> = {
  DRAFT: "gray",
  REGISTERED: "blue",
  SAMPLE_RECEIVED: "blue",
  IN_TEST: "amber",
  TEST_COMPLETED: "yellow",
  VERIFIED: "green",
  CLOSED: "purple",
  ON_HOLD: "gray",
  CANCELLED: "red",
};

const FORWARD: Partial<Record<JobStatus, JobStatus>> = {
  DRAFT: "REGISTERED",
  REGISTERED: "SAMPLE_RECEIVED",
  SAMPLE_RECEIVED: "IN_TEST",
  IN_TEST: "TEST_COMPLETED",
  TEST_COMPLETED: "VERIFIED",
  VERIFIED: "CLOSED",
};

export const LOCKED_STATUSES: JobStatus[] = ["VERIFIED", "CLOSED"];
export const FINAL_STATUSES: JobStatus[] = ["VERIFIED", "CLOSED", "CANCELLED"];

export interface TransitionOption {
  to: JobStatus;
  label: string;
  needsReason: boolean;
}

/** Status changes the user may request from the current status (unlock is separate). */
export function allowedTransitions(status: JobStatus, role: Role, statusBeforeHold: JobStatus | null): TransitionOption[] {
  const out: TransitionOption[] = [];
  const next = FORWARD[status];
  if (next) {
    // Verifying (and locking) a JIS is for Lab Managers and Admins only; closing needs an Engineer or above.
    const minRole = next === "VERIFIED" ? "LAB_MANAGER" : next === "CLOSED" ? "ENGINEER" : null;
    if (!minRole || hasRole(role, minRole))
      out.push({
        to: next,
        label: next === "TEST_COMPLETED" ? "Submit (Test Completed)" : next === "VERIFIED" ? "Verify and lock" : `Mark ${STATUS_LABEL[next]}`,
        needsReason: false,
      });
  }
  if (status === "TEST_COMPLETED") out.push({ to: "IN_TEST", label: "Return to In Test", needsReason: true });
  if (status === "ON_HOLD" && statusBeforeHold) out.push({ to: statusBeforeHold, label: `Resume (${STATUS_LABEL[statusBeforeHold]})`, needsReason: false });
  if (["REGISTERED", "SAMPLE_RECEIVED", "IN_TEST", "TEST_COMPLETED"].includes(status))
    out.push({ to: "ON_HOLD", label: "Put on hold", needsReason: true });
  // Technicians may cancel only their own drafts; after that it needs an Engineer or above.
  if (!FINAL_STATUSES.includes(status) && (status === "DRAFT" || hasRole(role, "ENGINEER")))
    out.push({ to: "CANCELLED", label: "Cancel job", needsReason: true });
  return out;
}

export interface JobForChecks {
  jobNo: string | null;
  testCategory: string | null;
  testStart: Date | null;
  testEnd: Date | null;
  equipment: { label: string; blockReason: string | null; warnReason: string | null; reasonGiven: string | null }[];
  esd: { cdTestPointCount: number | null; adTestPointCount: number | null } | null;
  cdPins: number;
  adPins: number;
}

/** Pin count must equal "CD/AD No. of Test Point". Returns error messages. */
export function pinCountErrors(esd: JobForChecks["esd"], cdPins: number, adPins: number): string[] {
  const errs: string[] = [];
  if (!esd) return ["Appendix B is required for ESD tests."];
  if (esd.cdTestPointCount === null) errs.push("Enter “CD No. of Test Point”.");
  else if (esd.cdTestPointCount !== cdPins)
    errs.push(`Contact Discharge: ${cdPins} pin(s) placed on the drawings but “CD No. of Test Point” is ${esd.cdTestPointCount}.`);
  if (esd.adTestPointCount === null) errs.push("Enter “AD No. of Test Point”.");
  else if (esd.adTestPointCount !== adPins)
    errs.push(`Air Discharge: ${adPins} pin(s) placed on the drawings but “AD No. of Test Point” is ${esd.adTestPointCount}.`);
  return errs;
}

/** What must be true before entering `to`. Returns error messages (empty = OK). */
export function transitionErrors(to: JobStatus, job: JobForChecks): string[] {
  const errs: string[] = [];
  const needsTestReady = ["IN_TEST", "TEST_COMPLETED", "VERIFIED"].includes(to);
  const needsResults = ["TEST_COMPLETED", "VERIFIED"].includes(to);

  if (to !== "CANCELLED" && to !== "ON_HOLD" && !job.jobNo?.trim()) errs.push("Enter the Job No.");
  if (needsTestReady) {
    if (!job.testCategory) errs.push("Select the Test Category.");
    if (job.equipment.length === 0) errs.push("Select at least one Equipment ID.");
    for (const e of job.equipment) {
      if (e.blockReason) errs.push(`${e.label}: ${e.blockReason}`);
      if (e.warnReason && !e.reasonGiven?.trim()) errs.push(`${e.label}: ${e.warnReason} Give a reason to use it.`);
    }
  }
  if (needsResults) {
    if (!job.testStart) errs.push("Enter Test START date and time.");
    if (!job.testEnd) errs.push("Enter Test END date and time.");
    if (job.testStart && job.testEnd && job.testEnd <= job.testStart) errs.push("Test END must be after Test START.");
    if (job.testCategory === "ESD") errs.push(...pinCountErrors(job.esd, job.cdPins, job.adPins));
  }
  return errs;
}

/**
 * Who may remove a JIS from the list (soft delete with reason; the record and
 * its audit trail are kept). Only Draft or Cancelled jobs: a Lab Manager/Admin
 * any of them, otherwise the person who created the Draft.
 */
export function canRemoveJob(job: { status: JobStatus; lockedAt: Date | null; createdById: string }, user: { id: string; role: Role }): boolean {
  if (job.lockedAt || (job.status !== "DRAFT" && job.status !== "CANCELLED")) return false;
  if (hasRole(user.role, "LAB_MANAGER")) return true;
  return job.status === "DRAFT" && job.createdById === user.id;
}

/** Who may edit the JIS content. */
export function canEditJob(
  job: { status: JobStatus; lockedAt: Date | null; createdById: string; assignedTechnicianId: string | null },
  user: { id: string; role: Role },
): boolean {
  if (job.lockedAt || LOCKED_STATUSES.includes(job.status) || job.status === "CANCELLED") return false;
  if (hasRole(user.role, "ENGINEER")) return true;
  return job.createdById === user.id || job.assignedTechnicianId === user.id;
}
