// Daily calibration digest e-mail. Contains equipment data only
// (Eqt ID, description, due date, days remaining, ISO scope) and links –
// never job or customer details.
import { formatIsoDate } from "@/lib/dates";

export interface DigestItem {
  equipmentId: string;
  eqtId: string;
  description: string;
  dueDate: string; // ISO
  daysRemaining: number;
  isoScope: "ISO_SCOPE" | "NOT_ISO_SCOPE" | "NOT_STATED";
}

const ISO_TEXT = { ISO_SCOPE: "ISO 17025 scope", NOT_ISO_SCOPE: "Not ISO scope", NOT_STATED: "Not stated" } as const;

export function digestSubject(count: number): string {
  return `[MIMOS Reliability Lab] Calibration due – ${count} item(s)`;
}

function daysText(d: number): string {
  if (d < 0) return `${-d} day(s) OVERDUE`;
  if (d === 0) return "Due today";
  return `${d} day(s)`;
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function buildDigest(items: DigestItem[], baseUrl: string): { subject: string; text: string; html: string } {
  const sorted = [...items].sort((a, b) => a.daysRemaining - b.daysRemaining || a.eqtId.localeCompare(b.eqtId));
  const base = baseUrl.replace(/\/$/, "");
  const link = (i: DigestItem) => `${base}/equipment/${i.equipmentId}`;

  const text = [
    "MIMOS Reliability Lab – calibration reminder",
    "",
    `${sorted.length} item(s) need calibration attention:`,
    "",
    ...sorted.map((i) => `- ${i.eqtId} | ${i.description} | due ${formatIsoDate(i.dueDate)} | ${daysText(i.daysRemaining)} | ${ISO_TEXT[i.isoScope]} | ${link(i)}`),
    "",
    `Open the LMS: ${base}/equipment`,
    "You receive this because you are on the calibration distribution list. Change your e-mail preference in the LMS under My notifications.",
  ].join("\n");

  const rows = sorted
    .map(
      (i) => `<tr>
<td style="padding:6px 8px;border:1px solid #cbd5e1;font-weight:600">${esc(i.eqtId)}</td>
<td style="padding:6px 8px;border:1px solid #cbd5e1">${esc(i.description)}</td>
<td style="padding:6px 8px;border:1px solid #cbd5e1;white-space:nowrap">${formatIsoDate(i.dueDate)}</td>
<td style="padding:6px 8px;border:1px solid #cbd5e1;white-space:nowrap;color:${i.daysRemaining < 0 ? "#b91c1c" : "#92400e"};font-weight:600">${daysText(i.daysRemaining)}</td>
<td style="padding:6px 8px;border:1px solid #cbd5e1">${ISO_TEXT[i.isoScope]}</td>
<td style="padding:6px 8px;border:1px solid #cbd5e1"><a href="${esc(link(i))}">Open</a></td>
</tr>`,
    )
    .join("");
  const html = `<div style="font-family:Segoe UI,Arial,sans-serif;font-size:14px;color:#0f172a">
<p><b>MIMOS Reliability Lab – calibration reminder</b></p>
<p>${sorted.length} item(s) need calibration attention:</p>
<table style="border-collapse:collapse">
<thead><tr style="background:#f1f5f9">
<th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left">Eqt ID</th>
<th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left">Description</th>
<th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left">Due date</th>
<th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left">Days remaining</th>
<th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left">ISO scope</th>
<th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left">LMS</th>
</tr></thead><tbody>${rows}</tbody></table>
<p><a href="${esc(base)}/equipment">Open the LMS</a></p>
<p style="color:#64748b;font-size:12px">You receive this because you are on the calibration distribution list. Change your e-mail preference in the LMS under My notifications.</p>
</div>`;
  return { subject: digestSubject(sorted.length), text, html };
}
