"use client";

import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button, Card, CardTitle } from "@/components/ui";
import type { DashboardData } from "@/lib/utilisation/server";

// One series per chart → one hue, no legend; text stays in text colours.
const SERIES = "#257de0";
const GRID = "#e5e7eb";
const TEXT2 = "#64748b";
const ROW_H = 26;

type Row = { name: string; value: number; detail?: string };

function RankedBars({ title, rows, unit, testId, empty }: { title: string; rows: Row[]; unit: string; testId: string; empty: string }) {
  return (
    <Card data-testid={testId}>
      <CardTitle className="text-base">{title}</CardTitle>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div style={{ height: Math.max(80, rows.length * ROW_H + 40) }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 48, bottom: 4, left: 8 }} barCategoryGap={2}>
              <CartesianGrid horizontal={false} stroke={GRID} />
              <XAxis type="number" tick={{ fontSize: 11, fill: TEXT2 }} axisLine={false} tickLine={false} unit={unit === "%" ? "%" : ""} />
              <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11, fill: TEXT2 }} axisLine={false} tickLine={false} interval={0} />
              <Tooltip
                cursor={{ fill: "rgba(100,116,139,0.08)" }}
                formatter={(v) => [`${v}${unit === "%" ? " %" : ` ${unit}`}`, title]}
                labelFormatter={(l, p) => {
                  const d = (p?.[0]?.payload as Row | undefined)?.detail;
                  return d ? `${l} – ${d}` : String(l);
                }}
              />
              <Bar dataKey="value" fill={SERIES} radius={[0, 4, 4, 0]} maxBarSize={18} isAnimationActive={false}>
                <LabelList dataKey="value" position="right" fontSize={11} fill={TEXT2} formatter={(v) => (unit === "%" ? `${v} %` : String(v))} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}

const TOP_CLIENTS = 10;

export function DashboardCharts({ data }: { data: DashboardData }) {
  const equipment = data.perEquipment.filter((e) => e.type === "EQUIPMENT");
  const tools = data.perEquipment.filter((e) => e.type === "TOOL");
  const util = equipment
    .filter((e) => e.utilisation !== null && e.usedHours > 0) // 0 h items are listed under "Idle equipment"
    .sort((a, b) => b.utilisation! - a.utilisation! || a.label.localeCompare(b.label))
    .map((e) => ({ name: e.label, value: e.utilisation!, detail: `${e.usedHours} h of ${e.availableHours} h` }));
  const jobs = equipment
    .filter((e) => e.jobs > 0)
    .sort((a, b) => b.jobs - a.jobs || a.label.localeCompare(b.label))
    .map((e) => ({ name: e.label, value: e.jobs }));
  const toolUse = tools
    .filter((e) => e.jobs > 0)
    .sort((a, b) => b.jobs - a.jobs || a.label.localeCompare(b.label))
    .map((e) => ({ name: e.label, value: e.jobs, detail: e.description }));
  const clients = data.byClient.slice(0, TOP_CLIENTS).map((c) => ({ name: c.name, value: c.hours }));
  const other = data.byClient.slice(TOP_CLIENTS).reduce((s, c) => s + c.hours, 0);
  if (other > 0) clients.push({ name: "Other clients", value: Math.round(other * 10) / 10 });
  const trend = data.monthly.map((m) => ({ name: new Date(`${m.month}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }), value: m.usedHours }));

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <RankedBars title="Utilisation % by equipment" rows={util} unit="%" testId="chart-utilisation" empty="No equipment was used in this period." />
      <Card data-testid="chart-trend">
        <CardTitle className="text-base">Monthly test hours ({data.monthly[0]?.month.slice(0, 4)})</CardTitle>
        <div style={{ height: 260 }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={trend} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
              <CartesianGrid vertical={false} stroke={GRID} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: TEXT2 }} axisLine={{ stroke: GRID }} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: TEXT2 }} axisLine={false} tickLine={false} width={44} />
              <Tooltip formatter={(v) => [`${v} h`, "Test hours"]} />
              <Line type="linear" dataKey="value" stroke={SERIES} strokeWidth={2} dot={{ r: 4, fill: SERIES, strokeWidth: 0 }} activeDot={{ r: 5 }} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>
      <RankedBars title="Jobs per equipment" rows={jobs} unit="job(s)" testId="chart-jobs" empty="No jobs with actual Test START/END in this period." />
      <RankedBars title="Tools usage count (jobs)" rows={toolUse} unit="job(s)" testId="chart-tools" empty="No tools used in this period." />
      <RankedBars title="Usage by test category" rows={data.byCategory.map((c) => ({ name: c.name, value: c.hours }))} unit="h" testId="chart-category" empty="No usage in this period." />
      <RankedBars title="Usage by client" rows={clients} unit="h" testId="chart-client" empty="No usage in this period." />
    </div>
  );
}

/** Excel workbook of the dashboard data, and PDF via the browser's print dialog. */
export function ExportButtons({ data, label }: { data: DashboardData; label: string }) {
  async function exportXlsx() {
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    const add = (name: string, rows: Record<string, unknown>[]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{ "(no data)": "" }]), name);
    add("Summary", [
      { Measure: "Period", Value: `${data.period.from} to ${data.period.to}` },
      { Measure: "Total jobs (submitted, excl. cancelled)", Value: data.kpis.totalJobs },
      { Measure: "Jobs completed (Test END in period)", Value: data.kpis.jobsCompleted },
      { Measure: "Average turnaround, days (Submission → Closed)", Value: data.kpis.avgTurnaroundDays ?? "" },
      { Measure: "Equipment overdue for calibration (today)", Value: data.overdue.length },
      { Measure: "Overdue items", Value: data.overdue.join(", ") },
      { Measure: "Overall utilisation % (test equipment)", Value: data.kpis.overallUtilisation ?? "" },
    ]);
    add(
      "Utilisation",
      data.perEquipment.map((e) => ({
        "Eqt ID": e.label,
        Type: e.type === "EQUIPMENT" ? "Equipment" : "Tool",
        Description: e.description,
        "Used h": e.usedHours,
        "Available h": e.availableHours,
        "Unavailable h": e.unavailableHours,
        "Utilisation %": e.utilisation ?? "",
        Jobs: e.jobs,
      })),
    );
    add("Monthly", data.monthly.map((m) => ({ Month: m.month, "Test hours": m.usedHours })));
    add("By test category", data.byCategory.map((c) => ({ "Test category": c.name, Hours: c.hours })));
    add("By client", data.byClient.map((c) => ({ "Client ID": c.name, Hours: c.hours })));
    XLSX.writeFile(wb, `utilisation-${label.replace(/\s+/g, "-").toLowerCase()}.xlsx`);
  }
  return (
    <div className="flex gap-2">
      <Button type="button" variant="outline" onClick={exportXlsx}>
        Export Excel
      </Button>
      <Button type="button" variant="outline" onClick={() => window.print()}>
        Export PDF
      </Button>
    </div>
  );
}
