import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { parseIsoScope, parseMasterList, parseStatus, readWorkbook } from "@/lib/master-list/parse";
import { importedItemsNotInFile } from "@/lib/master-list/match";
import { checkQuality, type QualityIssue } from "@/lib/master-list/quality";
import { findMasterListFile } from "./helpers";

describe("remark parsing", () => {
  it("reads ISO scope flags", () => {
    expect(parseIsoScope("ISO17025 Scope")).toBe("ISO_SCOPE");
    expect(parseIsoScope("\nNot ISO scope")).toBe("NOT_ISO_SCOPE");
    expect(parseIsoScope("Not ISO Scope\n")).toBe("NOT_ISO_SCOPE");
    expect(parseIsoScope("Digimatic Caliper")).toBe("NOT_STATED");
  });
  it("reads status", () => {
    expect(parseStatus("Equipment under maintenance.\nNot in use")).toBe("UNDER_MAINTENANCE");
    expect(parseStatus("Calibration In-Progress")).toBe("CALIBRATION_IN_PROGRESS");
    expect(parseStatus("For engineerng purpose only")).toBe("ENGINEERING_USE_ONLY");
    expect(parseStatus("VC Tool")).toBe("ACTIVE");
  });
});

const file = findMasterListFile();

describe.skipIf(!file)("real REL-L4-08 master list", () => {
  const { rows, fatal } = parseMasterList(readWorkbook(fs.readFileSync(file!)));
  const issues = checkQuality(rows);
  const has = (code: string, key: string) => issues.some((i: QualityIssue) => i.code === code && i.itemKey === key);

  it("reads 32 equipment + 44 tools + 2 sub-components", () => {
    expect(fatal).toEqual([]);
    const top = rows.filter((r) => !r.parentImportKey);
    expect(top.filter((r) => r.type === "EQUIPMENT")).toHaveLength(32);
    expect(top.filter((r) => r.type === "TOOL")).toHaveLength(44);
    const subs = rows.filter((r) => r.parentImportKey);
    expect(subs.map((r) => r.importKey)).toEqual(["UT01/2525-805", "UT01/2525-802"]);
  });

  it("never turns NA / - / blank into dates", () => {
    const mb04 = rows.find((r) => r.eqtId === "MB04")!;
    expect(mb04.calibrationDate).toBeNull();
    expect(mb04.calibrationDateRaw).toBe("-");
    const ac07 = rows.find((r) => r.eqtId === "AC07")!;
    expect(ac07.dueDate).toBeNull();
    expect(ac07.dueDateRaw).toBe("NA");
  });

  it("flags the vibration shaker: no Eqt ID and no interval", () => {
    const shaker = rows.find((r) => r.modelNo === "MPA403/M124M/GT500M")!;
    expect(shaker.eqtId).toBeNull();
    expect(has("MISSING_EQT_ID", shaker.importKey)).toBe(true);
    expect(has("MISSING_INTERVAL", shaker.importKey)).toBe(true);
  });

  it("flags UT01 load cells without Eqt ID", () => {
    expect(has("MISSING_EQT_ID", "UT01/2525-805")).toBe(true);
    expect(has("MISSING_EQT_ID", "UT01/2525-802")).toBe(true);
  });

  it("flags due dates inconsistent with calibration date + interval", () => {
    for (const id of ["HL03", "VB01", "DP05", "ES02"]) expect(has("DUE_DATE_MISMATCH", id), id).toBe(true);
  });

  it("flags tools with no calibration data, including the NA items", () => {
    for (const id of ["MB04", "SI01", "AC07", "AV01", "PS01", "PS02", "RT01", "SC01", "HV01", "SL01", "PH01", "PH02", "AN01"])
      expect(has("NO_CALIBRATION_DATA", id), id).toBe(true);
  });

  it("flags remarks that look like reference instruments", () => {
    for (const id of ["DP01", "DP02", "DP03", "DP04", "CC01", "MG01", "ST01", "WP03", "WP05", "WP06", "DP05", "DT01", "WP07"])
      expect(has("REFERENCE_INSTRUMENT_REMARK", id), id).toBe(true);
    const caliper = issues.find((i) => i.code === "REFERENCE_INSTRUMENT_REMARK" && i.itemKey === "DP01")!;
    expect(caliper.detail?.candidate).toBe("Digimatic Caliper");
    expect(caliper.detail?.referenceTools).toEqual(["DC01"]);
    // only the 4 measuring tools count; other remarks are not reference instruments
    expect(has("REFERENCE_INSTRUMENT_REMARK", "VB01")).toBe(false);
    expect(has("REFERENCE_INSTRUMENT_REMARK", "HV01")).toBe(false);
  });

  it("items share the calibration date of their reference tool in the current file", () => {
    expect(issues.filter((i) => i.code === "REFERENCE_CAL_DATE_DIFFERS")).toEqual([]);
  });

  it("ignores VC Tool remarks", () => {
    expect(issues.filter((i) => /vc tool/i.test(i.message))).toEqual([]);
  });

  it("flags a calibration date that differs from the reference tool", () => {
    const dp01 = rows.find((r) => r.eqtId === "DP01")!;
    const changed = rows.map((r) => (r === dp01 ? { ...r, calibrationDate: "2026-01-02" } : r));
    const flagged = checkQuality(changed).filter((i) => i.code === "REFERENCE_CAL_DATE_DIFFERS");
    expect(flagged.map((i) => [i.itemKey, i.detail?.referenceTool])).toEqual([["DP01", "DC01"]]);
  });

  it("does not flag correctly calculated due dates", () => {
    for (const id of ["CL01", "ES01", "GM01", "BR01", "UT01"]) expect(has("DUE_DATE_MISMATCH", id), id).toBe(false);
  });
});

const file2026 = findMasterListFile("2026");

describe.skipIf(!file2026 || !file)("REL-L4-08 master list 2026 (with Specification column)", () => {
  const { rows, fatal } = parseMasterList(readWorkbook(fs.readFileSync(file2026!)));
  const old = parseMasterList(readWorkbook(fs.readFileSync(file!))).rows;

  it("reads the new layout: Specification after Description, other columns unchanged", () => {
    expect(fatal).toEqual([]);
    expect(rows.filter((r) => r.type === "EQUIPMENT")).toHaveLength(28);
    expect(rows.filter((r) => r.type === "TOOL")).toHaveLength(44);
    const cl01 = rows.find((r) => r.eqtId === "CL01")!;
    expect(cl01.specification).toMatch(/^Temp : -70°C to 180°C/);
    expect(cl01.modelNo).toBe(old.find((r) => r.eqtId === "CL01")!.modelNo);
    expect(rows.find((r) => r.eqtId === "CL02")!.dueDate).toBe("2027-12-15");
  });

  it("lists previously imported items missing from the file (never hand-added ones)", () => {
    const existing = [
      ...old.map((r, i) => ({ id: `e${i}`, eqtId: r.eqtId, importKey: r.importKey, sourceSheet: r.sheet, deletedAt: null })),
      { id: "manual", eqtId: "NEW01", importKey: "NEW01", sourceSheet: null, deletedAt: null },
    ];
    const missing = importedItemsNotInFile(existing, rows).map((e) => e.eqtId ?? e.importKey);
    expect(missing.sort()).toEqual(["ES02", "HL01", "HL02", "UT01", "UT01/2525-802", "UT01/2525-805"].sort());
  });
});
