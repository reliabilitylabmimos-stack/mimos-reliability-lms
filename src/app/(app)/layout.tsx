import Link from "next/link";
import { NotificationBell } from "@/components/notification-bell";
import { db } from "@/lib/db";
import { ROLE_LABEL, hasRole } from "@/lib/roles";
import { requireUser } from "@/lib/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireUser();
  const unread = await db.notification.count({ where: { userId: me.id, readAt: null } });
  const links = [
    { href: "/", label: "Home" },
    { href: "/jobs", label: "JIS" },
    { href: "/schedule", label: "Schedule" },
    { href: "/equipment", label: "Equipment" },
    { href: "/dashboard", label: "Dashboard" },
    ...(hasRole(me.role, "LAB_MANAGER")
      ? [
          { href: "/admin/holidays", label: "Public holidays" },
          { href: "/admin/users", label: "Users" },
        ]
      : []),
    ...(hasRole(me.role, "ADMIN")
      ? [
          { href: "/admin/import", label: "Master-list import" },
          { href: "/admin/notifications", label: "Notification settings" },
          { href: "/admin/outbox", label: "Outbox" },
          { href: "/admin/settings", label: "Settings" },
        ]
      : []),
  ];
  return (
    <div className="min-h-screen">
      <header className="no-print border-b border-border bg-background">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/" className="flex items-center gap-2 font-semibold">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/mimos-logo.png" alt="MIMOS" width={36} height={36} className="h-9 w-9 rounded-sm" />
            Reliability Lab LMS
          </Link>
          <nav className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {links.map((l) => (
              <Link key={l.href} href={l.href} className="text-muted-foreground hover:text-foreground">
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <NotificationBell key={unread} initialCount={unread} />
            <span className="text-muted-foreground">
              {me.name} · {ROLE_LABEL[me.role]}
            </span>
            <Link href="/change-password" className="text-primary">
              Password
            </Link>
            <a href="/logout" className="text-primary">
              Sign out
            </a>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl p-4">{children}</main>
    </div>
  );
}
