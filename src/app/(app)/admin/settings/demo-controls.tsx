"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert, Button } from "@/components/ui";
import { createDemoAction, deleteDemoAction } from "./demo-actions";

export function DemoControls({ count }: { count: number }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      <p className="text-sm">
        Demo jobs in the database: <b data-testid="demo-count">{count}</b>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={pending || count > 0}
          onClick={() =>
            start(async () => {
              setMsg(await createDemoAction());
              router.refresh();
            })
          }
        >
          Create demo jobs
        </Button>
        <Button
          variant="destructive"
          disabled={pending || count === 0}
          onClick={() => {
            if (!window.confirm(`Permanently delete all ${count} demo job(s)? Real jobs are not affected.`)) return;
            start(async () => {
              setMsg(await deleteDemoAction());
              router.refresh();
            });
          }}
        >
          Delete all demo data
        </Button>
      </div>
      {msg && <Alert tone={msg.ok ? "success" : "error"}>{msg.message}</Alert>}
    </div>
  );
}
