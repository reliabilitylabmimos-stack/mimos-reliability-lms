import Link from "next/link";
import { Alert, Card, CardTitle } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { hasRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { DesktopAlertToggle, EmailPreference, MarkReadButton } from "./notification-controls";

export default async function NotificationCentrePage() {
  const me = await requireUser();
  const [items, pref] = await Promise.all([
    db.notification.findMany({ where: { userId: me.id }, orderBy: { createdAt: "desc" }, take: 200 }),
    db.user.findUniqueOrThrow({ where: { id: me.id }, select: { emailNotifications: true } }),
  ]);
  const unread = items.filter((n) => !n.readAt).length;

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="mb-0">Notification Centre</CardTitle>
          {unread > 0 && <MarkReadButton id="all" label={`Mark all ${unread} as read`} />}
        </div>
        {items.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">No notifications.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border" data-testid="notification-list">
            {items.map((n) => (
              <li key={n.id} className={`flex flex-wrap items-start justify-between gap-3 py-3 ${n.readAt ? "opacity-70" : ""}`}>
                <div>
                  <p className="font-medium">
                    {!n.readAt && <span className="mr-2 inline-block h-2 w-2 rounded-full bg-red-600" aria-label="unread" />}
                    {n.link ? (
                      <Link className="text-primary hover:underline" href={n.link}>
                        {n.title}
                      </Link>
                    ) : (
                      n.title
                    )}
                  </p>
                  <p className="text-sm">{n.body}</p>
                  <p className="text-xs text-muted-foreground">{formatDateTime(n.createdAt)}</p>
                </div>
                {!n.readAt && <MarkReadButton id={n.id} label="Mark read" />}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardTitle>My notifications</CardTitle>
        <EmailPreference on={pref.emailNotifications} hasEmail={!!me.email} />
        {hasRole(me.role, "LAB_MANAGER") && (
          <Alert tone="info" className="mt-3">
            As a Lab Manager you always receive Overdue calibration e-mails, even with e-mail reminders turned off.
          </Alert>
        )}
        <div className="mt-4">
          <DesktopAlertToggle />
        </div>
      </Card>
    </div>
  );
}
