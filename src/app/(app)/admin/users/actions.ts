"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { writeAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { generateTemporaryPassword, hashPassword } from "@/lib/password";
import { hasRole, ROLES } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { emailDomainAllowed, getSettings } from "@/lib/settings";

export interface UserActionState {
  error?: string;
  message?: string;
  /** Shown once to the Admin, never stored in plain text. */
  temporaryPassword?: string;
}

const createSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]{3,32}$/, "Username: 3–32 characters, letters, numbers, dot, dash or underscore."),
  name: z.string().trim().min(1, "Name is required.").max(100),
  email: z.union([z.literal(""), z.string().trim().toLowerCase().email("Invalid e-mail address.")]),
  role: z.enum(ROLES as [string, ...string[]]),
});

export async function createUserAction(_prev: UserActionState, formData: FormData): Promise<UserActionState> {
  const me = await requireUser("ADMIN");
  const parsed = createSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { username, name, email, role } = parsed.data;

  if (email) {
    const { allowedEmailDomains } = await getSettings();
    if (!emailDomainAllowed(email, allowedEmailDomains))
      return { error: `E-mail domain not allowed. Allowed: ${allowedEmailDomains.join(", ")}` };
  }

  const temporaryPassword = generateTemporaryPassword();
  try {
    await db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          username,
          name,
          email: email || null,
          role: role as (typeof ROLES)[number],
          passwordHash: await hashPassword(temporaryPassword),
          mustChangePassword: true,
        },
      });
      await writeAudit(tx, {
        entityType: "User",
        entityId: user.id,
        action: "CREATE",
        userId: me.id,
        changes: [
          { field: "username", old: null, new: username },
          { field: "name", old: null, new: name },
          { field: "email", old: null, new: email || null },
          { field: "role", old: null, new: role },
        ],
      });
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { error: `Username "${username}" already exists.` };
    throw e;
  }
  revalidatePath("/admin/users");
  return { message: `User "${username}" created. Give them this temporary password; they must change it at first sign-in.`, temporaryPassword };
}

async function loadTarget(id: string) {
  return db.user.findUniqueOrThrow({ where: { id } });
}

export async function changeRoleAction(userId: string, role: string): Promise<UserActionState> {
  const me = await requireUser("LAB_MANAGER");
  if (!ROLES.includes(role as (typeof ROLES)[number])) return { error: "Unknown role." };
  const target = await loadTarget(userId);
  // Only an Admin can grant or remove the Admin role.
  if ((role === "ADMIN" || target.role === "ADMIN") && !hasRole(me.role, "ADMIN")) return { error: "Only an Admin can change Admin roles." };
  if (target.id === me.id) return { error: "You cannot change your own role." };
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: target.id }, data: { role: role as (typeof ROLES)[number] } });
    await writeAudit(tx, { entityType: "User", entityId: target.id, action: "ROLE_CHANGE", userId: me.id, changes: [{ field: "role", old: target.role, new: role }] });
  });
  revalidatePath("/admin/users");
  return { message: `Role of ${target.username} changed.` };
}

export async function resetPasswordAction(userId: string): Promise<UserActionState> {
  const me = await requireUser("ADMIN");
  const target = await loadTarget(userId);
  const temporaryPassword = generateTemporaryPassword();
  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: target.id },
      data: { passwordHash: await hashPassword(temporaryPassword), mustChangePassword: true, failedLoginCount: 0, lockedAt: null },
    });
    await writeAudit(tx, { entityType: "User", entityId: target.id, action: "PASSWORD_RESET", userId: me.id });
  });
  revalidatePath("/admin/users");
  return { message: `Temporary password for ${target.username}:`, temporaryPassword };
}

export async function unlockUserAction(userId: string): Promise<UserActionState> {
  const me = await requireUser("ADMIN");
  const target = await loadTarget(userId);
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: target.id }, data: { lockedAt: null, failedLoginCount: 0 } });
    await writeAudit(tx, { entityType: "User", entityId: target.id, action: "UNLOCK", userId: me.id });
  });
  revalidatePath("/admin/users");
  return { message: `${target.username} unlocked.` };
}

export async function setActiveAction(userId: string, active: boolean, reason: string): Promise<UserActionState> {
  const me = await requireUser("ADMIN");
  const target = await loadTarget(userId);
  if (target.id === me.id) return { error: "You cannot deactivate yourself." };
  if (!active && reason.trim().length < 3) return { error: "A reason is required to deactivate a user." };
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: target.id }, data: { isActive: active } });
    await writeAudit(tx, {
      entityType: "User",
      entityId: target.id,
      action: active ? "REACTIVATE" : "DEACTIVATE",
      userId: me.id,
      changes: [{ field: "isActive", old: target.isActive, new: active }],
      reason: reason.trim() || null,
    });
  });
  revalidatePath("/admin/users");
  return { message: `${target.username} ${active ? "reactivated" : "deactivated"}.` };
}
