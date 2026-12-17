import { describe, expect, it } from "vitest";
import { buildDigest, digestSubject, type DigestItem } from "@/lib/calibration/digest";
import { computeDueDate, validateCalibrationInput } from "@/lib/calibration/record-rules";
import { emailTargets, recipientsFor, type RecipientUser } from "@/lib/calibration/recipients";
import { currentStage, triggerKey } from "@/lib/calibration/triggers";
import { cronAuthorized } from "@/lib/cron-auth";
import { addDays } from "@/lib/dates";

const today = "2026-12-11";
const active = (daysAhead: number) => ({ status: "ACTIVE" as const, dueDate: addDays(today, daysAhead) });

describe("notification triggers", () => {
  it("fires at 30, 14 and 7 days, on the due date, then weekly while overdue", () => {
    expect(currentStage(active(31), today)).toBeNull();
    expect(currentStage(active(30), today)?.type).toBe("DAYS_30");
    expect(currentStage(active(15), today)?.type).toBe("DAYS_30");
    expect(currentStage(active(14), today)?.type).toBe("DAYS_14");
    expect(currentStage(active(8), today)?.type).toBe("DAYS_14");
    expect(currentStage(active(7), today)?.type).toBe("DAYS_7");
    expect(currentStage(active(1), today)?.type).toBe("DAYS_7");
    expect(currentStage(active(0), today)?.type).toBe("DUE_DATE");
    expect(currentStage(active(-1), today)).toMatchObject({ type: "OVERDUE_WEEKLY", overdueWeek: 0 });
    expect(currentStage(active(-7), today)).toMatchObject({ type: "OVERDUE_WEEKLY", overdueWeek: 0 });
    expect(currentStage(active(-8), today)).toMatchObject({ type: "OVERDUE_WEEKLY", overdueWeek: 1 });
    expect(currentStage(active(-15), today)).toMatchObject({ type: "OVERDUE_WEEKLY", overdueWeek: 2 });
  });

  it("gives each day of a stage the same key, so a stage fires only once", () => {
    const keys = new Set<string>();
    for (let d = 30; d >= 15; d--) keys.add(triggerKey("eq1", addDays(today, 30), currentStage({ status: "ACTIVE", dueDate: addDays(today, 30) }, addDays(today, 30 - d))!));
    expect(keys.size).toBe(1);
    // overdue: one key per week
    const due = "2026-12-01";
    const weekly = new Set<string>();
    for (let d = 1; d <= 21; d++) weekly.add(triggerKey("eq1", due, currentStage({ status: "ACTIVE", dueDate: due }, addDays(due, d))!));
    expect(weekly.size).toBe(3);
  });

  it("a missed daily run still fires the current stage", () => {
    // run on day 30 missed; next run on day 20 is still within the 30-day stage
    expect(currentStage(active(20), today)?.type).toBe("DAYS_30");
  });

  it("a new calibration (new due date) starts a fresh cycle", () => {
    expect(triggerKey("eq1", "2026-12-20", { type: "DAYS_30", overdueWeek: 0 })).not.toBe(triggerKey("eq1", "2027-12-20", { type: "DAYS_30", overdueWeek: 0 }));
  });

  it("no reminders for out-of-service, engineering-use, no-calibration-required or no-data items", () => {
    for (const status of ["UNDER_MAINTENANCE", "NOT_IN_USE", "CALIBRATION_IN_PROGRESS", "ENGINEERING_USE_ONLY", "NO_CALIBRATION_REQUIRED"] as const)
      expect(currentStage({ status, dueDate: addDays(today, -3) }, today)).toBeNull();
    expect(currentStage({ status: "ACTIVE", dueDate: null }, today)).toBeNull();
  });
});

describe("recipients", () => {
  const users: RecipientUser[] = [
    { id: "lm", name: "LM", email: "lm@x.my", role: "LAB_MANAGER", emailNotifications: false },
    { id: "eng", name: "Eng", email: "eng@x.my", role: "ENGINEER", emailNotifications: true },
    { id: "eng-off", name: "Eng2", email: "eng2@x.my", role: "ENGINEER", emailNotifications: false },
    { id: "tech", name: "Tech", email: "tech@x.my", role: "TECHNICIAN", emailNotifications: true },
    { id: "owner", name: "Owner", email: "Owner@X.my", role: "TECHNICIAN", emailNotifications: true },
    { id: "noemail", name: "No e-mail", email: null, role: "ENGINEER", emailNotifications: true },
  ];

  it("defaults to Lab Managers + owner + all Engineers", () => {
    const r = recipientsFor({ id: "eq", ownerId: "owner" }, false, users, []);
    expect(r.map((x) => x.userId).sort()).toEqual(["eng", "eng-off", "lm", "noemail", "owner"]);
    expect(r.find((x) => x.userId === "owner")?.email).toBe("owner@x.my");
  });

  it("respects the personal e-mail preference, except Lab Managers for Overdue", () => {
    const due = recipientsFor({ id: "eq", ownerId: null }, false, users, []);
    expect(due.find((x) => x.userId === "lm")?.email).toBeNull();
    expect(due.find((x) => x.userId === "eng-off")?.email).toBeNull();
    const overdue = recipientsFor({ id: "eq", ownerId: null }, true, users, []);
    expect(overdue.find((x) => x.userId === "lm")?.email).toBe("lm@x.my");
    expect(overdue.find((x) => x.userId === "eng-off")?.email).toBeNull();
  });

  it("users without an e-mail get in-app only", () => {
    const r = recipientsFor({ id: "eq", ownerId: null }, false, users, []);
    expect(r.find((x) => x.userId === "noemail")).toEqual({ userId: "noemail", email: null });
  });

  it("adds per-item and all-item extras without duplicate e-mails", () => {
    const r = recipientsFor({ id: "eq", ownerId: null }, false, users, [
      { equipmentId: "eq", userId: "tech", email: null },
      { equipmentId: null, userId: null, email: "QA@x.my" },
      { equipmentId: "other", userId: null, email: "nope@x.my" },
      { equipmentId: null, userId: null, email: "eng@x.my" },
    ]);
    expect(r.find((x) => x.userId === "tech")?.email).toBe("tech@x.my");
    expect(r.filter((x) => x.email === "qa@x.my")).toHaveLength(1);
    expect(r.some((x) => x.email === "nope@x.my")).toBe(false);
    expect(r.filter((x) => x.email === "eng@x.my")).toHaveLength(1);
  });
});

