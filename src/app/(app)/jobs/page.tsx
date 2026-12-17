import Link from "next/link";
import { Badge, Button, Card, CardTitle, Table, Td, Th } from "@/components/ui";
import type { JobStatus } from "@/generated/prisma/enums";
import { formatDateTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { TEST_CATEGORY_LABEL } from "@/lib/jis/form-text";
import { canRemoveJob, STATUS_LABEL, STATUS_TONE } from "@/lib/jis/workflow";
import { requireUser } from "@/lib/session";
import { createJobAction } from "./actions";
import { RemoveJobButton } from "./remove-job-button";

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const me = await requireUser();
  const { status } = await searchParams;
  const statusFilter =
    status && status in STATUS_LABEL ? (status as JobStatus) : undefined;
  const jobs = await db.job.findMany({
    where: {
      deletedAt: null,
      ...(statusFilter ? { status: statusFilter } : {}),
    },
    orderBy: { updatedAt: "desc" },
    take: 200,
    include: {
      testInfo: { include: { assignedTechnician: { select: { name: true } } } },
      createdBy: { select: { name: true } },
    },
  });

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <CardTitle className="mb-0">Job Information Sheets</CardTitle>
        <form action={createJobAction} className="ml-auto">
          <span className="mr-1 text-sm text-muted-foreground">New JIS:</span>
          <Button type="submit" name="form" value="general" className="mr-2">
            General form
          </Button>
          <Button type="submit" name="form" value="esd">
            ESD form
          </Button>
        </form>
      </div>
      <form className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <span>Status:</span>
        <Link
          href="/jobs"
          className={!statusFilter ? "font-semibold" : "text-primary"}
        >
          All
        </Link>
        {(Object.keys(STATUS_LABEL) as JobStatus[]).map((s) => (
          <Link
            key={s}
            href={`/jobs?status=${s}`}
            className={statusFilter === s ? "font-semibold" : "text-primary"}
          >
            {STATUS_LABEL[s]}
          </Link>
        ))}
      </form>
      {jobs.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No JIS records yet. Press “General form” or “ESD form” to key in the first one.
        </p>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Job No.</Th>
              <Th>Client ID</Th>
              <Th>Product Description</Th>
              <Th>Test Category</Th>
              <Th>Status</Th>
              <Th>Planned Start</Th>
              <Th>Assigned Technician</Th>
              <Th>Created by</Th>
              <Th>
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((j) => (
              <tr key={j.id}>
                <Td className="font-medium whitespace-nowrap">
                  <Link href={`/jobs/${j.id}`} className="text-primary">
                    {j.jobNo ?? "(no Job No.)"}
                  </Link>
                  {j.isDemo && <Badge className="ml-2">demo</Badge>}
                </Td>
                <Td>{j.clientId}</Td>
                <Td className="max-w-80 truncate">{j.productDescription}</Td>
                <Td>
                  {j.testInfo?.testCategory
                    ? TEST_CATEGORY_LABEL[j.testInfo.testCategory]
                    : ""}
                </Td>
                <Td>
                  <Badge tone={STATUS_TONE[j.status]}>
                    {STATUS_LABEL[j.status]}
                  </Badge>
                </Td>
                <Td className="whitespace-nowrap">
                  {formatDateTime(j.testInfo?.plannedStart)}
                </Td>
                <Td>{j.testInfo?.assignedTechnician?.name}</Td>
                <Td>{j.createdBy.name}</Td>
                <Td>
                  {canRemoveJob(j, me) && (
                    <RemoveJobButton
                      jobId={j.id}
                      label={j.jobNo ?? "this JIS"}
                    />
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}
