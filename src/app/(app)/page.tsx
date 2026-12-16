import Link from "next/link";
import { Alert, Badge, Card, CardTitle } from "@/components/ui";
import { calibrationStatus } from "@/lib/calibration/status";
import { dbDateToIso, formatDateTime, todayMyt } from "@/lib/dates";
import { db } from "@/lib/db";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/jis/workflow";
import { homeWidgets, type ScheduleJob } from "@/lib/schedule/model";
import { loadSchedule } from "@/lib/schedule/server";
import { requireUser } from "@/lib/session";

export default async function HomePage({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const me = await requireUser();
  const { denied } = await searchParams;
  const now = new Date();
  const today = todayMyt(now);
  const widgets = homeWidgets(await loadSchedule(now), now);
  const items = await db.equipment.findMany({
    where: { deletedAt: null, dueDate: { not: null } },
    select: { id: true, eqtId: true, importKey: true, status: true, dueDate: true },
    orderBy: { dueDate: "asc" },
  });
  const overdue: typeof items = [];
  const due30: typeof items = [];
  for (const i of items) {
    const s = calibrationStatus({ status: i.status, dueDate: dbDateToIso(i.dueDate) }, today).status;
    if (s === "OVERDUE") overdue.push(i);
    else if (s === "DUE_30") due30.push(i);
  }
  const links = (list: typeof items) =>
    list.map((i, n) => (
      <span key={i.id}>
        {n > 0 && ", "}
        <Link href={`/equipment/${i.id}`} className="font-medium underline">
          {i.eqtId ?? i.importKey}
        </Link>
      </span>
    ));

  return (
    <div className="space-y-4">
      {denied && <Alert tone="warning">You do not have permission to open that page.</Alert>}
      {overdue.length > 0 && (
        <Alert tone="error" data-testid="banner-overdue">
          <b>Calibration overdue ({overdue.length}):</b> {links(overdue)}. Do not use these items for testing.
        </Alert>
      )}
      {due30.length > 0 && (
        <Alert tone="warning" data-testid="banner-due30">
          <b>Calibration due within 30 days ({due30.length}):</b> {links(due30)}.
        </Alert>
      )}
      <h1 className="text-xl font-semibold">Welcome, {me.name}</h1>
      <div className="grid gap-4 lg:grid-cols-3">
        <JobWidget title="In test today" testId="widget-in-test" jobs={widgets.inTestToday} show={(j) => `until ${formatDateTime(j.end)}`} />
        <JobWidget title="Starting in the next 14 days" testId="widget-starting" jobs={widgets.startingSoon} show={(j) => `starts ${formatDateTime(j.plannedStart)}`} />
        <JobWidget
          title="Overdue jobs (past Planned End, not completed)"
          testId="widget-overdue"
          jobs={widgets.overdue}
          show={(j) => `planned end ${formatDateTime(j.plannedEnd)}`}
          danger
        />
      </div>
      <p className="text-sm">
        <Link href="/schedule" className="text-primary">
          Open the schedule →
        </Link>
      </p>
    </div>
  );
}

function JobWidget({ title, testId, jobs, show, danger }: { title: string; testId: string; jobs: ScheduleJob[]; show: (j: ScheduleJob) => string; danger?: boolean }) {
  return (
    <Card data-testid={testId}>
      <CardTitle className="text-base">
        {title} <span className={danger && jobs.length ? "text-red-700" : "text-muted-foreground"}>({jobs.length})</span>
      </CardTitle>
      {jobs.length === 0 ? (
        <p className="text-sm text-muted-foreground">None.</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {jobs.slice(0, 10).map((j) => (
            <li key={j.id} className="flex flex-wrap items-center gap-2">
              <Link href={`/jobs/${j.id}`} className="font-medium text-primary">
                {j.jobNo ?? "(no Job No.)"}
              </Link>
              <Badge tone={STATUS_TONE[j.status]}>{STATUS_LABEL[j.status]}</Badge>
              <span className="text-muted-foreground">
                {j.equipment.map((e) => e.label).join(", ")} · {show(j)}
              </span>
              {j.conflicts.length > 0 && <Badge tone="red">double-booked</Badge>}
            </li>
          ))}
          {jobs.length > 10 && <li className="text-muted-foreground">+{jobs.length - 10} more</li>}
        </ul>
      )}
    </Card>
  );
}
