import Link from "next/link";
import { Card, CardTitle, Table, Td, Th } from "@/components/ui";
import { formatIsoDate, todayMyt } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { loadDashboard } from "@/lib/utilisation/server";
import { DashboardCharts, ExportButtons } from "./charts";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ year?: string; month?: string }> }) {
  await requireUser(); // every role may view the dashboard
  const sp = await searchParams;
  const now = new Date();
  const thisYear = Number(todayMyt(now).slice(0, 4));
  const year = /^\d{4}$/.test(sp.year ?? "") ? Number(sp.year) : thisYear;
  const month = /^(1[0-2]|[1-9])$/.test(sp.month ?? "") ? Number(sp.month) : null;

  const firstJob = await db.job.findFirst({ where: { deletedAt: null }, orderBy: { createdAt: "asc" }, select: { createdAt: true } });
  const firstYear = Math.min(firstJob ? firstJob.createdAt.getUTCFullYear() : thisYear, year);
  const years = Array.from({ length: thisYear - firstYear + 1 }, (_, i) => thisYear - i);

  const data = await loadDashboard(year, month, now);
  const label = month ? `${MONTHS[month - 1]} ${year}` : String(year);
  const equipmentRows = data.perEquipment.filter((e) => e.type === "EQUIPMENT");
  const toolRows = data.perEquipment.filter((e) => e.type === "TOOL");
  const idle = equipmentRows.filter((e) => e.usedHours === 0);
  const top5 = [...data.perEquipment].filter((e) => e.usedHours > 0).sort((a, b) => b.usedHours - a.usedHours).slice(0, 5);

  return (
    <div className="space-y-4">
      <Card className="no-print">
        <form className="flex flex-wrap items-end gap-3" method="get">
          <h1 className="mr-auto text-lg font-semibold">Utilisation dashboard</h1>
          <div>
            <label htmlFor="dash-year" className="mb-1 block text-xs font-medium">
              Year
            </label>
            <select id="dash-year" name="year" defaultValue={year} className="h-10 rounded-md border border-border bg-background px-3 text-sm">
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="dash-month" className="mb-1 block text-xs font-medium">
              Month
            </label>
            <select id="dash-month" name="month" defaultValue={month ?? ""} className="h-10 rounded-md border border-border bg-background px-3 text-sm">
              <option value="">Whole year</option>
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground">
            Show
          </button>
          <ExportButtons data={data} label={label} />
        </form>
      </Card>

      <h2 className="text-lg font-semibold" data-testid="dash-period">
        {label} <span className="text-sm font-normal text-muted-foreground">({formatIsoDate(data.period.from)} – {formatIsoDate(data.period.to)})</span>
      </h2>

      {data.jobCount === 0 ? (
        <Card data-testid="dash-empty">
          <CardTitle>No JIS records yet</CardTitle>
          <p className="text-sm text-muted-foreground">
            The dashboard fills in as Job Information Sheets are keyed in. Equipment usage hours come from each JIS&apos;s actual Test START and Test END.{" "}
            <Link href="/jobs" className="text-primary">
              Go to the JIS list
            </Link>
            .
          </p>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5" data-testid="kpis">
            <Kpi label="Total jobs" value={String(data.kpis.totalJobs)} note="submitted in period, excl. cancelled" />
            <Kpi label="Jobs completed" value={String(data.kpis.jobsCompleted)} note="Test END in period" />
            <Kpi label="Average turnaround" value={data.kpis.avgTurnaroundDays === null ? "–" : `${data.kpis.avgTurnaroundDays} d`} note="Submission Date → Closed" />
            <Kpi label="Overdue for calibration" value={String(data.overdue.length)} note="today" danger={data.overdue.length > 0} />
            <Kpi label="Overall utilisation" value={data.kpis.overallUtilisation === null ? "–" : `${data.kpis.overallUtilisation} %`} note="test equipment" />
          </div>

          <DashboardCharts data={data} />

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardTitle className="text-base">Top 5 most used</CardTitle>
              {top5.length === 0 ? (
                <p className="text-sm text-muted-foreground">No usage recorded in this period.</p>
              ) : (
                <ol className="list-decimal space-y-1 pl-5 text-sm" data-testid="top5">
                  {top5.map((e) => (
                    <li key={e.id}>
                      <b>{e.label}</b> {e.description} – {e.usedHours} h ({e.jobs} job(s))
                    </li>
                  ))}
                </ol>
              )}
            </Card>
            <Card>
              <CardTitle className="text-base">Idle equipment ({idle.length}) – 0 h in this period</CardTitle>
              <p className="text-sm" data-testid="idle">
                {idle.map((e) => e.label).join(", ") || "None"}
              </p>
            </Card>
          </div>

          <Card>
            <CardTitle className="text-base">All equipment and tools</CardTitle>
            <p className="mb-2 text-xs text-muted-foreground">
              Used = actual Test END − Test START, clipped to the period. Available = scheduled hours up to today. Unavailable = hours on days the item was out of
              service or overdue for calibration (not counted as available).
            </p>
            <Table data-testid="util-table">
              <thead>
                <tr>
                  <Th>Eqt ID</Th>
                  <Th>Description</Th>
                  <Th className="text-right">Used h</Th>
                  <Th className="text-right">Available h</Th>
                  <Th className="text-right">Unavailable h</Th>
                  <Th className="text-right">Utilisation</Th>
                  <Th className="text-right">Jobs</Th>
                </tr>
              </thead>
              <tbody>
                {[...equipmentRows, ...toolRows].map((e) => (
                  <tr key={e.id} data-testid={`util-row-${e.label}`}>
                    <Td className="font-medium">
                      <Link href={`/equipment/${e.id}`} className="text-primary">
                        {e.label}
                      </Link>
                      {e.type === "TOOL" && <span className="ml-1 text-xs text-muted-foreground">tool</span>}
                    </Td>
                    <Td>{e.description}</Td>
                    <Td className="text-right tabular-nums" data-col="used">
                      {e.usedHours}
                    </Td>
                    <Td className="text-right tabular-nums">{e.availableHours}</Td>
                    <Td className="text-right tabular-nums">{e.unavailableHours || ""}</Td>
                    <Td className="text-right tabular-nums">{e.utilisation === null ? "–" : `${e.utilisation} %`}</Td>
                    <Td className="text-right tabular-nums">{e.jobs}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        </>
      )}
    </div>
  );
}

function Kpi({ label, value, note, danger }: { label: string; value: string; note: string; danger?: boolean }) {
  return (
    <Card className="p-4 sm:p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-2xl font-semibold tabular-nums ${danger ? "text-red-700" : ""}`}>{value}</p>
      <p className="text-xs text-muted-foreground">{note}</p>
    </Card>
  );
}
