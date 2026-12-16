// New calibration records (certificate arrives), equipment status and owner.
// Every change is audited; history rows are never deleted.
import { writeAudit, diffFields } from "@/lib/audit";
import type { AvailabilityMode, EquipmentStatus } from "@/generated/prisma/enums";
import { isoToDbDate, type IsoDate } from "@/lib/dates";
import { db } from "@/lib/db";
import type { CurrentUser } from "@/lib/session";
import { MAX_UPLOAD_BYTES, statFile } from "@/lib/storage";
import { validateCalibrationInput, type CalibrationFields } from "./record-rules";

export class RecordError extends Error {}

export interface NewCalibrationInput extends CalibrationFields {
  equipmentId: string;
  certificatePathname: string;
  certificateFilename: string;
}

export async function addCalibrationRecord(input: NewCalibrationInput, user: CurrentUser, today: IsoDate) {
  const eq = await db.equipment.findFirst({ where: { id: input.equipmentId, deletedAt: null } });
  if (!eq) throw new RecordError("Equipment not found.");
  const { errors, interval, overridden } = validateCalibrationInput(input, today);
  if (Object.keys(errors).length) return { fieldErrors: errors };

  if (!input.certificatePathname.startsWith(`equipment/${eq.id}/calibration_certificate/`)) throw new RecordError("Invalid certificate file.");
  const stat = await statFile(input.certificatePathname);
  if (!stat) return { fieldErrors: { certificate: "Upload the calibration certificate (PDF)." } };
  if (stat.contentType !== "application/pdf" || stat.size > MAX_UPLOAD_BYTES) return { fieldErrors: { certificate: "Certificate must be a PDF up to 10 MB." } };

  await db.$transaction(async (tx) => {
    const att = await tx.attachment.create({
      data: {
        kind: "CALIBRATION_CERTIFICATE",
        blobPathname: input.certificatePathname,
        originalFilename: input.certificateFilename.slice(0, 200) || "certificate.pdf",
        contentType: stat.contentType,
        sizeBytes: stat.size,
        equipmentId: eq.id,
        uploadedById: user.id,
      },
    });
    const rec = await tx.calibrationRecord.create({
      data: {
        equipmentId: eq.id,
        calibrationDate: isoToDbDate(input.calibrationDate),
        dueDate: isoToDbDate(input.dueDate),
        intervalYears: interval,
        dueDateOverrideReason: overridden ? input.overrideReason.trim() : null,
        certificateId: att.id,
        source: "MANUAL",
        createdById: user.id,
      },
    });
    const next = { calibrationDate: isoToDbDate(input.calibrationDate), dueDate: isoToDbDate(input.dueDate), intervalYears: interval };
    const changes = diffFields(
      { calibrationDate: eq.calibrationDate, dueDate: eq.dueDate, intervalYears: eq.intervalYears === null ? null : Number(eq.intervalYears) },
      next,
    );
    await tx.equipment.update({ where: { id: eq.id }, data: next });
    await writeAudit(tx, {
      entityType: "CalibrationRecord",
      entityId: rec.id,
      action: "CREATE",
      userId: user.id,
      changes: [
        { field: "calibrationDate", old: null, new: input.calibrationDate },
        { field: "dueDate", old: null, new: input.dueDate },
        { field: "intervalYears", old: null, new: interval },
        { field: "certificate", old: null, new: att.originalFilename },
      ],
      reason: overridden ? input.overrideReason.trim() : null,
    });
    await writeAudit(tx, { entityType: "Equipment", entityId: eq.id, action: "CALIBRATION", userId: user.id, changes, reason: `Calibration record ${rec.id}` });
  });
  return { fieldErrors: null };
}

export async function changeEquipmentStatus(equipmentId: string, status: EquipmentStatus, reason: string, user: CurrentUser, today: IsoDate) {
  if (reason.trim().length < 5) throw new RecordError("Give a reason (at least 5 characters).");
  const eq = await db.equipment.findFirst({ where: { id: equipmentId, deletedAt: null } });
  if (!eq) throw new RecordError("Equipment not found.");
  if (eq.status === status) return;
  await db.$transaction(async (tx) => {
    await tx.equipment.update({ where: { id: eq.id }, data: { status } });
    await tx.equipmentStatusHistory.updateMany({ where: { equipmentId: eq.id, toDate: null }, data: { toDate: isoToDbDate(today) } });
    await tx.equipmentStatusHistory.create({ data: { equipmentId: eq.id, status, fromDate: isoToDbDate(today)! } });
    await writeAudit(tx, { entityType: "Equipment", entityId: eq.id, action: "STATUS", userId: user.id, changes: [{ field: "status", old: eq.status, new: status }], reason: reason.trim() });
  });
}

/** Available-hours setting for utilisation (mode + optional hours/day override). */
export async function setEquipmentAvailability(equipmentId: string, mode: AvailabilityMode, hoursPerDay: number | null, user: CurrentUser) {
  if (hoursPerDay !== null && !(hoursPerDay > 0 && hoursPerDay <= 24)) throw new RecordError("Hours per day must be between 0 and 24.");
  const eq = await db.equipment.findFirst({ where: { id: equipmentId, deletedAt: null } });
  if (!eq) throw new RecordError("Equipment not found.");
  const next = { availabilityMode: mode, hoursPerDay };
  const changes = diffFields({ availabilityMode: eq.availabilityMode, hoursPerDay: eq.hoursPerDay === null ? null : Number(eq.hoursPerDay) }, next);
  if (!changes.length) return;
  await db.$transaction(async (tx) => {
    await tx.equipment.update({ where: { id: eq.id }, data: next });
    await writeAudit(tx, { entityType: "Equipment", entityId: eq.id, action: "UPDATE", userId: user.id, changes });
  });
}

export async function setEquipmentOwner(equipmentId: string, ownerId: string | null, user: CurrentUser) {
  const eq = await db.equipment.findFirst({ where: { id: equipmentId, deletedAt: null } });
  if (!eq) throw new RecordError("Equipment not found.");
  if (ownerId && !(await db.user.findFirst({ where: { id: ownerId, isActive: true, deletedAt: null } }))) throw new RecordError("Unknown user.");
  if (eq.ownerId === ownerId) return;
  await db.$transaction(async (tx) => {
    await tx.equipment.update({ where: { id: eq.id }, data: { ownerId } });
    await writeAudit(tx, { entityType: "Equipment", entityId: eq.id, action: "UPDATE", userId: user.id, changes: [{ field: "ownerId", old: eq.ownerId, new: ownerId }] });
  });
}
