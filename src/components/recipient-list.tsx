"use client";

import { useState, useTransition } from "react";
import { addRecipientAction, removeRecipientAction } from "@/app/(app)/admin/notifications/actions";
import { Alert, Button, Input, Select } from "@/components/ui";

export interface RecipientRow {
  id: string;
  label: string;
}

/** Extra calibration-alert recipients for one item, or (equipmentId = null) for all items. */
export function RecipientList({
  equipmentId,
  rows,
  users,
  editable,
}: {
  equipmentId: string | null;
  rows: RecipientRow[];
  users: { id: string; name: string }[];
  editable: boolean;
}) {
  const [userId, setUserId] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2">
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No extra recipients.</p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border text-sm">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between px-3 py-2">
              <span>{r.label}</span>
              {editable && (
                <Button size="sm" variant="ghost" disabled={pending} onClick={() => start(async () => void (await removeRecipientAction(r.id)))}>
                  Remove
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editable && (
        <div className="flex flex-wrap items-end gap-2">
          <Select aria-label="Add user" className="w-48" value={userId} onChange={(e) => setUserId(e.target.value)}>
            <option value="">Add a user…</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>
          <span className="pb-2 text-sm text-muted-foreground">or</span>
          <Input aria-label="Add e-mail" className="w-64" type="email" placeholder="name@company e-mail" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button
            size="sm"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await addRecipientAction(equipmentId, userId || null, email);
                setError(res.error ?? null);
                if (!res.error) {
                  setUserId("");
                  setEmail("");
                }
              })
            }
          >
            Add
          </Button>
        </div>
      )}
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}
