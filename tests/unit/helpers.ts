import fs from "node:fs";
import path from "node:path";

const SOURCE_DIR = path.resolve(__dirname, "../../data/source");

/** The real REL-L4-08 master list (kept out of git). Tests using it are skipped when absent. */
export function findMasterListFile(): string | null {
  if (!fs.existsSync(SOURCE_DIR)) return null;
  const f = fs.readdirSync(SOURCE_DIR).find((n) => /^REL-L4-08.*\.xlsx$/i.test(n));
  return f ? path.join(SOURCE_DIR, f) : null;
}
