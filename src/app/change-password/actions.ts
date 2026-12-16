"use server";

import { redirect } from "next/navigation";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { checkNewPassword, hashPassword, verifyPassword } from "@/lib/password";
import { requireUser } from "@/lib/session";

export interface ChangePasswordState {
  error?: string;
}

export async function changePasswordAction(_prev: ChangePasswordState, formData: FormData): Promise<ChangePasswordState> {
  const me = await requireUser("TECHNICIAN", { allowPasswordChange: true });
  const current = String(formData.get("currentPassword") ?? "");
  const next = String(formData.get("newPassword") ?? "");
  const confirm = String(formData.get("confirmPassword") ?? "");

  const user = await db.user.findUniqueOrThrow({ where: { id: me.id } });
  if (!(await verifyPassword(current, user.passwordHash))) return { error: "Current password is wrong." };
  if (next !== confirm) return { error: "The new passwords do not match." };
  const problem = checkNewPassword(next, { username: user.username, currentPassword: current });
  if (problem) return { error: problem };

  const passwordHash = await hashPassword(next);
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { passwordHash, mustChangePassword: false } });
    await writeAudit(tx, { entityType: "User", entityId: user.id, action: "PASSWORD_CHANGE", userId: user.id });
  });
  redirect("/");
}
