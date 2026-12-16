"use server";

import { revalidatePath } from "next/cache";
import { writeAudit } from "@/lib/audit";
import { isIsoDate, isoToDbDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export async function addHolidayAction(date: string, name: string): Promise<{ error?: string }> {
  const me = await requireUser("LAB_MANAGER");
  if (!isIsoDate(date)) return { error: "Choose a date." };
  const clean = name.trim().slice(0, 100);
  if (!clean) return { error: "Enter the holiday name." };
  const existing = await db.publicHoliday.findUnique({ where: { date: isoToDbDate(date)! } });
  if (existing && !existing.deletedAt) return { error: "That date is already a public holiday." };
  await db.$transaction(async (tx) => {
    const h = existing
      ? await tx.publicHoliday.update({ where: { id: existing.id }, data: { name: clean, deletedAt: null } })
      : await tx.publicHoliday.create({ data: { date: isoToDbDate(date)!, name: clean } });
    await writeAudit(tx, { entityType: "PublicHoliday", entityId: h.id, action: "CREATE", userId: me.id, changes: [{ field: date, old: null, new: clean }] });
  });
  revalidatePath("/admin/holidays");
  return {};
}

export async function removeHolidayAction(id: string): Promise<{ error?: string }> {
  const me = await requireUser("LAB_MANAGER");
  const h = await db.publicHoliday.findUnique({ where: { id } });
  if (!h || h.deletedAt) return {};
  await db.$transaction(async (tx) => {
    await tx.publicHoliday.update({ where: { id }, data: { deletedAt: new Date() } });
    await writeAudit(tx, { entityType: "PublicHoliday", entityId: id, action: "SOFT_DELETE", userId: me.id, changes: [{ field: h.date.toISOString().slice(0, 10), old: h.name, new: null }] });
  });
  revalidatePath("/admin/holidays");
  return {};
}
