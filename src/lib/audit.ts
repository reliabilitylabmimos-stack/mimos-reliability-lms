import type { Prisma } from "@/generated/prisma/client";

export interface FieldChange {
  field: string;
  old: unknown;
  new: unknown;
}

type Tx = Prisma.TransactionClient;

function normalise(v: unknown): unknown {
  if (v instanceof Date) return v.toISOString();
  if (v !== null && typeof v === "object" && "toFixed" in (v as object)) return String(v); // Prisma.Decimal
  return v ?? null;
}

/** Field-by-field diff of the keys present in `next`. */
export function diffFields(prev: Record<string, unknown> | null, next: Record<string, unknown>): FieldChange[] {
  const changes: FieldChange[] = [];
  for (const [field, value] of Object.entries(next)) {
    const o = normalise(prev?.[field]);
    const n = normalise(value);
    if (JSON.stringify(o) !== JSON.stringify(n)) changes.push({ field, old: o, new: n });
  }
  return changes;
}

export async function writeAudit(
  tx: Tx,
  entry: {
    entityType: string;
    entityId: string;
    action: string;
    userId: string | null;
    changes?: FieldChange[];
    reason?: string | null;
  },
) {
  await tx.auditLog.create({
    data: {
      entityType: entry.entityType,
      entityId: entry.entityId,
      action: entry.action,
      userId: entry.userId,
      changes: entry.changes ? (entry.changes as unknown as Prisma.InputJsonValue) : undefined,
      reason: entry.reason ?? null,
    },
  });
}
