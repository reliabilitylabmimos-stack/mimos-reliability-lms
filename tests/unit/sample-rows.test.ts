import { describe, expect, it } from "vitest";
import { isBlankRow, MAX_SAMPLE_ROWS, rowsForQuantity, targetRowCount, type SampleRowLike } from "@/lib/jis/sample-rows";

const blank = (id: string): SampleRowLike => ({
  id,
  testHour: "",
  clientUnitId: "",
  testUnitId: "",
  labTempC: "",
  labHumidityRh: "",
  labAtmPressKpa: "",
  pictureTaken: null,
  inspectionVisual: "",
  inspectionFunctional: "",
});
const make = (no: number) => blank(`new${no}`);
const noPhotos = () => false;

describe("sample rows follow Quantity", () => {
  it("reads Quantity", () => {
    expect(targetRowCount("")).toBe(0);
    expect(targetRowCount("0")).toBe(0);
    expect(targetRowCount("3")).toBe(3);
    expect(targetRowCount("5000")).toBe(MAX_SAMPLE_ROWS);
  });

  it("adds missing rows at the end, numbered on", () => {
    const out = rowsForQuantity([blank("a")], "3", noPhotos, make)!;
    expect(out.map((r) => r.id)).toEqual(["a", "new2", "new3"]);
  });

  it("does nothing when the count already matches", () => {
    expect(rowsForQuantity([blank("a"), blank("b")], "2", noPhotos, make)).toBeNull();
  });

  it("drops only blank rows from the end when Quantity goes down", () => {
    const rows = [blank("a"), { ...blank("b"), testUnitId: "TU-2" }, blank("c"), blank("d")];
    expect(rowsForQuantity(rows, "1", noPhotos, make)!.map((r) => r.id)).toEqual(["a", "b"]);
    expect(rowsForQuantity(rows, "", noPhotos, make)!.map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("never drops a row with an entry or a photo", () => {
    expect(rowsForQuantity([blank("a"), { ...blank("b"), pictureTaken: false }], "1", noPhotos, make)).toBeNull();
    expect(rowsForQuantity([blank("a"), blank("b")], "1", (id) => id === "b", make)).toBeNull();
    expect(isBlankRow({ ...blank("x"), inspectionVisual: " " }, false)).toBe(true);
    expect(isBlankRow({ ...blank("x"), labTempC: "23" }, false)).toBe(false);
  });
});
