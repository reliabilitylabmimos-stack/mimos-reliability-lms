import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { calibrationStatus } from "@/lib/calibration/status";
import { parseMasterList, readWorkbook } from "@/lib/master-list/parse";
import { findMasterListFile } from "./helpers";

describe("calibrationStatus (synthetic)", () => {
  const today = "2026-12-11";
  const active = (dueDate: string | null) => calibrationStatus({ status: "ACTIVE", dueDate }, today);

  it("buckets by days remaining", () => {
    expect(active("2026-12-10")).toEqual({ status: "OVERDUE", daysRemaining: -1 });
    expect(active("2026-12-11")).toEqual({ status: "DUE_30", daysRemaining: 0 });
    expect(active("2027-01-10")).toEqual({ status: "DUE_30", daysRemaining: 30 });
    expect(active("2027-01-11")).toEqual({ status: "DUE_60", daysRemaining: 31 });
    expect(active("2027-02-09")).toEqual({ status: "DUE_60", daysRemaining: 60 });
    expect(active("2027-02-10")).toEqual({ status: "VALID", daysRemaining: 61 });
    expect(active(null)).toEqual({ status: "NO_CAL_DATA", daysRemaining: null });
  });

  it("never reports out-of-service or engineering-use items as overdue", () => {
    expect(calibrationStatus({ status: "UNDER_MAINTENANCE", dueDate: "2020-01-01" }, today).status).toBe("OUT_OF_SERVICE");
    expect(calibrationStatus({ status: "NOT_IN_USE", dueDate: "2020-01-01" }, today).status).toBe("OUT_OF_SERVICE");
    expect(calibrationStatus({ status: "CALIBRATION_IN_PROGRESS", dueDate: "2020-01-01" }, today).status).toBe("OUT_OF_SERVICE");
    expect(calibrationStatus({ status: "ENGINEERING_USE_ONLY", dueDate: "2020-01-01" }, today).status).toBe("NO_CAL_REQUIRED");
    expect(calibrationStatus({ status: "NO_CALIBRATION_REQUIRED", dueDate: null }, today).status).toBe("NO_CAL_REQUIRED");
  });
});

const file = findMasterListFile();

describe.skipIf(!file)("calibration status on the real master list, today = 11/12/2026", () => {
  const { rows } = parseMasterList(readWorkbook(fs.readFileSync(file!)));
  const today = "2026-12-11";
  const ids = (status: string) =>
    rows
      .filter((r) => calibrationStatus({ status: r.status, dueDate: r.dueDate }, today).status === status)
      .map((r) => r.eqtId ?? r.importKey)
      .sort();

  it("Due ≤ 30 days", () => {
    expect(ids("DUE_30")).toEqual(
      ["CL02", "DP01", "DP02", "DP03", "DP04", "MT03", "DC01", "CC01", "MG01", "CR01", "FG01", "ST01", "WP03"].sort(),
    );
  });

  it("Overdue", () => {
    expect(ids("OVERDUE")).toEqual(["TS01", "SS01", "SR01", "WP05", "WP06", "ES03", "MM04"].sort());
  });

  it("lists under-maintenance and engineering-use items separately", () => {
    expect(ids("OUT_OF_SERVICE")).toEqual(
      ["HL01", "HL02", "UT01", "UT01/2525-805", "UT01/2525-802", "MS01"].sort(),
    );
    expect(ids("NO_CAL_REQUIRED")).toEqual(
      ["AC05", "AC06", "AC07", "AV01", "PS01", "PS02", "RT01", "SC01", "TH02", "TH04", "SL01", "AN01", "CM01"].sort(),
    );
  });
});
