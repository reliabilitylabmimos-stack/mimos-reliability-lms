"use server";

import { revalidatePath } from "next/cache";
import { diffFields, writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { validateJobNoPattern } from "@/lib/jis/job-no";
import { requireUser } from "@/lib/session";
import { getSettings, setSetting } from "@/lib/settings";

export interface SettingsState {
  error?: string;
  message?: string;
}

export async function saveSettingsAction(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  const me = await requireUser("ADMIN");
  const jobNoPattern = String(formData.get("jobNoPattern") ?? "").trim();
  const domains = String(formData.get("allowedEmailDomains") ?? "")
    .split(/[,\s]+/)
    .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);

  if (jobNoPattern.length > 100) return { error: "Job No. pattern is too long." };
  const patternError = validateJobNoPattern(jobNoPattern);
  if (patternError) return { error: patternError };
  const bad = domains.find((d) => !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d));
  if (bad) return { error: `"${bad}" is not a valid domain.` };

  const before = await getSettings();
  const after = { jobNoPattern, allowedEmailDomains: domains };
  await db.$transaction(async (tx) => {
    await setSetting(tx, "jobNoPattern", jobNoPattern);
    await setSetting(tx, "allowedEmailDomains", domains);
    await writeAudit(tx, { entityType: "Setting", entityId: "app", action: "UPDATE", userId: me.id, changes: diffFields(before as never, after) });
  });
  revalidatePath("/admin/settings");
  return { message: "Settings saved." };
}
