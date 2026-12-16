"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert, Button, Input, Label } from "@/components/ui";
import { addHolidayAction, removeHolidayAction } from "./actions";

export function AddHolidayForm() {
  const router = useRouter();
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <Label htmlFor="hol-date">Date</Label>
          <Input id="hol-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="min-w-56 flex-1">
          <Label htmlFor="hol-name">Holiday name</Label>
          <Input id="hol-name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <Button
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await addHolidayAction(date, name);
              setError(res.error ?? null);
              if (!res.error) {
                setDate("");
                setName("");
                router.refresh();
              }
            })
          }
        >
          Add holiday
        </Button>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}

export function RemoveHolidayButton({ id }: { id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await removeHolidayAction(id);
          router.refresh();
        })
      }
    >
      Remove
    </Button>
  );
}
