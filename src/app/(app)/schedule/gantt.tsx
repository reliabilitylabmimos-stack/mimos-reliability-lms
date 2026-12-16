"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Alert } from "@/components/ui";
import type { JobStatus } from "@/generated/prisma/enums";
import { STATUS_BAR } from "@/lib/schedule/colors";
import { rescheduleAction } from "./actions";

export interface GanttRow {
  id: string;
  label: string;
  dueDate: string | null;
}

export interface GanttBar {
  rowId: string;
  jobId: string;
  jobNo: string;
  status: JobStatus;
  statusLabel: string;
  startMs: number;
  endMs: number;
  planned: boolean;
  conflict: boolean;
  calExpiry: boolean;
  draggable: boolean;
  version: number;
  tooltip: string;
}

const DAY_MS = 86_400_000;

/** One row per equipment, bars per job, today marker. Lab Managers can drag bars to move planned dates. */
export function Gantt({ rows, bars, days, rangeStartMs, rangeEndMs, nowMs, today }: { rows: GanttRow[]; bars: GanttBar[]; days: string[]; rangeStartMs: number; rangeEndMs: number; nowMs: number; today: string }) {
  const router = useRouter();
  const area = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ jobId: string; startX: number; dx: number; dayPx: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const span = rangeEndMs - rangeStartMs;
  const pct = (ms: number) => ((Math.min(Math.max(ms, rangeStartMs), rangeEndMs) - rangeStartMs) / span) * 100;
  const deltaDays = drag ? Math.round(drag.dx / drag.dayPx) : 0;

  function finish(bar: GanttBar) {
    const d = deltaDays;
    setDrag(null);
    if (d === 0) {
      router.push(`/jobs/${bar.jobId}`);
      return;
    }
    if (!window.confirm(`Move the planned dates of ${bar.jobNo} by ${d > 0 ? "+" : ""}${d} day(s)?`)) return;
    start(async () => {
      const res = await rescheduleAction(bar.jobId, bar.version, d);
      setError(res.error ?? null);
      router.refresh();
    });
  }

  return (
    <div>
      {error && (
        <Alert tone="error" className="mb-2">
          {error}
        </Alert>
      )}
      <div className="overflow-x-auto" data-testid="gantt">
        <div className="min-w-[56rem]">
          {/* header */}
          <div className="flex border-b border-border text-[11px]">
            <div className="w-28 shrink-0" />
            <div className="relative flex flex-1">
              {days.map((d) => {
                const date = new Date(`${d}T00:00:00Z`);
                const dow = date.getUTCDay();
                return (
                  <div key={d} className={`flex-1 border-l border-border py-1 text-center ${dow === 0 || dow === 6 ? "bg-muted" : ""} ${d === today ? "font-bold text-primary" : ""}`}>
                    {d.slice(8) === "01" || dow === 1 ? date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" }) : d.slice(8)}
                  </div>
                );
              })}
            </div>
          </div>
          {rows.map((r) => (
            <div key={r.id} className="flex border-b border-border" data-testid={`gantt-row-${r.label}`}>
              <div className="w-28 shrink-0 px-2 py-2 text-sm font-medium">{r.label}</div>
              <div ref={r === rows[0] ? area : undefined} className="relative h-12 flex-1">
                {days.map((d, i) => {
                  const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
                  return dow === 0 || dow === 6 ? <div key={d} className="absolute inset-y-0 bg-muted/60" style={{ left: `${(i / days.length) * 100}%`, width: `${100 / days.length}%` }} /> : null;
                })}
                {nowMs >= rangeStartMs && nowMs < rangeEndMs && <div className="absolute inset-y-0 z-20 w-0.5 bg-red-600" style={{ left: `${pct(nowMs)}%` }} aria-label="today" />}
                {bars
                  .filter((b) => b.rowId === r.id)
                  .map((b) => {
                    const moving = drag?.jobId === b.jobId;
                    const shift = moving ? deltaDays * DAY_MS : 0;
                    const left = pct(b.startMs + shift);
                    const width = Math.max(pct(b.endMs + shift) - left, 0.8);
                    return (
                      <div
                        key={b.jobId}
                        role="button"
                        tabIndex={0}
                        title={b.tooltip}
                        aria-label={`${b.jobNo} ${b.statusLabel}${b.conflict ? " double-booked" : ""}${b.calExpiry ? " calibration expires" : ""}`}
                        data-testid={`bar-${b.jobNo}`}
                        className={`absolute top-1.5 z-10 flex h-9 items-center overflow-hidden rounded px-1.5 text-xs font-medium whitespace-nowrap shadow-sm select-none ${STATUS_BAR[b.status]} ${b.conflict ? "ring-2 ring-red-600" : ""} ${b.draggable ? "cursor-grab touch-none" : "cursor-pointer"} ${moving ? "opacity-80 shadow-lg" : ""} ${pending ? "opacity-60" : ""}`}
                        style={{
                          left: `${left}%`,
                          width: `${width}%`,
                          backgroundImage: b.planned ? "repeating-linear-gradient(135deg, transparent 0 6px, rgba(255,255,255,.45) 6px 9px)" : undefined,
                        }}
                        onKeyDown={(e) => e.key === "Enter" && router.push(`/jobs/${b.jobId}`)}
                        onPointerDown={(e) => {
                          if (!b.draggable) return;
                          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                          setDrag({ jobId: b.jobId, startX: e.clientX, dx: 0, dayPx: (area.current?.clientWidth ?? 1) / days.length });
                        }}
                        onPointerMove={(e) => moving && setDrag({ ...drag!, dx: e.clientX - drag!.startX })}
                        onPointerUp={() => (b.draggable ? moving && finish(b) : router.push(`/jobs/${b.jobId}`))}
                        onPointerCancel={() => setDrag(null)}
                      >
                        {b.calExpiry && <span aria-hidden="true">⚠&nbsp;</span>}
                        {b.jobNo}
                        {moving && deltaDays !== 0 && <span className="ml-1">({deltaDays > 0 ? "+" : ""}{deltaDays} d)</span>}
                      </div>
                    );
                  })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
