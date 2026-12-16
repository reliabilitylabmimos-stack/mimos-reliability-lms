"use client";

import { useActionState, useState, useTransition } from "react";
import { Alert, Button, Input, Label, Select } from "@/components/ui";
import { ROLE_LABEL, ROLES } from "@/lib/roles";
import {
  changeRoleAction,
  createUserAction,
  resetPasswordAction,
  setActiveAction,
  unlockUserAction,
  type UserActionState,
} from "./actions";

function Result({ state }: { state: UserActionState }) {
  if (state.error) return <Alert tone="error">{state.error}</Alert>;
  if (!state.message) return null;
  return (
    <Alert tone="success">
      {state.message}
      {state.temporaryPassword && <code className="ml-2 rounded bg-white px-2 py-1 font-mono text-base select-all">{state.temporaryPassword}</code>}
    </Alert>
  );
}

export function CreateUserForm() {
  const [state, action, pending] = useActionState<UserActionState, FormData>(createUserAction, {});
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
      <div>
        <Label htmlFor="username">Username</Label>
        <Input id="username" name="username" required autoCapitalize="none" />
      </div>
      <div>
        <Label htmlFor="name">Full name</Label>
        <Input id="name" name="name" required />
      </div>
      <div>
        <Label htmlFor="email">E-mail (for notifications)</Label>
        <Input id="email" name="email" type="email" />
      </div>
      <div>
        <Label htmlFor="role">Role</Label>
        <Select id="role" name="role" defaultValue="TECHNICIAN">
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex items-end">
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Creating…" : "Create user"}
        </Button>
      </div>
      <div className="sm:col-span-2 lg:col-span-5">
        <Result state={state} />
      </div>
    </form>
  );
}

export function UserRowActions({
  user,
  isAdmin,
}: {
  user: { id: string; username: string; role: string; isActive: boolean; locked: boolean };
  isAdmin: boolean;
}) {
  const [state, setState] = useState<UserActionState>({});
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<UserActionState>) => start(async () => setState(await fn()));

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Select
          aria-label={`Role of ${user.username}`}
          className="h-8 w-auto py-0"
          defaultValue={user.role}
          disabled={pending || (!isAdmin && user.role === "ADMIN")}
          onChange={(e) => run(() => changeRoleAction(user.id, e.target.value))}
        >
          {ROLES.filter((r) => isAdmin || r !== "ADMIN" || user.role === "ADMIN").map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </Select>
        {isAdmin && (
          <>
            <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => resetPasswordAction(user.id))}>
              Reset password
            </Button>
            {user.locked && (
              <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => unlockUserAction(user.id))}>
                Unlock
              </Button>
            )}
            {user.isActive ? (
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => {
                  const reason = window.prompt(`Reason for deactivating ${user.username}?`);
                  if (reason) run(() => setActiveAction(user.id, false, reason));
                }}
              >
                Deactivate
              </Button>
            ) : (
              <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => setActiveAction(user.id, true, ""))}>
                Reactivate
              </Button>
            )}
          </>
        )}
      </div>
      <Result state={state} />
    </div>
  );
}
