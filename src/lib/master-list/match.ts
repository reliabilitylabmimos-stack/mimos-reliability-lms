// Matching master-list rows to items already in the LMS (pure; no database access).
import type { MasterListRow } from "./parse";

export function legacyKeys(row: MasterListRow): string[] {
  // Keys an item had before it got an Eqt ID, so adding an ID later updates instead of duplicating.
  const prefix = row.type === "EQUIPMENT" ? "EQT" : "TOOL";
  const keys = [`${prefix}:${row.modelNo ?? `row${row.row}`}`];
  if (row.parentImportKey) keys.push(`${row.parentImportKey}/${row.modelNo ?? `row${row.row}`}`);
  return keys;
}

type ExistingItem = { id: string; eqtId: string | null; importKey: string; sourceSheet: string | null; deletedAt: Date | null };

/** Does this file row refer to that existing item (same Eqt ID, import key or former key)? */
function rowMatches(row: MasterListRow, e: ExistingItem): boolean {
  if (row.eqtId && e.eqtId && row.eqtId.toUpperCase() === e.eqtId.toUpperCase()) return true;
  return e.importKey === row.importKey || legacyKeys(row).includes(e.importKey);
}

/**
 * Active items that came from an earlier master-list import but are not in
 * this file. Items added by hand in the LMS (no source sheet) are never listed.
 */
export function importedItemsNotInFile<T extends ExistingItem>(existing: T[], rows: MasterListRow[]): T[] {
  return existing.filter((e) => !e.deletedAt && e.sourceSheet !== null && !rows.some((r) => rowMatches(r, e)));
}