describe("digest e-mail", () => {
  const items: DigestItem[] = [
    { equipmentId: "a1", eqtId: "DP01", description: "Digital pressure gauge", dueDate: "2026-12-20", daysRemaining: 9, isoScope: "ISO_SCOPE" },
    { equipmentId: "a2", eqtId: "TS01", description: "Thermal shock <chamber>", dueDate: "2026-12-01", daysRemaining: -10, isoScope: "NOT_STATED" },
  ];

  it("uses the required subject", () => {
    expect(digestSubject(2)).toBe("[MIMOS Reliability Lab] Calibration due – 2 item(s)");
  });

  it("lists Eqt ID, description, due date, days remaining, ISO scope and a link; overdue first; HTML escaped", () => {
    const d = buildDigest(items, "https://lms.example/");
    expect(d.subject).toBe("[MIMOS Reliability Lab] Calibration due – 2 item(s)");
    expect(d.text.indexOf("TS01")).toBeLessThan(d.text.indexOf("DP01"));
    expect(d.text).toContain("DP01 | Digital pressure gauge | due 20/12/2026 | 9 day(s) | ISO 17025 scope | https://lms.example/equipment/a1");
    expect(d.text).toContain("10 day(s) OVERDUE");
    expect(d.html).toContain("Thermal shock &lt;chamber&gt;");
    expect(d.html).toContain('href="https://lms.example/equipment/a2"');
  });

  it("contains equipment data only (no job or customer fields)", () => {
    const d = buildDigest(items, "https://lms.example");
    for (const word of ["Job", "Client", "PO No", "Customer"]) expect(d.text + d.html).not.toContain(word);
  });
});

describe("cron authorisation", () => {
  const secret = "0123456789abcdef0123";
  it("accepts only the exact bearer secret", () => {
    expect(cronAuthorized(`Bearer ${secret}`, secret)).toBe(true);
    expect(cronAuthorized(null, secret)).toBe(false);
    expect(cronAuthorized(`Bearer ${secret}x`, secret)).toBe(false);
    expect(cronAuthorized(secret, secret)).toBe(false);
    expect(cronAuthorized("Bearer ", "")).toBe(false);
    expect(cronAuthorized("Bearer short", "short")).toBe(false);
  });
});

describe("new calibration record", () => {
  it("due date = calibration date + interval", () => {
    expect(computeDueDate("2026-12-12", 1)).toBe("2027-12-12");
    expect(computeDueDate("2024-02-29", 1)).toBe("2025-02-28");
    expect(computeDueDate("2026-01-31", 0.5)).toBe("2026-07-31");
    expect(computeDueDate("2026-01-31", null)).toBeNull();
  });

  it("needs a reason when the due date is changed or cannot be calculated", () => {
    const base = { calibrationDate: "2026-12-01", intervalYears: "1", dueDate: "2027-12-01", overrideReason: "" };
    expect(validateCalibrationInput(base, "2026-12-11").errors).toEqual({});
    expect(validateCalibrationInput({ ...base, dueDate: "2027-06-01" }, "2026-12-11").errors.overrideReason).toBeTruthy();
    expect(validateCalibrationInput({ ...base, dueDate: "2027-06-01", overrideReason: "Per certificate" }, "2026-12-11").errors).toEqual({});
    expect(validateCalibrationInput({ ...base, intervalYears: "" }, "2026-12-11").errors.overrideReason).toBeTruthy();
  });

  it("rejects future calibration dates and due dates before calibration", () => {
    expect(validateCalibrationInput({ calibrationDate: "2026-12-12", intervalYears: "1", dueDate: "2027-12-12", overrideReason: "" }, "2026-12-11").errors.calibrationDate).toBeTruthy();
    expect(validateCalibrationInput({ calibrationDate: "2026-12-01", intervalYears: "1", dueDate: "2026-11-01", overrideReason: "x x x x" }, "2026-12-11").errors.dueDate).toBeTruthy();
  });
});

describe("emailTargets (group mailbox)", () => {
  const recipients = [
    { userId: "u1", email: "lm@example.invalid" },
    { userId: "u2", email: null },
    { userId: null, email: "extra@example.invalid" },
  ];
  it("without a group address, each recipient's own e-mail", () => {
    expect(emailTargets(recipients, [])).toEqual([
      { email: "lm@example.invalid", userId: "u1" },
      { email: "extra@example.invalid", userId: null },
    ]);
  });
  it("with a group address, only the group address (no personal copies)", () => {
    expect(emailTargets(recipients, ["Group@Example.invalid"])).toEqual([{ email: "group@example.invalid", userId: null }]);
  });
});
