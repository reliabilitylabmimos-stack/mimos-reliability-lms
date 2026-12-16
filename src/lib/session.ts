import { redirect } from "next/navigation";
import type { Role } from "@/generated/prisma/enums";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasRole } from "@/lib/roles";

export interface CurrentUser {
  id: string;
  username: string;
  name: string;
  email: string | null;
  role: Role;
  mustChangePassword: boolean;
}

/** The signed-in user, re-checked against the database (active, not locked). */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const user = await db.user.findUnique({
    where: { id },
    select: { id: true, username: true, name: true, email: true, role: true, mustChangePassword: true, isActive: true, lockedAt: true, deletedAt: true },
  });
  if (!user || !user.isActive || user.lockedAt || user.deletedAt) return null;
  return { id: user.id, username: user.username, name: user.name, email: user.email, role: user.role, mustChangePassword: user.mustChangePassword };
}

/** For pages and server actions. Redirects to login / password change / home as needed. */
export async function requireUser(minimum: Role = "TECHNICIAN", opts: { allowPasswordChange?: boolean } = {}): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/logout");
  if (user.mustChangePassword && !opts.allowPasswordChange) redirect("/change-password");
  if (!hasRole(user.role, minimum)) redirect("/?denied=1");
  return user;
}

/** For API routes: returns the user, or a 401/403 Response. */
export async function requireApiUser(minimum: Role = "TECHNICIAN"): Promise<CurrentUser | Response> {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (user.mustChangePassword) return Response.json({ error: "Password change required" }, { status: 403 });
  if (!hasRole(user.role, minimum)) return Response.json({ error: "Forbidden" }, { status: 403 });
  return user;
}
