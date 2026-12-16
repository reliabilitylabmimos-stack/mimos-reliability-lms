"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert, Button, Input, Label, Table, Td, Th } from "@/components/ui";
import { formatIsoDate } from "@/lib/dates";
import {
  MAX_HOLIDAY_ROWS,
  parseHolidayGrid,
  type HolidayParse,
} from "@/lib/holidays/parse";
import { bulkAddHolidaysAction } from "./actions";

const MAX_FILE_BYTES = 1024 * 1024;

/** Upload a year's holidays from an Excel/CSV file: read → preview → save all. */
export function HolidayUpload() {
  const router = useRouter();
  const [parsed, setParsed] = useState<HolidayParse | null>(null);
  const [message, setMessage] = useState<{
    tone: "error" | "success";
    text: string;
  } | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const [pending, start] = useTransition();

  async function read(file: File | undefined) {
    setMessage(null);
    setParsed(null);
    if (!file) return;
    if (file.size > MAX_FILE_BYTES)
      return setMessage({ tone: "error", text: "File is larger than 1 MB." });
    try {
      const XLSX = await import("xlsx");
      // raw: keep CSV text as typed, so 05/01/2027 stays 5 January (not May 1)
      const wb = XLSX.read(await file.arrayBuffer(), {
        type: "array",
        raw: true,
        cellDates: false,
        sheetRows: 500,
      });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, {
        header: 1,
        raw: true,
        defval: null,
        blankrows: true,
      });
      const result = parseHolidayGrid(grid);
      if (!result.rows.length && !result.errors.length)
        return setMessage({
          tone: "error",
          text: "No holidays found in the file.",
        });
      setParsed(result);
    } catch {
      setMessage({
        tone: "error",
        text: "Could not read the file. Use an Excel (.xlsx) or CSV file.",
      });
    }
  }

  function downloadTemplate() {
    const blob = new Blob(["Date,Holiday\r\n"], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "public-holidays-template.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const tooMany = (parsed?.rows.length ?? 0) > MAX_HOLIDAY_ROWS;

  return (
    <div
      className="space-y-3 rounded-md border border-border p-4"
      data-testid="holiday-upload"
    >
      <div>
        <h3 className="font-medium">Upload a list (whole year at once)</h3>
        <p className="text-sm text-muted-foreground">
          Excel or CSV file with two columns: <b>Date</b> (DD/MM/YYYY) and{" "}
          <b>Holiday</b>. One holiday per row; a holiday lasting two days needs
          two rows.{" "}
          <button
            type="button"
            className="text-primary underline"
            onClick={downloadTemplate}
          >
            Download empty template
          </button>
        </p>
      </div>
      <div>
        <Label htmlFor="hol-file">Holiday file</Label>
        <Input
          key={inputKey}
          id="hol-file"
          type="file"
          accept=".xlsx,.xls,.csv"
          onChange={(e) => void read(e.target.files?.[0])}
        />
      </div>
      {parsed && (
        <>
          {parsed.errors.length > 0 && (
            <Alert tone="warning">
              {parsed.errors.length} row(s) will not be saved:
              <ul className="mt-1 list-disc pl-5">
                {parsed.errors.map((e, i) => (
                  <li key={i}>
                    {e.row ? `Row ${e.row}: ${e.message}` : e.message}
                  </li>
                ))}
              </ul>
            </Alert>
          )}
          {parsed.rows.length > 0 && (
            <Table data-testid="holiday-preview">
              <thead>
                <tr>
                  <Th>Date</Th>
                  <Th>Holiday</Th>
                </tr>
              </thead>
              <tbody>
                {parsed.rows.map((r) => (
                  <tr key={r.date}>
                    <Td className="whitespace-nowrap">
                      {formatIsoDate(r.date)}
                    </Td>
                    <Td>{r.name}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <div className="flex gap-2">
            <Button
              disabled={pending || !parsed.rows.length || tooMany}
              onClick={() =>
                start(async () => {
                  const res = await bulkAddHolidaysAction(parsed.rows);
                  if (res.error)
                    return setMessage({ tone: "error", text: res.error });
                  const parts = [`${res.added} added`];
                  if (res.restored) parts.push(`${res.restored} restored`);
                  if (res.skipped)
                    parts.push(`${res.skipped} already listed (skipped)`);
                  setMessage({
                    tone: "success",
                    text: `Saved: ${parts.join(", ")}.`,
                  });
                  setParsed(null);
                  setInputKey((k) => k + 1);
                  router.refresh();
                })
              }
            >
              {pending ? "Saving…" : `Save ${parsed.rows.length} holiday(s)`}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setParsed(null);
                setInputKey((k) => k + 1);
              }}
            >
              Cancel
            </Button>
          </div>
        </>
      )}
      {message && <Alert tone={message.tone}>{message.text}</Alert>}
    </div>
  );
}
