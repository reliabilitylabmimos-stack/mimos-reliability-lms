"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const POLL_MS = 60_000;
const SEEN_KEY = "lms-notified-ids";

/** Bell with unread count. While the tab is open it polls and shows a desktop pop-up for new unread items (if permitted). */
export function NotificationBell({ initialCount }: { initialCount: number }) {
  const [count, setCount] = useState(initialCount);
  const pathname = usePathname();

  useEffect(() => {
    let stopped = false;
    async function poll() {
      try {
        const res = await fetch("/api/notifications", { cache: "no-store" });
        if (!res.ok || stopped) return;
        const data = (await res.json()) as { count: number; latest: { id: string; title: string; body: string; link: string | null }[] };
        setCount(data.count);
        if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
        const seen = new Set<string>(JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]"));
        for (const n of data.latest) {
          if (seen.has(n.id)) continue;
          seen.add(n.id);
          const popup = new Notification(n.title, { body: n.body, tag: n.id });
          popup.onclick = () => {
            window.focus();
            if (n.link) window.location.href = n.link;
          };
        }
        localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-500)));
      } catch {
        // offline or signed out – try again next time
      }
    }
    poll();
    const t = setInterval(poll, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(t);
    };
  }, [pathname]);

  return (
    <Link href="/notifications" className="relative inline-flex h-11 w-11 items-center justify-center rounded-md hover:bg-muted" aria-label={`Notifications: ${count} unread`} data-testid="notification-bell">
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      </svg>
      {count > 0 && (
        <span className="absolute -top-0.5 -right-0.5 min-w-5 rounded-full bg-red-600 px-1 text-center text-xs leading-5 font-semibold text-white">{count > 99 ? "99+" : count}</span>
      )}
    </Link>
  );
}
