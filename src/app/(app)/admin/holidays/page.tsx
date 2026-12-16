import Link from "next/link";
import { Card, CardTitle, Table, Td, Th } from "@/components/ui";
import { formatDbDate, todayMyt } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { AddHolidayForm, RemoveHolidayButton } from "./holiday-forms";
import { HolidayUpload } from "./holiday-upload";

export default async function HolidaysPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  await requireUser("LAB_MANAGER");
  const { year: y } = await searchParams;
  const year = /^\d{4}$/.test(y ?? "")
    ? Number(y)
    : Number(todayMyt().slice(0, 4));
  const holidays = await db.publicHoliday.findMany({
    where: {
      deletedAt: null,
      date: { gte: new Date(`${year}-01-01`), lte: new Date(`${year}-12-31`) },
    },
    orderBy: { date: "asc" },
  });
  return (
    <Card className="max-w-3xl">
      <CardTitle>Public holidays {year}</CardTitle>
      <p className="mb-3 text-sm text-muted-foreground">
        Bench tools (8 h × working days) have no available hours on these dates.
        Enter the Malaysian public holidays that apply to the lab; none are
        pre-loaded.
      </p>
      <div className="mb-4 flex gap-4 text-sm">
        <Link
          className="text-primary"
          href={`/admin/holidays?year=${year - 1}`}
        >
          ← {year - 1}
        </Link>
        <Link
          className="text-primary"
          href={`/admin/holidays?year=${year + 1}`}
        >
          {year + 1} →
        </Link>
      </div>
      <div className="space-y-4">
        <HolidayUpload />
        <div>
          <h3 className="mb-2 font-medium">Or add one holiday</h3>
          <AddHolidayForm />
        </div>
      </div>
      {holidays.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">
          No public holidays entered for {year}.
        </p>
      ) : (
        <Table className="mt-4">
          <thead>
            <tr>
              <Th>Date</Th>
              <Th>Holiday</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {holidays.map((h) => (
              <tr key={h.id}>
                <Td>{formatDbDate(h.date)}</Td>
                <Td>{h.name}</Td>
                <Td>
                  <RemoveHolidayButton id={h.id} />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}
