import { describe, expect, it } from "vitest";
import { addYears, diffDays, excelSerialToIso, formatDateTime, formatIsoDate, isIsoDate, todayMyt } from "@/lib/dates";

describe("dates", () => {
  it("converts Excel serials from the master list", () => {
    expect(excelSerialToIso(46371)).toBe("2026-12-15"); // CL02 due date
    expect(excelSerialToIso(46387)).toBe("2026-12-31");
    expect(excelSerialToIso(45588)).toBe("2024-10-23");
  });

  it("adds years keeping the calendar date (REL-L4-08 convention)", () => {
    expect(addYears("2026-10-12", 1)).toBe("2027-10-12");
    expect(addYears("2024-02-29", 1)).toBe("2025-02-28");
    expect(addYears("2026-06-03", 3)).toBe("2029-06-03");
  });

  it("counts days", () => {
    expect(diffDays("2026-12-11", "2026-12-15")).toBe(4);
    expect(diffDays("2026-12-11", "2026-12-10")).toBe(-1);
  });

  it("uses MYT for today: 23:30 UTC on 10 Dec is 11 Dec in Malaysia", () => {
    expect(todayMyt(new Date("2026-12-10T23:30:00Z"))).toBe("2026-12-11");
    expect(todayMyt(new Date("2026-12-10T15:59:00Z"))).toBe("2026-12-10");
  });

  it("formats DD/MM/YYYY and 24h time in MYT", () => {
    expect(formatIsoDate("2026-12-31")).toBe("31/12/2026");
    expect(formatDateTime(new Date("2026-12-10T23:30:00Z"))).toBe("11/12/2026 07:30");
  });

  it("validates ISO dates", () => {
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("2028-02-29")).toBe(true);
  });
});
