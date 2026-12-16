"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { markReadAction, setEmailPreferenceAction } from "./actions";

export function MarkReadButton({ id, label }: { id: string; label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await markReadAction(id);
          router.refresh();
        })
      }
    >
      {label}
    </Button>
  );
}

export function EmailPreference({ on, hasEmail }: { on: boolean; hasEmail: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="space-y-1">
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input
          type="checkbox"
          className="h-5 w-5"
          checked={on}
          disabled={pending}
          onChange={(e) => {
            const v = e.target.checked;
            start(async () => {
              await setEmailPreferenceAction(v);
              router.refresh();
            });
          }}
        />
        E-mail me calibration reminders
      </label>
      {!hasEmail && <p className="text-sm text-amber-800">Your user record has no e-mail address, so you only get in-app notifications. Ask an Admin to add one.</p>}
    </div>
  );
}

export function DesktopAlertToggle() {
  const [perm, setPerm] = useState<NotificationPermission | "unsupported" | null>(null);
  useEffect(() => {
    // Read the browser's permission once mounted (not available during server render).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPerm(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
  }, []);
  if (perm === null) return null;
  if (perm === "unsupported") return <p className="text-sm text-muted-foreground">This browser does not support desktop notifications.</p>;
  if (perm === "granted") return <p className="text-sm">Desktop pop-ups are on while the LMS tab is open.</p>;
  if (perm === "denied") return <p className="text-sm text-muted-foreground">Desktop pop-ups are blocked in this browser&apos;s site settings.</p>;
  return (
    <Button variant="outline" onClick={async () => setPerm(await Notification.requestPermission())}>
      Turn on desktop pop-ups
    </Button>
  );
}
