"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Button, Input, Label } from "@/components/ui";
import { parseMasterList, readWorkbook } from "@/lib/master-list/parse";
import { createImportBatchAction } from "./actions";

// The workbook is read in the browser (the file is ~40 MB because of embedded
// photos, more than a Vercel function accepts); only the parsed rows are sent.
export function UploadForm() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setErrors([]);
    try {
      setBusy("Reading the workbook… (large files can take up to a minute)");
      const wb = readWorkbook(new Uint8Array(await file.arrayBuffer()));
      const { rows, fatal } = parseMasterList(wb);
      if (fatal.length) {
        setErrors(fatal);
        return;
      }
      setBusy(`Checking ${rows.length} rows…`);
      const res = await createImportBatchAction({ filename: file.name, rows });
      if (res.error) setErrors([res.error]);
      else if (res.batchId) router.push(`/admin/import/${res.batchId}`);
    } catch (err) {
      setErrors([`Could not read this file: ${err instanceof Error ? err.message : String(err)}`]);
    } finally {
      setBusy(null);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div>
        <Label htmlFor="file">REL-L4-08 Equipment Master List (.xlsx)</Label>
        <Input id="file" type="file" accept=".xlsx" onChange={(e) => setFile(e.target.files?.[0] ?? null)} required />
      </div>
      <Button type="submit" disabled={!file || !!busy}>
        Upload and preview
      </Button>
      {busy && <Alert>{busy}</Alert>}
      {errors.map((m) => (
        <Alert key={m} tone="error">
          {m}
        </Alert>
      ))}
    </form>
  );
}
