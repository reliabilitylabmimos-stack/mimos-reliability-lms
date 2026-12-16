"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AvailabilityMode, EquipmentStatus } from "@/generated/prisma/enums";
import { addCalibrationRecord, changeEquipmentStatus, RecordError, setEquipmentAvailability, setEquipmentOwner } from "@/lib/calibration/records";
import { todayMyt } from "@/lib/dates";
import { requireUser } from "@/lib/session";

const calSchema = z.object({
  equipmentId: z.string().regex(/^[A-Za-z0-9_-]{8,40}$/),
  calibrationDate: z.string().max(10),
  intervalYears: z.string().max(10),
  dueDate: z.string().max(10),
  overrideReason: z.string().max(500),
  certificatePathname: z.string().max(300),
  certificateFilename: z.string().max(300),
});

export async function addCalibrationAction(raw: z.input<typeof calSchema>): Promise<{ error?: string; fieldErrors?: Record<string, string> }> {
  const me = await requireUser("LAB_MANAGER");
  const parsed = calSchema.safeParse(raw);
  if (!parsed.success) return { error: "Invalid input." };
  try {
    const res = await addCalibrationRecord(parsed.data, me, todayMyt());
    if (res.fieldErrors) return { fieldErrors: res.fieldErrors };
  } catch (e) {
    if (e instanceof RecordError) return { error: e.message };
    throw e;
  }
  revalidatePath(`/equipment/${parsed.data.equipmentId}`);
  revalidatePath("/equipment");
  return {};
}

export async function changeStatusAction(equipmentId: string, status: string, reason: string): Promise<{ error?: string }> {
  const me = await requireUser("LAB_MANAGER");
  const s = z.enum(EquipmentStatus).safeParse(status);
  if (!s.success) return { error: "Invalid status." };
  try {
    await changeEquipmentStatus(equipmentId, s.data, reason, me, todayMyt());
  } catch (e) {
    if (e instanceof RecordError) return { error: e.message };
    throw e;
  }
  revalidatePath(`/equipment/${equipmentId}`);
  revalidatePath("/equipment");
  return {};
}

export async function setAvailabilityAction(equipmentId: string, mode: string, hoursPerDay: string): Promise<{ error?: string }> {
  const me = await requireUser("LAB_MANAGER");
  const m = z.enum(AvailabilityMode).safeParse(mode);
  if (!m.success) return { error: "Invalid availability." };
  const hours = hoursPerDay.trim() ? Number(hoursPerDay) : null;
  if (hours !== null && !Number.isFinite(hours)) return { error: "Hours per day must be a number." };
  try {
    await setEquipmentAvailability(equipmentId, m.data, hours, me);
  } catch (e) {
    if (e instanceof RecordError) return { error: e.message };
    throw e;
  }
  revalidatePath(`/equipment/${equipmentId}`);
  return {};
}

export async function setOwnerAction(equipmentId: string, ownerId: string): Promise<{ error?: string }> {
  const me = await requireUser("LAB_MANAGER");
  try {
    await setEquipmentOwner(equipmentId, ownerId || null, me);
  } catch (e) {
    if (e instanceof RecordError) return { error: e.message };
    throw e;
  }
  revalidatePath(`/equipment/${equipmentId}`);
  return {};
}
