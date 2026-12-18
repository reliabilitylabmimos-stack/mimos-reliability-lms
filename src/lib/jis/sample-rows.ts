// Sample rows in "TEST SAMPLE Incoming Inspection" follow Quantity (step 1).
// Pure functions: used by the editor (add/trim rows) and the server (tidy up).

/** Most sample rows created from Quantity (a screen limit, not a test rule). */
export const MAX_SAMPLE_ROWS = 100;

export interface SampleRowLike {
  id: string;
  testHour: string;
  clientUnitId: string;
  testUnitId: string;
  labTempC: string;
  labHumidityRh: string;
  labAtmPressKpa: string;
  pictureTaken: boolean | null;
  inspectionVisual: string;
  inspectionFunctional: string;
}

/** Nothing entered by a person (Date, No and Performed By are pre-filled, so they don't count). */
export function isBlankRow(r: SampleRowLike, hasPhotos: boolean): boolean {
  return (
    !hasPhotos &&
    r.pictureTaken === null &&
    [r.testHour, r.clientUnitId, r.testUnitId, r.labTempC, r.labHumidityRh, r.labAtmPressKpa, r.inspectionVisual, r.inspectionFunctional].every((v) => !v.trim())
  );
}

/** Number of rows Quantity asks for (0 when Quantity is empty). */
export function targetRowCount(quantity: string): number {
  const q = Number.parseInt(quantity, 10);
  return Number.isFinite(q) && q > 0 ? Math.min(q, MAX_SAMPLE_ROWS) : 0;
}

/**
 * Rows after matching Quantity: missing rows are added at the end; extra rows
 * are dropped from the end only while they are blank (a filled-in row is never
 * dropped). Returns null when nothing changes.
 */
export function rowsForQuantity<R extends SampleRowLike>(rows: R[], quantity: string, hasPhotos: (id: string) => boolean, makeRow: (no: number) => R): R[] | null {
  const target = targetRowCount(quantity);
  if (rows.length < target) return [...rows, ...Array.from({ length: target - rows.length }, (_, i) => makeRow(rows.length + i + 1))];
  let end = rows.length;
  while (end > target && isBlankRow(rows[end - 1], hasPhotos(rows[end - 1].id))) end--;
  return end === rows.length ? null : rows.slice(0, end);
}
