import Link from "next/link";
import { Alert, Badge, Card, CardTitle, Table, Td, Th } from "@/components/ui";
import type { EmailStatus } from "@/generated/prisma/enums";
import { formatDateTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { emailConfigured } from "@/lib/email";
import { requireUser } from "@/lib/session";
import { CopyEmailButton, SendPendingButton } from "./outbox-controls";

const TONE = { PENDING: "amber", SENT: "green", FAILED: "red" } as const;
const FILTERS: (EmailStatus | "ALL")[] = ["ALL", "PENDING", "SENT", "FAILED"];

export default async function OutboxPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireUser("ADMIN");
  const { status } = await searchParams;
  const filter = FILTERS.includes(status as EmailStatus) ? (status as EmailStatus) : undefined;
  const [rows, counts] = await Promise.all([
    db.emailOutbox.findMany({
      where: filter ? { status: filter } : {},
      orderBy: { createdAt: "desc" },
      take: 200,
      include: { logs: { orderBy: { createdAt: "desc" }, take: 1 } },
    }),
    db.emailOutbox.groupBy({ by: ["status"], _count: true }),
  ]);
  const count = (s: EmailStatus) => counts.find((c) => c.status === s)?._count ?? 0;

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle className="mb-0">Outbox</CardTitle>
        <SendPendingButton />
      </div>
      {!emailConfigured() && (
        <Alert tone="warning" className="mt-3">
          SMTP is not configured: e-mails are recorded here but NOT delivered. Use “Copy email text” to send them manually.
        </Alert>
      )}
      <div className="my-3 flex flex-wrap gap-3 text-sm">
        {FILTERS.map((f) => (
          <Link key={f} href={f === "ALL" ? "/admin/outbox" : `/admin/outbox?status=${f}`} className={(filter ?? "ALL") === f ? "font-semibold" : "text-primary"}>
            {f === "ALL" ? "All" : `${f[0]}${f.slice(1).toLowerCase()} (${count(f)})`}
          </Link>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No e-mails.</p>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Created</Th>
              <Th>To</Th>
              <Th>Subject</Th>
              <Th>Status</Th>
              <Th>Attempts</Th>
              <Th>Last SMTP response</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id} data-testid="outbox-row">
                <Td className="whitespace-nowrap">{formatDateTime(m.createdAt)}</Td>
                <Td>{m.toAddress}</Td>
                <Td>{m.subject}</Td>
                <Td>
                  <Badge tone={TONE[m.status]}>{m.status}</Badge>
                  {m.sentAt && <div className="text-xs text-muted-foreground">{formatDateTime(m.sentAt)}</div>}
                </Td>
                <Td>{m.attempts}</Td>
                <Td className="max-w-xs text-xs break-words">{m.logs[0]?.smtpResponse ?? m.lastError ?? "–"}</Td>
                <Td>
                  <CopyEmailButton text={`To: ${m.toAddress}\nSubject: ${m.subject}\n\n${m.textBody}`} />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}
