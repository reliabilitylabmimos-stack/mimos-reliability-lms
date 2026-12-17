import Link from "next/link";
import { RecipientList } from "@/components/recipient-list";
import { Alert, Card, CardTitle } from "@/components/ui";
import type { CheckSummary } from "@/lib/calibration/check";
import { formatDateTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { emailConfigured } from "@/lib/email";
import { requireUser } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import { CalibrationEmailToForm, CheckResult, RunCheckForm, TestEmailForm } from "./notification-forms";

export default async function NotificationSettingsPage() {
  const me = await requireUser("ADMIN");
  const [last, extras, users, settings] = await Promise.all([
    db.setting.findUnique({ where: { key: "lastCalibrationRun" } }),
    db.equipmentRecipient.findMany({ where: { equipmentId: null, deletedAt: null }, include: { user: { select: { name: true, email: true } } } }),
    db.user.findMany({ where: { isActive: true, deletedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    getSettings(),
  ]);
  const groupTo = settings.calibrationEmailTo;
  const lastRun = last?.value as (CheckSummary & { at: string }) | undefined;

  return (
    <div className="space-y-6">
      <Card>
        <CardTitle>E-mail sender</CardTitle>
        {emailConfigured() ? (
          <p className="text-sm">
            SMTP is configured. Sender: <b>{process.env.EMAIL_FROM || process.env.SMTP_USER}</b> via {process.env.SMTP_HOST}:{process.env.SMTP_PORT || 465}.
          </p>
        ) : (
          <Alert tone="warning">SMTP is not configured (SMTP_HOST is empty). In local development e-mails are recorded in the Outbox but NOT delivered.</Alert>
        )}
        <div className="mt-4">
          <TestEmailForm defaultAddress={me.email ?? ""} />
        </div>
        <p className="mt-3 text-sm">
          <Link href="/admin/outbox" className="text-primary">
            Open the Outbox →
          </Link>
        </p>
      </Card>

      <Card>
        <CardTitle>Calibration e-mail recipient</CardTitle>
        <p className="mb-3 text-sm text-muted-foreground" data-testid="email-mode">
          {groupTo.length
            ? `All calibration e-mails go only to ${groupTo.join(", ")}. Users still see reminders in the app (bell and Notification Centre) but get no personal e-mail.`
            : "No group address set: each recipient below gets the e-mail at the address on their user account."}
        </p>
        <CalibrationEmailToForm current={groupTo} />
      </Card>

      <Card>
        <CardTitle>Calibration check</CardTitle>
        <p className="mb-3 text-sm text-muted-foreground">
          Runs automatically once a day (Vercel Cron, 08:00–08:59 MYT). Reminders fire 30, 14 and 7 days before the due date, on the due date, then weekly while
          overdue. Each reminder fires once; recipients get one digest per day, and only on days with new reminders.
        </p>
        {lastRun && (
          <p className="mb-3 text-sm">
            Last run: {formatDateTime(new Date(lastRun.at))} ({lastRun.source}, as of {lastRun.today}) – {lastRun.newTriggers.length} new reminder(s),{" "}
            {lastRun.emailsQueued} e-mail(s) queued, {lastRun.sent} sent, {lastRun.failed} failed.
          </p>
        )}
        <RunCheckForm />
        {lastRun && (
          <div className="mt-4">
            <CheckResult summary={lastRun} />
          </div>
        )}
      </Card>

      <Card>
        <CardTitle>Recipients for all equipment</CardTitle>
        <p className="mb-3 text-sm text-muted-foreground">
          By default each item&apos;s reminders go to all Lab Managers, the item&apos;s owner and all Engineers. Add people here to receive reminders for every item;
          add them on an item&apos;s page for that item only.
        </p>
        <RecipientList
          equipmentId={null}
          editable
          users={users}
          rows={extras.map((x) => ({ id: x.id, label: x.email ?? `${x.user?.name} (${x.user?.email ?? "no e-mail – in-app only"})` }))}
        />
      </Card>
    </div>
  );
}
