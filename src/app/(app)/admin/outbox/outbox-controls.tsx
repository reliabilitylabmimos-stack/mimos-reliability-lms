"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { sendPendingNowAction } from "../notifications/actions";

export function CopyEmailButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? "Copied" : "Copy email text"}
    </Button>
  );
}

export function SendPendingButton() {
  const router = useRouter();
  const [result, setResult] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex items-center gap-3">
      {result && <span className="text-sm text-muted-foreground">{result}</span>}
      <Button
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await sendPendingNowAction();
            setResult(`${r.sent} sent, ${r.failed} failed`);
            router.refresh();
          })
        }
      >
        {pending ? "Sending…" : "Send pending now (max 20)"}
      </Button>
    </div>
  );
}
