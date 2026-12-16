"use client";

import { useActionState } from "react";
import { Alert, Button, Input, Label } from "@/components/ui";
import { saveSettingsAction, type SettingsState } from "./actions";

export function SettingsForm({ jobNoPattern, allowedEmailDomains }: { jobNoPattern: string; allowedEmailDomains: string }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(saveSettingsAction, {});
  return (
    <form action={action} className="space-y-5">
      <div>
        <Label htmlFor="jobNoPattern">Job No. pattern</Label>
        <Input id="jobNoPattern" name="jobNoPattern" defaultValue={jobNoPattern} placeholder="(empty = manual entry)" />
        <p className="mt-1 text-xs text-muted-foreground">
          Leave empty to type each Job No. by hand (the LMS checks it is unique). To have new JIS pre-filled, enter the lab&apos;s own scheme using
          tokens {"{YYYY}"} {"{YY}"} {"{MM}"} {"{DD}"} and one running number {"{SEQ}"} or {"{SEQ:4}"} (4 digits). The LMS does not assume a scheme.
        </p>
      </div>
      <div>
        <Label htmlFor="allowedEmailDomains">Allowed e-mail domains for user records</Label>
        <Input id="allowedEmailDomains" name="allowedEmailDomains" defaultValue={allowedEmailDomains} placeholder="(empty = any domain)" />
        <p className="mt-1 text-xs text-muted-foreground">Comma-separated, e.g. a company domain. Empty allows any domain.</p>
      </div>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      {state.message && <Alert tone="success">{state.message}</Alert>}
      <Button type="submit" disabled={pending}>
        Save
      </Button>
    </form>
  );
}
