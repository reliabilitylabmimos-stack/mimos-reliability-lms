// Seed: loads the real REL-L4-08 master list from data/source/ as an import
// PREVIEW. It is not committed automatically: an Admin must review the
// Data-Quality Report in Admin → Master-list import and commit it.
// (Demo jobs, isDemo=true, are added in a later phase.)
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { db } from "../src/lib/db";
import { createImportBatch } from "../src/lib/master-list/import";
import { parseMasterList, readWorkbook } from "../src/lib/master-list/parse";

async function main() {
  const dir = path.resolve(__dirname, "../data/source");
  const file = fs.existsSync(dir) ? fs.readdirSync(dir).find((n) => /^REL-L4-08.*\.xlsx$/i.test(n)) : undefined;
  if (!file) {
    console.log("No REL-L4-08*.xlsx in data/source – skipping master-list seed.");
    return;
  }
  const admin = await db.user.findFirst({ where: { role: "ADMIN", isActive: true }, orderBy: { createdAt: "asc" } });
  if (!admin) throw new Error("Create the first Admin first: npm run create-admin -- <username> \"<Full Name>\"");

  const { rows, fatal } = parseMasterList(readWorkbook(fs.readFileSync(path.join(dir, file))));
  if (fatal.length) throw new Error(fatal.join("\n"));
  const batch = await createImportBatch({ filename: file, rows }, admin.id);
  const issues = await db.importIssue.count({ where: { batchId: batch.id } });
  console.log(`Import preview created from ${file}: ${rows.length} rows, ${issues} data-quality flag(s).`);
  console.log(`Review and commit at /admin/import/${batch.id}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
