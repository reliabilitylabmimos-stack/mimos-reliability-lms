import fs from "node:fs";
import path from "node:path";

const SOURCE_DIR = path.resolve(__dirname, "../../data/source");

/**
 * A real REL-L4-08 master list (kept out of git). Tests using it are skipped when absent.
 * Default: the original list the LMS was built and tested with ("…_Claude uses.xlsx");
 * pass a name fragment (e.g. "2026") for another version.
 */
export function findMasterListFile(fragment = "Claude uses"): string | null {
  if (!fs.existsSync(SOURCE_DIR)) return null;
  const f = fs.readdirSync(SOURCE_DIR).find((n) => /^REL-L4-08.*\.xlsx$/i.test(n) && n.includes(fragment));
  return f ? path.join(SOURCE_DIR, f) : null;
}
