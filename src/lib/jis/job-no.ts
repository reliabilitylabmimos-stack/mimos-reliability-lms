// Configurable Job No. pattern (Admin → Settings). Empty pattern = manual entry.
// Tokens: {YYYY} {YY} {MM} {DD} (MYT date of creation) and {SEQ} / {SEQ:n}
// (running number, zero-padded to n digits, continuing from the highest
// existing Job No. with the same prefix/suffix). Anything else is literal text.
import type { IsoDate } from "@/lib/dates";

const SEQ_RE = /\{SEQ(?::(\d))?\}/;

export function validateJobNoPattern(pattern: string): string | null {
  if (!pattern) return null;
  const seqCount = (pattern.match(/\{SEQ(?::\d)?\}/g) ?? []).length;
  if (seqCount !== 1) return "The pattern must contain exactly one {SEQ} or {SEQ:n} token.";
  const unknown = pattern.match(/\{[^}]*\}/g)?.find((t) => !/^\{(YYYY|YY|MM|DD|SEQ(:\d)?)\}$/.test(t));
  if (unknown) return `Unknown token ${unknown}.`;
  return null;
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Next Job No. for a pattern, or null when the pattern is empty/invalid (manual entry). */
export function suggestJobNo(pattern: string, today: IsoDate, existing: string[]): string | null {
  if (!pattern || validateJobNoPattern(pattern)) return null;
  const [y, m, d] = today.split("-");
  const filled = pattern.replace(/\{YYYY\}/g, y).replace(/\{YY\}/g, y.slice(2)).replace(/\{MM\}/g, m).replace(/\{DD\}/g, d);
  const match = filled.match(SEQ_RE)!;
  const width = match[1] ? Number(match[1]) : 1;
  const [prefix, suffix] = [filled.slice(0, match.index), filled.slice(match.index! + match[0].length)];
  const re = new RegExp(`^${escapeRe(prefix)}(\\d+)${escapeRe(suffix)}$`);
  const max = existing.reduce((acc, no) => {
    const mm = no.match(re);
    return mm ? Math.max(acc, Number(mm[1])) : acc;
  }, 0);
  return `${prefix}${String(max + 1).padStart(width, "0")}${suffix}`;
}
