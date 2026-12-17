"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAudit } from "@/lib/audit";
import { processOutbox, runCalibrationCheck, EMAIL_BATCH_SIZE, type CheckSummary } from "@/lib/calibration/check";
import { isIsoDate, todayMyt } from "@/lib/dates";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { requireUser } from "@/lib/session";
import { emailDomainAllowed, getSettings, setSetting } from "@/lib/settings";

const emailSchema = z.string().trim().toLowerCase().email();

export async function sendTestEmailAction(address: string): Promise<{ ok: boolean; message: string }> {
  const me = await requireUser("ADMIN");
  const parsed = emailSchema.safeParse(address);
  if (!parsed.success) return { ok: false, message: "Enter a valid e-mail address." };
  const to = parsed.data;
  const subject = "[MIMOS Reliability Lab] Test e-mail from the LMS";
  const text = `This is a test e-mail from the MIMOS Reliability Lab LMS, sent by ${me.name}.\nIf you received it, calibration reminders can be delivered to this address.`;
  const html = `<p>This is a test e-mail from the MIMOS Reliability Lab LMS, sent by ${me.name.replace(/</g, "&lt;")}.</p><p>If you received it, calibration reminders can be delivered to this address.</p>`;
  // Every e-mail goes through the Outbox first.
  const row = await db.emailOutbox.create({
    data: { digestKey: `test:${randomUUID()}`, toAddress: to, recipientUserId: null, subject, textBody: text, htmlBody: html, items: [], attempts: 1 },
  });
  const res = await sendEmail({ to, subject, text, html });
  await db.$transaction([
    db.emailOutbox.update({
      where: { id: row.id },
      data: res.ok ? { status: "SENT", sentAt: new Date() } : { status: "FAILED", lastError: res.response.slice(0, 1000) },
    }),
    db.emailLog.create({ data: { outboxId: row.id, toAddress: to, success: res.ok, smtpResponse: res.response.slice(0, 1000), items: [] } }),
  ]);
  revalidatePath("/admin/outbox");
  return { ok: res.ok, message: res.ok ? `Sent to ${to}. Server response: ${res.response}` : `Failed: ${res.response}` };
}

export async function runCheckNowAction(asOf: string): Promise<{ ok: boolean; message?: string; summary?: CheckSummary }> {
  const me = await requireUser("ADMIN");
  const today = asOf ? asOf : todayMyt();
  if (!isIsoDate(today)) return { ok: false, message: "Invalid date." };
  const summary = await runCalibrationCheck({ today, source: "manual", userId: me.id });
  revalidatePath("/admin/notifications");
  revalidatePath("/admin/outbox");
  return { ok: true, summary };
}

export async function sendPendingNowAction(): Promise<{ sent: number; failed: number }> {
  await requireUser("ADMIN");
  const r = await processOutbox(EMAIL_BATCH_SIZE);
  revalidatePath("/admin/outbox");
  return r;
}

/** Group mailbox(es) that receive ALL calibration e-mails instead of personal copies. Empty = personal e-mails. */
export async function setCalibrationEmailToAction(raw: string): Promise<{ error?: string }> {
  const me = await requireUser("ADMIN");
  const parts = raw
    .split(/[\s,;]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (parts.length > 5) return { error: "Enter at most 5 addresses." };
  for (const p of parts) if (!emailSchema.safeParse(p).success) return { error: `"${p}" is not a valid e-mail address.` };
  const next = [...new Set(parts)];
  const { calibrationEmailTo: prev } = await getSettings();
  await db.$transaction(async (tx) => {
    await setSetting(tx, "calibrationEmailTo", next);
    await writeAudit(tx, { entityType: "Setting", entityId: "calibrationEmailTo", action: "UPDATE", userId: me.id, changes: [{ field: "calibrationEmailTo", old: prev, new: next }] });
  });
  revalidatePath("/admin/notifications");
  return {};
}

export async function addRecipientAction(equipmentId: string | null, userId: string | null, email: string): Promise<{ error?: string }> {
  const me = await requireUser("ADMIN");
  let cleanEmail: string | null = null;
  if (email.trim()) {
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) return { error: "Enter a valid e-mail address." };
    const { allowedEmailDomains } = await getSettings();
    if (!emailDomainAllowed(parsed.data, allowedEmailDomains)) return { error: `E-mail domain not allowed. Allowed: ${allowedEmailDomains.join(", ")}` };
    cleanEmail = parsed.data;
  }
  if (!cleanEmail && !userId) return { error: "Choose a user or enter an e-mail address." };
  if (userId && !(await db.user.findFirst({ where: { id: userId, isActive: true } }))) return { error: "Unknown user." };
  await db.$transaction(async (tx) => {
    const r = await tx.equipmentRecipient.create({ data: { equipmentId, userId: cleanEmail ? null : userId, email: cleanEmail } });
    await writeAudit(tx, {
      entityType: equipmentId ? "Equipment" : "NotificationSettings",
      entityId: equipmentId ?? "all-equipment",
      action: "RECIPIENT_ADD",
      userId: me.id,
      changes: [{ field: "recipient", old: null, new: cleanEmail ?? userId }],
      reason: r.id,
    });
  });
  revalidatePath(equipmentId ? `/equipment/${equipmentId}` : "/admin/notifications");
  return {};
}

export async function removeRecipientAction(id: string): Promise<{ error?: string }> {
  const me = await requireUser("ADMIN");
  const r = await db.equipmentRecipient.findUnique({ where: { id } });
  if (!r || r.deletedAt) return {};
  await db.$transaction(async (tx) => {
    await tx.equipmentRecipient.update({ where: { id }, data: { deletedAt: new Date() } });
    await writeAudit(tx, {
      entityType: r.equipmentId ? "Equipment" : "NotificationSettings",
      entityId: r.equipmentId ?? "all-equipment",
      action: "RECIPIENT_REMOVE",
      userId: me.id,
      changes: [{ field: "recipient", old: r.email ?? r.userId, new: null }],
    });
  });
  revalidatePath(r.equipmentId ? `/equipment/${r.equipmentId}` : "/admin/notifications");
  return {};
}
