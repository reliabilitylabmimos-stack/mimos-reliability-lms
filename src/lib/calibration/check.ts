// The daily calibration check (Vercel Cron 08:00–08:59 MYT, or "Run check now").
// 1. work out today's reminder stage for every item
// 2. record each new trigger once (idempotent: unique per item/due date/stage/week)
// 3. in-app notification per recipient user
// 4. one consolidated digest per recipient e-mail in the Outbox (only if new triggers)
// 5. send up to 20 Outbox e-mails; failures are retried on the next run
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { dbDateToIso, formatIsoDate, isoToDbDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { getSettings } from "@/lib/settings";
import { buildDigest, type DigestItem } from "./digest";
import { emailTargets, recipientsFor } from "./recipients";
import { calibrationStatus, type CalibrationStatus } from "./status";
import { currentStage, TRIGGER_LABEL, triggerKey, type TriggerStage } from "./triggers";

export const EMAIL_BATCH_SIZE = 20;
export const MAX_EMAIL_ATTEMPTS = 10;

export interface CheckSummary {
  today: string;
  source: string;
  byStatus: Record<CalibrationStatus, string[]>;
  newTriggers: { eqtId: string; type: string; daysRemaining: number }[];
  notificationsCreated: number;
  emailsQueued: number;
  sent: number;
  failed: number;
}

function label(e: { eqtId: string | null; importKey: string }) {
  return e.eqtId ?? e.importKey;
}

export async function runCalibrationCheck(opts: { today: string; source: "cron" | "manual"; userId?: string | null }): Promise<CheckSummary> {
  const { today } = opts;
  const equipment = await db.equipment.findMany({ where: { deletedAt: null }, orderBy: [{ type: "asc" }, { sourceRow: "asc" }] });

  const byStatus = { OVERDUE: [], DUE_30: [], DUE_60: [], VALID: [], NO_CAL_REQUIRED: [], OUT_OF_SERVICE: [], NO_CAL_DATA: [] } as Record<CalibrationStatus, string[]>;
  const staged: { item: (typeof equipment)[number]; due: string; stage: TriggerStage }[] = [];
  for (const e of equipment) {
    const due = dbDateToIso(e.dueDate);
    byStatus[calibrationStatus({ status: e.status, dueDate: due }, today).status].push(label(e));
    const stage = currentStage({ status: e.status, dueDate: due }, today);
    if (stage && due) staged.push({ item: e, due, stage });
  }

  const existing = await db.calibrationTrigger.findMany({ where: { equipmentId: { in: staged.map((s) => s.item.id) } } });
  const fired = new Set(existing.map((t) => triggerKey(t.equipmentId, dbDateToIso(t.dueDate)!, { type: t.triggerType, overdueWeek: t.overdueWeek })));
  const fresh = staged.filter((s) => !fired.has(triggerKey(s.item.id, s.due, s.stage)));

  const users = await db.user.findMany({
    where: { isActive: true, deletedAt: null },
    select: { id: true, name: true, email: true, role: true, emailNotifications: true },
  });
  const extras = await db.equipmentRecipient.findMany({ where: { deletedAt: null }, select: { equipmentId: true, userId: true, email: true } });
  const { calibrationEmailTo } = await getSettings();
  const baseUrl = process.env.APP_BASE_URL || "http://localhost:3000";

  let notificationsCreated = 0;
  let emailsQueued = 0;
  const newTriggers: CheckSummary["newTriggers"] = [];

  await db.$transaction(
    async (tx) => {
      const digests = new Map<string, { userId: string | null; items: DigestItem[]; keys: string[] }>();
      for (const s of fresh) {
        // Unique constraint makes this safe against two runs at the same time.
        const created = await tx.calibrationTrigger.createMany({
          data: [{ equipmentId: s.item.id, dueDate: isoToDbDate(s.due)!, triggerType: s.stage.type, overdueWeek: s.stage.overdueWeek, triggerDate: isoToDbDate(today)! }],
          skipDuplicates: true,
        });
        if (created.count === 0) continue;
        const key = triggerKey(s.item.id, s.due, s.stage);
        newTriggers.push({ eqtId: label(s.item), type: s.stage.type, daysRemaining: s.stage.daysRemaining });

        const description = (s.item.description ?? "").split("\n")[0].replace(/:$/, "").trim();
        const digestItem: DigestItem = {
          equipmentId: s.item.id,
          eqtId: label(s.item),
          description,
          dueDate: s.due,
          daysRemaining: s.stage.daysRemaining,
          isoScope: s.item.isoScope,
        };
        const recipients = recipientsFor(s.item, s.stage.type === "OVERDUE_WEEKLY", users, extras);
        for (const t of emailTargets(recipients, calibrationEmailTo)) {
          const d = digests.get(t.email) ?? { userId: t.userId, items: [], keys: [] };
          d.items.push(digestItem);
          d.keys.push(key);
          digests.set(t.email, d);
        }
        for (const r of recipients) {
          if (r.userId) {
            const n = await tx.notification.createMany({
              data: [
                {
                  userId: r.userId,
                  type: "CALIBRATION",
                  title: `${label(s.item)} – ${TRIGGER_LABEL[s.stage.type]}`,
                  body: `${description} · due ${formatIsoDate(s.due)}${s.stage.daysRemaining < 0 ? ` (${-s.stage.daysRemaining} day(s) overdue)` : ` (${s.stage.daysRemaining} day(s))`}`,
                  link: `/equipment/${s.item.id}`,
                  dedupeKey: `cal:${key}`,
                },
              ],
              skipDuplicates: true,
            });
            notificationsCreated += n.count;
          }
        }
      }

      for (const [email, d] of digests) {
        const hash = createHash("sha256").update(d.keys.sort().join(",")).digest("hex").slice(0, 16);
        const msg = buildDigest(d.items, baseUrl);
        const res = await tx.emailOutbox.createMany({
          data: [
            {
              digestKey: `calibration:${today}:${email}:${hash}`,
              toAddress: email,
              recipientUserId: d.userId,
              subject: msg.subject,
              textBody: msg.text,
              htmlBody: msg.html,
              items: d.items.map((i) => ({ eqtId: i.eqtId, dueDate: i.dueDate, daysRemaining: i.daysRemaining })) as unknown as Prisma.InputJsonValue,
            },
          ],
          skipDuplicates: true,
        });
        emailsQueued += res.count;
      }
    },
    { timeout: 60_000 },
  );

  const { sent, failed } = await processOutbox(EMAIL_BATCH_SIZE);

  const summary: CheckSummary = { today, source: opts.source, byStatus, newTriggers, notificationsCreated, emailsQueued, sent, failed };
  await db.setting.upsert({
    where: { key: "lastCalibrationRun" },
    create: { key: "lastCalibrationRun", value: { at: new Date().toISOString(), ...summary } as unknown as Prisma.InputJsonValue },
    update: { value: { at: new Date().toISOString(), ...summary } as unknown as Prisma.InputJsonValue },
  });
  if (opts.userId)
    await db.auditLog.create({
      data: { entityType: "CalibrationCheck", entityId: today, action: "RUN", userId: opts.userId, changes: [{ field: "newTriggers", old: null, new: newTriggers.length }] },
    });
  return summary;
}

/** Sends pending (and previously failed) Outbox e-mails, oldest first, at most `limit`. */
export async function processOutbox(limit: number): Promise<{ sent: number; failed: number }> {
  const batch = await db.emailOutbox.findMany({
    where: { OR: [{ status: "PENDING" }, { status: "FAILED", attempts: { lt: MAX_EMAIL_ATTEMPTS } }] },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  let sent = 0;
  let failed = 0;
  for (const m of batch) {
    // Claim the message so two overlapping runs never send it twice.
    const claimed = await db.emailOutbox.updateMany({ where: { id: m.id, attempts: m.attempts, status: m.status }, data: { attempts: { increment: 1 } } });
    if (claimed.count !== 1) continue;
    const res = await sendEmail({ to: m.toAddress, subject: m.subject, text: m.textBody, html: m.htmlBody });
    await db.$transaction([
      db.emailOutbox.update({
        where: { id: m.id },
        data: res.ok ? { status: "SENT", sentAt: new Date(), lastError: null } : { status: "FAILED", lastError: res.response.slice(0, 1000) },
      }),
      db.emailLog.create({
        data: { outboxId: m.id, toAddress: m.toAddress, success: res.ok, smtpResponse: res.response.slice(0, 1000), items: m.items as Prisma.InputJsonValue },
      }),
    ]);
    if (res.ok) sent++;
    else failed++;
  }
  return { sent, failed };
}
