"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui";
import { removeJobAction } from "./actions";

/** Removes a Draft/Cancelled JIS from the list after asking for a reason. */
export function RemoveJobButton({
  jobId,
  label,
}: {
  jobId: string;
  label: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={pending}
      onClick={() => {
        const reason = window.prompt(
          `Remove ${label} from the list?\nThe record is kept in the audit trail.\n\nReason (required):`,
        );
        if (reason === null) return;
        start(async () => {
          const res = await removeJobAction(jobId, reason);
          if (!res.ok) return window.alert(res.error);
          if (res.errors.length) return window.alert(res.errors.join("\n"));
          router.refresh();
        });
      }}
    >
      {pending ? "Removing…" : "Remove"}
    </Button>
  );
}
