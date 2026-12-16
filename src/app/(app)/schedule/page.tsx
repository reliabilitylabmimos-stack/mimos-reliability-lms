import Link from "next/link";
import { Alert, Badge, Button, Card, Input, Label, Select, Table, Td, Th } from "@/components/ui";
import type { JobStatus, TestCategory } from "@/generated/prisma/enums";
import { addDays, formatDateTime, formatIsoDate, isIsoDate, todayMyt, toMytIsoDate, type IsoDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { TEST_CATEGORIES, TEST_CATEGORY_LABEL } from "@/lib/jis/form-text";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/jis/workflow";
import { hasRole } from "@/lib/roles";
import { STATUS_BAR } from "@/lib/schedule/colors";
import { canReschedule, coversDay, JOB_STATE_LABEL, type ScheduleJob } from "@/lib/schedule/model";
import { loadSchedule } from "@/lib/schedule/server";
import { requireUser } from "@/lib/session";
import { Gantt, type GanttBar, type GanttRow } from "./gantt";

type Search = {
  view?: string;
  from?: string;
  month?: string;
  status?: string;
  equipment?: string;
  technician?: string;
  client?: string;
  category?: string;
  dfrom?: string;
  dto?: string;
};

const GANTT_DAYS = 42;
const mytMidnight = (d: IsoDate) => Date.parse(`${d}T00:00:00+08:00`);

function mondayOf(d: IsoDate): IsoDate {
  const dow = new Date(`${d}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(d, -((dow + 6) % 7));
}

function jobLabel(j: ScheduleJob) {
  return j.jobNo ?? "(no Job No.)";
}

export default async function SchedulePage({ searchParams }: { searchParams: Promise<Search> }) {
  const me = await requireUser();
  const sp = await searchParams;
  const view = sp.view === "calendar" || sp.view === "table" ? sp.view : "gantt";
  const now = new Date();
  const today = todayMyt(now);

  const [all, equipmentList, technicians] = await Promise.all([
    loadSchedule(now),
    db.equipment.findMany({ where: { deletedAt: null, jobs: { some: { deletedAt: null } } }, select: { id: true, eqtId: true, importKey: true }, orderBy: { eqtId: "asc" } }),
    db.user.findMany({ where: { deletedAt: null, testAssigned: { some: {} } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  // ── filters (apply to every view) ──
  const f = {
    status: sp.status && sp.status in STATUS_LABEL ? (sp.status as JobStatus) : undefined,
    equipment: sp.equipment || undefined,
    technician: sp.technician || undefined,
    client: sp.client?.trim() || undefined,
    category: sp.category && (TEST_CATEGORIES as string[]).includes(sp.category) ? (sp.category as TestCategory) : undefined,
    dfrom: isIsoDate(sp.dfrom) ? sp.dfrom : undefined,
    dto: isIsoDate(sp.dto) ? sp.dto : undefined,
  };
  const jobs = all.filter((j) => {
    if (f.status && j.status !== f.status) return false;
    if (f.equipment && !j.equipment.some((e) => e.id === f.equipment)) return false;
    if (f.technician && j.technicianId !== f.technician) return false;
    if (f.client && !(j.clientId ?? "").toLowerCase().includes(f.client.toLowerCase())) return false;
    if (f.category && j.category !== f.category) return false;
    if (f.dfrom && (!j.end || toMytIsoDate(j.end) < f.dfrom)) return false;
    if (f.dto && (!j.start || toMytIsoDate(j.start) > f.dto)) return false;
    return true;
  });
  const filterQuery = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && !["view", "from", "month"].includes(k)) as [string, string][]).toString();
  const href = (extra: Record<string, string>) => `/schedule?${new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(filterQuery)), ...extra })}`;

  const flagged = jobs.filter((j) => (j.conflicts.length || j.calibrationExpiry.length) && j.state !== "PAST" && j.state !== "CANCELLED");

  return (
    <div className="space-y-4">
      <Card>
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <h1 className="text-lg font-semibold">Schedule</h1>
          <nav className="flex gap-1" aria-label="Schedule views">
            {(["gantt", "calendar", "table"] as const).map((v) => (
              <Link key={v} href={href({ view: v })} className={`rounded-md px-3 py-2 text-sm ${view === v ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
                {v === "gantt" ? "Timeline" : v === "calendar" ? "Month" : "Table"}
              </Link>
            ))}
          </nav>
        </div>
        <form className="grid gap-2 sm:grid-cols-4 lg:grid-cols-8" method="get">
          <input type="hidden" name="view" value={view} />
          <Filter label="Status">
            <Select name="status" defaultValue={f.status ?? ""}>
              <option value="">All</option>
              {(Object.keys(STATUS_LABEL) as JobStatus[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </Select>
          </Filter>
          <Filter label="Equipment">
            <Select name="equipment" defaultValue={f.equipment ?? ""}>
              <option value="">All</option>
              {equipmentList.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.eqtId ?? e.importKey}
                </option>
              ))}
            </Select>
          </Filter>
          <Filter label="Technician">
            <Select name="technician" defaultValue={f.technician ?? ""}>
              <option value="">All</option>
              {technicians.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </Filter>
          <Filter label="Client ID">
            <Input name="client" defaultValue={f.client ?? ""} />
          </Filter>
          <Filter label="Test category">
            <Select name="category" defaultValue={f.category ?? ""}>
              <option value="">All</option>
              {TEST_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {TEST_CATEGORY_LABEL[c]}
                </option>
              ))}
            </Select>
          </Filter>
          <Filter label="From">
            <Input type="date" name="dfrom" defaultValue={f.dfrom ?? ""} />
          </Filter>
          <Filter label="To">
            <Input type="date" name="dto" defaultValue={f.dto ?? ""} />
          </Filter>
          <div className="flex items-end gap-2">
            <Button type="submit">Filter</Button>
            <Link href={`/schedule?view=${view}`} className="pb-2 text-sm text-primary">
              Clear
            </Link>
          </div>
        </form>
      </Card>

      {flagged.length > 0 && (
        <Alert tone="error" data-testid="schedule-flags">
          <b>Schedule problems ({flagged.length} job(s)):</b>
          <ul className="mt-1 list-disc pl-5">
            {flagged.map((j) => (
              <li key={j.id}>
                <Link className="underline" href={`/jobs/${j.id}`}>
                  {jobLabel(j)}
                </Link>
                {j.conflicts.map((c) => (
                  <span key={c.equipmentId + c.otherJobId}>
                    {" "}
                    – <b>double-booked</b>: {c.equipmentLabel} also used by {c.otherJobNo ?? "(no Job No.)"}
                  </span>
                ))}
                {j.calibrationExpiry.map((c) => (
                  <span key={c.equipmentId}>
                    {" "}
                    – <b>calibration expires</b>: {c.equipmentLabel} due {formatIsoDate(c.dueDate)}, before job end {formatDateTime(j.end)}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </Alert>
      )}

      <Legend />

      {view === "gantt" && <GanttView jobs={jobs} sp={sp} today={today} now={now} href={href} canDrag={hasRole(me.role, "LAB_MANAGER")} />}
      {view === "calendar" && <CalendarView jobs={jobs} sp={sp} today={today} href={href} />}
      {view === "table" && <TableView jobs={jobs} />}
    </div>
  );
}

function Filter({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <Label className="text-xs">{label}</Label>
      {children}
    </div>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs" aria-label="Status colours">
      {(Object.keys(STATUS_LABEL) as JobStatus[]).map((s) => (
        <span key={s} className={`rounded px-2 py-0.5 ${STATUS_BAR[s]}`}>
          {STATUS_LABEL[s]}
        </span>
      ))}
      <span className="rounded px-2 py-0.5 ring-2 ring-red-600">double-booked</span>
      <span>⚠ calibration expires during job</span>
      <span>▌ hatched = planned dates (no actual START/END yet)</span>
    </div>
  );
}

function GanttView({
  jobs,
  sp,
  today,
  now,
  href,
  canDrag,
}: {
  jobs: ScheduleJob[];
  sp: Search;
  today: IsoDate;
  now: Date;
  href: (x: Record<string, string>) => string;
  canDrag: boolean;
}) {
  const from = isIsoDate(sp.from) ? mondayOf(sp.from) : addDays(mondayOf(today), -7);
  const to = addDays(from, GANTT_DAYS);
  const rangeStart = mytMidnight(from);
  const rangeEnd = mytMidnight(to);
  const visible = jobs.filter((j) => j.start && j.end && j.start.getTime() < rangeEnd && j.end.getTime() >= rangeStart);

  const rows = new Map<string, GanttRow>();
  const bars: GanttBar[] = [];
  for (const j of visible) {
    const targets = j.equipment.length ? j.equipment : [{ id: "_none", label: "No equipment selected", dueDate: null }];
    for (const e of targets) {
      if (!rows.has(e.id)) rows.set(e.id, { id: e.id, label: e.label, dueDate: e.dueDate });
      bars.push({
        rowId: e.id,
        jobId: j.id,
        jobNo: jobLabel(j),
        status: j.status,
        statusLabel: STATUS_LABEL[j.status],
        startMs: j.start!.getTime(),
        endMs: Math.max(j.end!.getTime(), j.start!.getTime() + 3_600_000),
        planned: !j.startIsActual,
        conflict: j.conflicts.some((c) => c.equipmentId === e.id),
        calExpiry: j.calibrationExpiry.some((c) => c.equipmentId === e.id),
        draggable: canDrag && canReschedule(j),
        version: j.version,
        tooltip: [
          `${jobLabel(j)} – ${STATUS_LABEL[j.status]}${j.isDemo ? " (demo)" : ""}`,
          `Planned: ${formatDateTime(j.plannedStart) || "–"} → ${formatDateTime(j.plannedEnd) || "–"}`,
          `Actual: ${formatDateTime(j.testStart) || "–"} → ${formatDateTime(j.testEnd) || "–"}`,
          j.overrunDays ? `Overrun: ${j.overrunDays} day(s)` : "",
          j.technicianName ? `Technician: ${j.technicianName}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      });
    }
  }
  const sortedRows = [...rows.values()].sort((a, b) => (a.id === "_none" ? 1 : b.id === "_none" ? -1 : a.label.localeCompare(b.label)));
  const days = Array.from({ length: GANTT_DAYS }, (_, i) => addDays(from, i));

  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
        <Link className="text-primary" href={href({ view: "gantt", from: addDays(from, -28) })}>
          ← 4 weeks
        </Link>
        <Link className="text-primary" href={href({ view: "gantt" })}>
          Today
        </Link>
        <Link className="text-primary" href={href({ view: "gantt", from: addDays(from, 28) })}>
          4 weeks →
        </Link>
        <span className="text-muted-foreground">
          {formatIsoDate(from)} – {formatIsoDate(addDays(to, -1))}
        </span>
        {canDrag && <span className="text-muted-foreground">Drag a bar sideways to move its planned dates (jobs not yet started).</span>}
      </div>
      {sortedRows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No jobs with dates in this period.</p>
      ) : (
        <Gantt rows={sortedRows} bars={bars} days={days} rangeStartMs={rangeStart} rangeEndMs={rangeEnd} nowMs={now.getTime()} today={today} />
      )}
    </Card>
  );
}

function CalendarView({ jobs, sp, today, href }: { jobs: ScheduleJob[]; sp: Search; today: IsoDate; href: (x: Record<string, string>) => string }) {
  const month = sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : today.slice(0, 7);
  const first = `${month}-01`;
  const [y, m] = month.split("-").map(Number);
  const prev = `${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, "0")}`;
  const next = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}`;
  const gridStart = mondayOf(first);
  const weeks = Math.ceil((new Date(Date.UTC(y, m, 0)).getUTCDate() + ((new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7)) / 7);
  const days = Array.from({ length: weeks * 7 }, (_, i) => addDays(gridStart, i));
  const monthName = new Date(`${first}T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <Card>
      <div className="mb-3 flex items-center gap-4 text-sm">
        <Link className="text-primary" href={href({ view: "calendar", month: prev })}>
          ← Previous
        </Link>
        <b className="text-base">{monthName}</b>
        <Link className="text-primary" href={href({ view: "calendar", month: next })}>
          Next →
        </Link>
      </div>
      <div className="grid grid-cols-7 border-t border-l border-border text-xs" data-testid="month-calendar">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <div key={d} className="border-r border-b border-border bg-muted px-1 py-1 font-medium">
            {d}
          </div>
        ))}
        {days.map((d) => {
          const on = jobs.filter((j) => j.state !== "CANCELLED" && coversDay(j, d));
          return (
            <div key={d} className={`min-h-24 border-r border-b border-border p-1 ${d.slice(0, 7) !== month ? "bg-muted/50 text-muted-foreground" : ""} ${d === today ? "ring-2 ring-primary ring-inset" : ""}`}>
              <div className="mb-1 font-medium">{Number(d.slice(8))}</div>
              <div className="space-y-0.5">
                {on.slice(0, 4).map((j) => (
                  <Link key={j.id} href={`/jobs/${j.id}`} title={`${jobLabel(j)} – ${STATUS_LABEL[j.status]}`} className={`block truncate rounded px-1 ${STATUS_BAR[j.status]} ${j.conflicts.length ? "ring-2 ring-red-600" : ""}`}>
                    {j.calibrationExpiry.length ? "⚠ " : ""}
                    {jobLabel(j)}
                  </Link>
                ))}
                {on.length > 4 && <div className="text-muted-foreground">+{on.length - 4} more</div>}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function TableView({ jobs }: { jobs: ScheduleJob[] }) {
  const sorted = [...jobs].sort((a, b) => (b.start?.getTime() ?? 0) - (a.start?.getTime() ?? 0));
  return (
    <Card>
      {sorted.length === 0 ? (
        <p className="text-sm text-muted-foreground">No jobs match the filters.</p>
      ) : (
        <Table data-testid="schedule-table">
          <thead>
            <tr>
              <Th>Job No.</Th>
              <Th>Status</Th>
              <Th>When</Th>
              <Th>Client ID</Th>
              <Th>Test category</Th>
              <Th>Technician</Th>
              <Th>Equipment</Th>
              <Th>Planned</Th>
              <Th>Actual</Th>
              <Th>Overrun</Th>
              <Th>Flags</Th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((j) => (
              <tr key={j.id}>
                <Td className="font-medium whitespace-nowrap">
                  <Link href={`/jobs/${j.id}`} className="text-primary">
                    {jobLabel(j)}
                  </Link>
                  {j.isDemo && <Badge className="ml-2">demo</Badge>}
                </Td>
                <Td>
                  <Badge tone={STATUS_TONE[j.status]}>{STATUS_LABEL[j.status]}</Badge>
                </Td>
                <Td>{JOB_STATE_LABEL[j.state]}</Td>
                <Td>{j.clientId}</Td>
                <Td>{j.category ? TEST_CATEGORY_LABEL[j.category] : ""}</Td>
                <Td>{j.technicianName}</Td>
                <Td>{j.equipment.map((e) => e.label).join(", ")}</Td>
                <Td className="whitespace-nowrap">
                  {formatDateTime(j.plannedStart) || "–"}
                  <div>{formatDateTime(j.plannedEnd) || "–"}</div>
                </Td>
                <Td className="whitespace-nowrap">
                  {formatDateTime(j.testStart) || "–"}
                  <div>{formatDateTime(j.testEnd) || "–"}</div>
                </Td>
                <Td className="whitespace-nowrap">
                  {j.overrunDays === null ? "–" : j.overrunDays > 0 ? <span className="font-semibold text-red-700">+{j.overrunDays} day(s)</span> : `${j.overrunDays} day(s)`}
                  {j.startDelayDays ? <div className="text-xs text-muted-foreground">start {j.startDelayDays > 0 ? "+" : ""}{j.startDelayDays} d</div> : null}
                </Td>
                <Td>
                  {j.overdue && <Badge tone="red">overdue</Badge>}{" "}
                  {j.conflicts.length > 0 && <Badge tone="red">double-booked</Badge>}{" "}
                  {j.calibrationExpiry.length > 0 && <Badge tone="amber">calibration expires</Badge>}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}
