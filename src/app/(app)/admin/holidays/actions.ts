"use server";

import { revalidatePath } from "next/cache";
import { writeAudit } from "@/lib/audit";
import { isIsoDate, isoToDbDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { MAX_HOLIDAY_ROWS, parseHolidayDate } from "@/lib/holidays/parse";
import { requireUser } from "@/lib/session";

export async function addHolidayAction(
  date: string,
  name: string,
): Promise<{ error?: string }> {
  const me = await requireUser("LAB_MANAGER");
  if (!isIsoDate(date)) return { error: "Choose a date." };
  const clean = name.trim().slice(0, 100);
  if (!clean) return { error: "Enter the holiday name." };
  const existing = await db.publicHoliday.findUnique({
    where: { date: isoToDbDate(date)! },
  });
  if (existing && !existing.deletedAt)
    return { error: "That date is already a public holiday." };
  await db.$transaction(async (tx) => {
    const h = existing
      ? await tx.publicHoliday.update({
          where: { id: existing.id },
          data: { name: clean, deletedAt: null },
        })
      : await tx.publicHoliday.create({
          data: { date: isoToDbDate(date)!, name: clean },
        });
    await writeAudit(tx, {
      entityType: "PublicHoliday",
      entityId: h.id,
      action: "CREATE",
      userId: me.id,
      changes: [{ field: date, old: null, new: clean }],
    });
  });
  revalidatePath("/admin/holidays");
  return {};
}

/**
 * Saves a whole list of holidays (from an uploaded file) in one go.
 * Dates already listed are skipped; previously removed dates are restored.
 */
export async function bulkAddHolidaysAction(
  rows: { date: string; name: string }[],
): Promise<{
  error?: string;
  added?: number;
  restored?: number;
  skipped?: number;
}> {
  const me = await requireUser("LAB_MANAGER");
  if (!Array.isArray(rows) || rows.length === 0)
    return { error: "No holidays to save." };
  if (rows.length > MAX_HOLIDAY_ROWS)
    return { error: `Upload at most ${MAX_HOLIDAY_ROWS} holidays at a time.` };
  const clean: { date: string; name: string }[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    const date = parseHolidayDate(r?.date);
    const name = typeof r?.name === "string" ? r.name.trim().slice(0, 100) : "";
    if (!date || !name || date !== r.date)
      return {
        error:
          "The list contains an invalid row. Check the file and try again.",
      };
    if (seen.has(date))
      return { error: "The list contains the same date twice." };
    seen.add(date);
    clean.push({ date, name });
  }
  const existing = await db.publicHoliday.findMany({
    where: { date: { in: clean.map((c) => isoToDbDate(c.date)!) } },
  });
  const byDate = new Map(
    existing.map((e) => [e.date.toISOString().slice(0, 10), e]),
  );
  let added = 0;
  let restored = 0;
  let skipped = 0;
  await db.$transaction(async (tx) => {
    for (const c of clean) {
      const prev = byDate.get(c.date);
      if (prev && !prev.deletedAt) {
        skipped++;
        continue;
      }
      const h = prev
        ? await tx.publicHoliday.update({
            where: { id: prev.id },
            data: { name: c.name, deletedAt: null },
          })
        : await tx.publicHoliday.create({
            data: { date: isoToDbDate(c.date)!, name: c.name },
          });
      if (prev) restored++;
      else added++;
      await writeAudit(tx, {
        entityType: "PublicHoliday",
        entityId: h.id,
        action: "CREATE",
        userId: me.id,
        changes: [{ field: c.date, old: null, new: c.name }],
        reason: "Uploaded from file",
      });
    }
  });
  revalidatePath("/admin/holidays");
  revalidatePath("/dashboard");
  return { added, restored, skipped };
}

export async function removeHolidayAction(
  id: string,
): Promise<{ error?: string }> {
  const me = await requireUser("LAB_MANAGER");
  const h = await db.publicHoliday.findUnique({ where: { id } });
  if (!h || h.deletedAt) return {};
  await db.$transaction(async (tx) => {
    await tx.publicHoliday.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
    await writeAudit(tx, {
      entityType: "PublicHoliday",
      entityId: id,
      action: "SOFT_DELETE",
      userId: me.id,
      changes: [
        { field: h.date.toISOString().slice(0, 10), old: h.name, new: null },
      ],
    });
  });
  revalidatePath("/admin/holidays");
  return {};
}
