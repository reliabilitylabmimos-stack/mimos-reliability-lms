// Who is told about a calibration trigger.
// Default per item: all Lab Managers + the item's owner + all Engineers.
// Admin can add users or any (allowed-domain) e-mail per item, or for all items.
import type { Role } from "@/generated/prisma/enums";

export interface RecipientUser {
  id: string;
  name: string;
  email: string | null;
  role: Role;
  emailNotifications: boolean;
}

export interface ExtraRecipient {
  equipmentId: string | null; // null = all equipment
  userId: string | null;
  email: string | null;
}

export interface Recipient {
  /** In-app notification target (users only). */
  userId: string | null;
  /** E-mail target after applying the personal preference, or null. */
  email: string | null;
}

/**
 * Where the e-mail copies go. With a group address configured, only the group
 * address receives e-mail (one digest, no personal copies); otherwise each
 * recipient's own address.
 */
export function emailTargets(recipients: Recipient[], onlyTo: string[]): { email: string; userId: string | null }[] {
  if (onlyTo.length) return onlyTo.map((email) => ({ email: email.trim().toLowerCase(), userId: null }));
  return recipients.filter((r): r is Recipient & { email: string } => !!r.email).map((r) => ({ email: r.email, userId: r.userId }));
}

/** Admin includes all Lab Manager rights, so Admins are treated as Lab Managers here. */
function isLabManager(u: RecipientUser) {
  return u.role === "LAB_MANAGER" || u.role === "ADMIN";
}

/**
 * Recipients for one item. `overdue` matters because a Lab Manager cannot opt
 * out of Overdue alerts by e-mail.
 */
export function recipientsFor(
  item: { id: string; ownerId: string | null },
  overdue: boolean,
  users: RecipientUser[],
  extras: ExtraRecipient[],
): Recipient[] {
  const byId = new Map(users.map((u) => [u.id, u]));
  const chosen = new Map<string, RecipientUser>();
  for (const u of users) if (isLabManager(u) || u.role === "ENGINEER") chosen.set(u.id, u);
  if (item.ownerId && byId.has(item.ownerId)) chosen.set(item.ownerId, byId.get(item.ownerId)!);
  const extraEmails = new Set<string>();
  for (const x of extras) {
    if (x.equipmentId !== null && x.equipmentId !== item.id) continue;
    if (x.userId && byId.has(x.userId)) chosen.set(x.userId, byId.get(x.userId)!);
    if (x.email) extraEmails.add(x.email.trim().toLowerCase());
  }

  const out: Recipient[] = [];
  const emailed = new Set<string>();
  for (const u of chosen.values()) {
    const wantsEmail = u.emailNotifications || (overdue && isLabManager(u));
    const email = wantsEmail && u.email ? u.email.trim().toLowerCase() : null;
    if (email) emailed.add(email);
    out.push({ userId: u.id, email });
  }
  for (const e of extraEmails) if (!emailed.has(e)) out.push({ userId: null, email: e });
  return out;
}
