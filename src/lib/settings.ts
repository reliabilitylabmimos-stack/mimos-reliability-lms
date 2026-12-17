import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

// Admin-configurable settings with their defaults.
// Nothing here invents MIMOS conventions: the Job No. pattern defaults to
// manual entry, and the e-mail domain allow-list defaults to "any".
export interface AppSettings {
  /** Empty = manual Job No. entry (uniqueness checked). Otherwise a pattern, see README. */
  jobNoPattern: string;
  /** Lower-case domains such as "mimos.my". Empty = any domain allowed on user records. */
  allowedEmailDomains: string[];
  /**
   * Calibration e-mails go ONLY to these addresses (e.g. a group mailbox).
   * Empty = each recipient user gets their own e-mail. In-app notifications are unaffected.
   */
  calibrationEmailTo: string[];
}

export const DEFAULT_SETTINGS: AppSettings = {
  jobNoPattern: "",
  allowedEmailDomains: [],
  calibrationEmailTo: [],
};

export async function getSettings(): Promise<AppSettings> {
  const rows = await db.setting.findMany({ where: { key: { in: Object.keys(DEFAULT_SETTINGS) } } });
  const out: AppSettings = { ...DEFAULT_SETTINGS };
  for (const r of rows) (out as unknown as Record<string, unknown>)[r.key] = r.value;
  return out;
}

export async function setSetting<K extends keyof AppSettings>(tx: Prisma.TransactionClient, key: K, value: AppSettings[K]) {
  await tx.setting.upsert({
    where: { key },
    create: { key, value: value as unknown as Prisma.InputJsonValue },
    update: { value: value as unknown as Prisma.InputJsonValue },
  });
}

export function emailDomainAllowed(email: string, allowed: string[]): boolean {
  if (allowed.length === 0) return true;
  const domain = email.split("@")[1]?.toLowerCase();
  return !!domain && allowed.includes(domain);
}
