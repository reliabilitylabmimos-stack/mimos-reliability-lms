// Adding a new equipment item or support tool from the web app (instead of
// re-importing the master list). Calibration is recorded afterwards with the
// normal "Record new calibration" form, which requires the certificate PDF.
import { z } from "zod";
import {
  EquipmentStatus,
  EquipmentType,
  IsoScope,
} from "@/generated/prisma/enums";
import { writeAudit } from "@/lib/audit";
import { isoToDbDate } from "@/lib/dates";
import { db } from "@/lib/db";

const text = (max: number) => z.string().trim().max(max);

export const newEquipmentSchema = z.object({
  type: z.enum(EquipmentType),
  eqtId: text(40),
  parentId: z.string().max(40),
  name: text(200),
  manufacturer: text(200),
  modelNo: text(200),
  description: text(2000),
  specification: text(2000),
  intervalYears: text(10),
  isoScope: z.enum(IsoScope),
  status: z.enum(EquipmentStatus),
  remarks: text(2000),
});
export type NewEquipmentInput = z.input<typeof newEquipmentSchema>;

export type CreateResult =
  { id: string } | { fieldErrors: Record<string, string> };

export async function createEquipment(
  raw: NewEquipmentInput,
  userId: string,
  today: string,
): Promise<CreateResult> {
  const input = newEquipmentSchema.parse(raw);
  const errors: Record<string, string> = {};
  if (!input.eqtId) errors.eqtId = "Enter the Eqt ID.";
  else if (!/^[A-Za-z0-9][A-Za-z0-9 ._/-]*$/.test(input.eqtId))
    errors.eqtId = "Use letters, numbers, space, . _ / - only.";
  if (!input.description && !input.name)
    errors.description = "Enter a description.";
  let interval: number | null = null;
  if (input.intervalYears) {
    interval = Number(input.intervalYears);
    if (
      !Number.isFinite(interval) ||
      interval <= 0 ||
      interval > 99 ||
      Math.round(interval * 10) !== interval * 10
    )
      errors.intervalYears =
        "Interval must be a number of years, e.g. 1 or 0.5.";
  }
  if (input.eqtId) {
    const clash = await db.equipment.findFirst({
      where: { OR: [{ eqtId: input.eqtId }, { importKey: input.eqtId }] },
      select: { deletedAt: true },
    });
    if (clash)
      errors.eqtId = clash.deletedAt
        ? "This Eqt ID belonged to a removed item; use a different ID."
        : "This Eqt ID already exists.";
  }
  let parentId: string | null = null;
  if (input.parentId) {
    const parent = await db.equipment.findFirst({
      where: { id: input.parentId, deletedAt: null, parentId: null },
      select: { id: true },
    });
    if (!parent) errors.parentId = "Choose a valid main item.";
    else parentId = parent.id;
  }
  if (Object.keys(errors).length) return { fieldErrors: errors };

  const data = {
    importKey: input.eqtId,
    eqtId: input.eqtId,
    type: input.type,
    parentId,
    name: input.name || null,
    manufacturer: input.manufacturer || null,
    modelNo: input.modelNo || null,
    description: input.description || null,
    specification: input.specification || null,
    intervalYears: interval,
    isoScope: input.isoScope,
    status: input.status,
    remarks: input.remarks || null,
  };
  const created = await db.$transaction(async (tx) => {
    const eq = await tx.equipment.create({ data });
    await tx.equipmentStatusHistory.create({
      data: {
        equipmentId: eq.id,
        status: eq.status,
        fromDate: isoToDbDate(today)!,
      },
    });
    await writeAudit(tx, {
      entityType: "Equipment",
      entityId: eq.id,
      action: "CREATE",
      userId,
      changes: Object.entries(data)
        .filter(([, v]) => v !== null)
        .map(([field, v]) => ({ field, old: null, new: v })),
    });
    return eq;
  });
  return { id: created.id };
}
