"use server";

import { revalidatePath } from "next/cache";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export async function markReadAction(id: string | "all") {
  const me = await requireUser();
  await db.notification.updateMany({ where: { userId: me.id, readAt: null, ...(id === "all" ? {} : { id }) }, data: { readAt: new Date() } });
  revalidatePath("/", "layout");
}

export async function setEmailPreferenceAction(on: boolean) {
  const me = await requireUser();
  const prev = await db.user.findUniqueOrThrow({ where: { id: me.id }, select: { emailNotifications: true } });
  if (prev.emailNotifications === on) return;
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: me.id }, data: { emailNotifications: on } });
    await writeAudit(tx, { entityType: "User", entityId: me.id, action: "UPDATE", userId: me.id, changes: [{ field: "emailNotifications", old: prev.emailNotifications, new: on }] });
  });
  revalidatePath("/notifications");
}
