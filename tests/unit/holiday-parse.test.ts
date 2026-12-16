import { describe, expect, it } from "vitest";
import { parseHolidayDate, parseHolidayGrid } from "@/lib/holidays/parse";

describe("parseHolidayDate", () => {
  it("reads DD/MM/YYYY day-first, ISO, '5 Jan 2027' and Excel serials", () => {
    expect(parseHolidayDate("05/01/2027")).toBe("2027-01-05");
    expect(parseHolidayDate("5-1-2027")).toBe("2027-01-05");
    expect(parseHolidayDate("2027-01-05")).toBe("2027-01-05");
    expect(parseHolidayDate("5 January 2027")).toBe("2027-01-05");
    expect(parseHolidayDate(46392)).toBe("2027-01-05");
  });
  it("rejects impossible or unclear dates", () => {
    expect(parseHolidayDate("31/02/2027")).toBeNull();
    expect(parseHolidayDate("01/13/2027")).toBeNull();
    expect(parseHolidayDate("next Monday")).toBeNull();
    expect(parseHolidayDate(5)).toBeNull();
  });
});

describe("parseHolidayGrid", () => {
  it("finds the Date / Holiday columns from the header, skips blank rows, reports bad rows", () => {
    const grid = [
      ["Public holidays 2027"],
      ["No", "Holiday", "Date"],
      [1, "Holiday A", "05/01/2027"],
      [null, null, null],
      [2, "Holiday B", 46393],
      [3, "Holiday C", "31/02/2027"],
      [4, "", "07/01/2027"],
      [5, "Holiday A again", "05/01/2027"],
    ];
    const r = parseHolidayGrid(grid);
    expect(r.rows).toEqual([
      { date: "2027-01-05", name: "Holiday A" },
      { date: "2027-01-06", name: "Holiday B" },
    ]);
    expect(r.errors.map((e) => e.row)).toEqual([6, 7, 8]);
    expect(r.errors[2].message).toMatch(/Same date as row 3/);
  });
  it("without a header uses column A = date, column B = name", () => {
    expect(parseHolidayGrid([["01/05/2027", "Holiday X"]]).rows).toEqual([{ date: "2027-05-01", name: "Holiday X" }]);
  });
});
