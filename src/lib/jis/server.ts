// Server-side JIS operations: load into the form shape, save (with full audit
// trail and optimistic concurrency), workflow transitions, unlock.
import type { Prisma } from "@/generated/prisma/client";
import type { CriteriaClass, JobStatus } from "@/generated/prisma/enums";
import { diffFields, writeAudit, type FieldChange } from "@/lib/audit";
import { dbDateToIso, isoToDbDate, mytLocalToUtc, todayMyt, toMytIsoDate, utcToMytLocal } from "@/lib/dates";
import { db } from "@/lib/db";
import type { CurrentUser } from "@/lib/session";
import { hasRole } from "@/lib/roles";
import { checkEquipmentSelection } from "./equipment-rules";
import { ALL_CHECKLIST_ITEMS, CRITERIA_CLASSES, ESD_DEFAULT_IMPEDANCE, ESD_DEFAULT_TEST_METHOD } from "./form-text";
import { emptyCriteria, toInt, toNumber, type JobForm } from "./payload";
import { isBlankRow } from "./sample-rows";
import { allowedTransitions, canEditJob, canRemoveJob, LOCKED_STATUSES, transitionErrors, type JobForChecks } from "./workflow";

export class JobError extends Error {}
export class JobConflictError extends JobError {}

export const jobInclude = {
  testInfo: true,
  inspectionRows: { where: { deletedAt: null }, orderBy: { sortOrder: "asc" } },
  checklistItems: true,
  equipment: { where: { deletedAt: null }, include: { equipment: true }, orderBy: { createdAt: "asc" } },
  esdPlan: { include: { criteria: true } },
  attachments: { where: { deletedAt: null }, orderBy: { createdAt: "asc" }, include: { testPoints: { where: { deletedAt: null }, orderBy: { number: "asc" } } } },
  createdBy: { select: { id: true, name: true } },
  verifiedBy: { select: { id: true, name: true } },
} satisfies Prisma.JobInclude;

export type LoadedJob = Prisma.JobGetPayload<{ include: typeof jobInclude }>;

export async function loadJob(jobId: string): Promise<LoadedJob | null> {
  return db.job.findFirst({ where: { id: jobId, deletedAt: null }, include: jobInclude });
}

const s = (v: string | null | undefined) => v ?? "";
const n = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export function toForm(job: LoadedJob): JobForm {
  const t = job.testInfo;
  const e = job.esdPlan;
  const criteria = Object.fromEntries(
    CRITERIA_CLASSES.map((c) => {
      const r = e?.criteria.find((x) => x.class === c);
      return [c, r ? { requirement: r.requirement, cdResult: s(r.cdResult), adResult: s(r.adResult) } : emptyCriteria()];
    }),
  ) as JobForm["esd"]["criteria"];
  return {
    header: {
      jobNo: s(job.jobNo),
      poNo: s(job.poNo),
      clientId: s(job.clientId),
      submissionDate: dbDateToIso(job.submissionDate),
      productDescription: s(job.productDescription),
      quantity: n(job.quantity),
      dimensionMm: s(job.dimensionMm),
      dimensionUnit: job.dimensionUnit === "m" ? "m" : "mm",
      weightKg: n(job.weightKg),
      weightUnit: job.weightUnit === "g" ? "g" : "kg",
    },
    labCondition: { tempC: n(job.labTempC), humidityRh: n(job.labHumidityRh), atmPressKpa: n(job.labAtmPressKpa) },
    inspectionRows: job.inspectionRows.map((r) => ({
      id: r.id,
      testHour: s(r.testHour),
      date: dbDateToIso(r.date),
      no: s(r.no),
      clientUnitId: s(r.clientUnitId),
      testUnitId: s(r.testUnitId),
      labTempC: n(r.labTempC),
      labHumidityRh: n(r.labHumidityRh),
      labAtmPressKpa: n(r.labAtmPressKpa),
      pictureTaken: r.pictureTaken,
      inspectionVisual: s(r.inspectionVisual),
      inspectionFunctional: s(r.inspectionFunctional),
      performedById: r.performedById,
    })),
    monitoringObservation: s(job.monitoringObservation),
    monitoringPerformedById: job.monitoringPerformedById,
    inspectionVerifiedById: job.inspectionVerifiedById,
    inspectionVerifiedDate: dbDateToIso(job.inspectionVerifiedDate),
    testInfo: {
      testName: s(t?.testName),
      testMethod: s(t?.testMethod),
      testParameter: s(t?.testParameter),
      specialInstruction: s(t?.specialInstruction),
      testStart: utcToMytLocal(t?.testStart),
      testEnd: utcToMytLocal(t?.testEnd),
      plannedStart: utcToMytLocal(t?.plannedStart),
      plannedEnd: utcToMytLocal(t?.plannedEnd),
      assignedTechnicianId: t?.assignedTechnicianId ?? null,
      testCategory: t?.testCategory ?? null,
    },
    setup: {
      programFileName: s(t?.programFileName),
      setupPerformedById: t?.setupPerformedById ?? null,
      setupVerifiedById: t?.setupVerifiedById ?? null,
      setupDate: dbDateToIso(t?.setupDate),
    },
    equipment: job.equipment.map((je) => ({ equipmentId: je.equipmentId, dueBeforePlannedEndReason: s(je.dueBeforePlannedEndReason) })),
    checklist: Object.fromEntries(job.checklistItems.map((c) => [c.itemKey, c.value])),
    esd: {
      testMethod: e ? s(e.testMethod) : ESD_DEFAULT_TEST_METHOD,
      impedanceModule: e ? s(e.impedanceModule) : ESD_DEFAULT_IMPEDANCE,
      operationMode: e?.operationMode ?? null,
      testSetup: e?.testSetup ?? null,
      testSetupGrounding: e?.testSetupGrounding ?? null,
      cdLevel: (e?.cdLevel as JobForm["esd"]["cdLevel"]) ?? null,
      cdSpecialKv: n(e?.cdSpecialKv),
      adLevel: (e?.adLevel as JobForm["esd"]["adLevel"]) ?? null,
      adSpecialKv: n(e?.adSpecialKv),
      cdTestPointCount: n(e?.cdTestPointCount),
      adTestPointCount: n(e?.adTestPointCount),
      cdDischargeCount: n(e?.cdDischargeCount),
      adDischargeCount: n(e?.adDischargeCount),
      observation: s(e?.observation),
      criteria,
    },
    testPoints: job.attachments.flatMap((a) =>
      a.testPoints.map((p) => ({
        id: p.id,
        attachmentId: a.id,
        type: p.type,
        number: p.number,
        x: p.x,
        y: p.y,
        location: s(p.location),
        voltageKv: n(p.voltageKv),
        polarity: p.polarity,
        resultClass: p.resultClass,
        remarks: s(p.remarks),
      })),
    ),
  };
}

const nul = (v: string) => (v.trim() === "" ? null : v.trim());

function assertEditable(job: LoadedJob, user: CurrentUser) {
  if (!canEditJob({ ...job, assignedTechnicianId: job.testInfo?.assignedTechnicianId ?? null }, user))
    throw new JobError(job.lockedAt || LOCKED_STATUSES.includes(job.status) ? "This JIS is verified and locked." : "You cannot edit this JIS.");
}

async function validUserIds(ids: (string | null)[]): Promise<Set<string>> {
  const wanted = [...new Set(ids.filter((x): x is string => !!x))];
  if (!wanted.length) return new Set();
  const users = await db.user.findMany({ where: { id: { in: wanted }, deletedAt: null }, select: { id: true } });
  return new Set(users.map((u) => u.id));
}

export interface SaveResult {
  version: number;
  fieldErrors: Record<string, string>;
}

/** Saves the whole form. Rows/pins not in the payload are left alone except pins (see below). */
export async function saveJob(jobId: string, baseVersion: number, form: JobForm, user: CurrentUser): Promise<SaveResult> {
  const job = await loadJob(jobId);
  if (!job) throw new JobError("JIS not found.");
  assertEditable(job, user);
  if (job.version !== baseVersion) throw new JobConflictError("Someone else saved this JIS in the meantime. Reload the page to continue.");

  const fieldErrors: Record<string, string> = {};
  const today = todayMyt();

  // Job No.: unique when present
  let jobNo = nul(form.header.jobNo);
  if (jobNo && jobNo !== job.jobNo) {
    const clash = await db.job.findFirst({ where: { jobNo, id: { not: job.id } }, select: { id: true } });
    if (clash) {
      fieldErrors["header.jobNo"] = `Job No. ${jobNo} is already used.`;
      jobNo = job.jobNo;
    }
  }

  // Form type follows Test Category: an ESD form stays ESD, a General form never becomes ESD.
  const wasEsd = job.testInfo?.testCategory === "ESD";
  if ((form.testInfo.testCategory === "ESD") !== wasEsd) {
    fieldErrors["testInfo.testCategory"] = wasEsd ? "This is an ESD form; Test Category stays ESD." : "ESD tests use the ESD form – create a new JIS with “ESD form”.";
    form = { ...form, testInfo: { ...form.testInfo, testCategory: job.testInfo?.testCategory ?? null } };
  }

  // User references must exist
  const users = await validUserIds([
    form.inspectionVerifiedById,
    form.monitoringPerformedById,
    form.testInfo.assignedTechnicianId,
    form.setup.setupPerformedById,
    form.setup.setupVerifiedById,
    ...form.inspectionRows.map((r) => r.performedById),
  ]);
  const uid = (v: string | null) => (v && users.has(v) ? v : null);

  // Equipment: new selections must pass the BLOCK rule
  const plannedEnd = mytLocalToUtc(form.testInfo.plannedEnd);
  const existingEq = new Map(job.equipment.map((je) => [je.equipmentId, je]));
  const wantedIds = [...new Set(form.equipment.map((e) => e.equipmentId))];
  const eqRecords = await db.equipment.findMany({ where: { id: { in: wantedIds }, deletedAt: null } });
  const eqById = new Map(eqRecords.map((e) => [e.id, e]));
  const acceptedEquipment = form.equipment.filter((sel) => {
    const eq = eqById.get(sel.equipmentId);
    if (!eq) return false;
    if (existingEq.has(sel.equipmentId)) return true; // already selected earlier
    const check = checkEquipmentSelection({ eqtId: eq.eqtId, status: eq.status, dueDate: dbDateToIso(eq.dueDate) }, today, plannedEnd ? toMytIsoDate(plannedEnd) : null);
    if (check.kind === "BLOCK") {
      fieldErrors[`equipment.${sel.equipmentId}`] = `${eq.eqtId ?? eq.modelNo}: ${check.reason}`;
      return false;
    }
    return true;
  });

  // Test points must belong to drawings of this job, of the matching kind
  const drawingKind = new Map(job.attachments.filter((a) => a.kind === "ESD_CD_DRAWING" || a.kind === "ESD_AD_DRAWING").map((a) => [a.id, a.kind]));
  const pins = form.testPoints.filter((p) => drawingKind.get(p.attachmentId) === (p.type === "CD" ? "ESD_CD_DRAWING" : "ESD_AD_DRAWING"));

  const changes: FieldChange[] = [];
  const prefix = (p: string, list: FieldChange[]) => list.map((c) => ({ ...c, field: `${p}.${c.field}` }));

  const newVersion = await db.$transaction(
    async (tx) => {
      // Optimistic lock: only one save per version
      const bumped = await tx.job.updateMany({ where: { id: job.id, version: baseVersion }, data: { version: { increment: 1 } } });
      if (bumped.count !== 1) throw new JobConflictError("Someone else saved this JIS in the meantime. Reload the page to continue.");

      // Header + Appendix A footer
      const header = {
        jobNo,
        poNo: nul(form.header.poNo),
        clientId: nul(form.header.clientId),
        submissionDate: isoToDbDate(form.header.submissionDate),
        productDescription: nul(form.header.productDescription),
        quantity: toInt(form.header.quantity),
        dimensionMm: nul(form.header.dimensionMm),
        dimensionUnit: form.header.dimensionUnit,
        weightKg: toNumber(form.header.weightKg),
        weightUnit: form.header.weightUnit,
        labTempC: toNumber(form.labCondition.tempC),
        labHumidityRh: toNumber(form.labCondition.humidityRh),
        labAtmPressKpa: toNumber(form.labCondition.atmPressKpa),
        monitoringObservation: nul(form.monitoringObservation),
        monitoringPerformedById: uid(form.monitoringPerformedById),
        inspectionVerifiedById: uid(form.inspectionVerifiedById),
        inspectionVerifiedDate: isoToDbDate(form.inspectionVerifiedDate),
      };
      const num = (d: { toString(): string } | null) => (d === null ? null : Number(d));
      const headerChanges = diffFields(
        { ...job, weightKg: num(job.weightKg), labTempC: num(job.labTempC), labHumidityRh: num(job.labHumidityRh), labAtmPressKpa: num(job.labAtmPressKpa) },
        header,
      );
      if (headerChanges.length) {
        await tx.job.update({ where: { id: job.id }, data: header });
        changes.push(...headerChanges);
      }

      // Test information + setup
      const ti = {
        testName: nul(form.testInfo.testName),
        testMethod: nul(form.testInfo.testMethod),
        testParameter: nul(form.testInfo.testParameter),
        specialInstruction: nul(form.testInfo.specialInstruction),
        testStart: mytLocalToUtc(form.testInfo.testStart),
        testEnd: mytLocalToUtc(form.testInfo.testEnd),
        plannedStart: mytLocalToUtc(form.testInfo.plannedStart),
        plannedEnd,
        assignedTechnicianId: uid(form.testInfo.assignedTechnicianId),
        testCategory: form.testInfo.testCategory,
        programFileName: nul(form.setup.programFileName),
        setupPerformedById: uid(form.setup.setupPerformedById),
        setupVerifiedById: uid(form.setup.setupVerifiedById),
        setupDate: isoToDbDate(form.setup.setupDate),
      };
      const tiChanges = diffFields(job.testInfo, ti);
      if (tiChanges.length) {
        await tx.testInfo.upsert({ where: { jobId: job.id }, create: { jobId: job.id, ...ti }, update: ti });
        changes.push(...prefix("testInfo", tiChanges));
      }

      // Inspection rows (removal is a separate action with a reason)
      const rowsById = new Map(job.inspectionRows.map((r) => [r.id, r]));
      for (const [i, r] of form.inspectionRows.entries()) {
        const data = {
          sortOrder: i,
          testHour: nul(r.testHour),
          date: isoToDbDate(r.date),
          no: nul(r.no),
          clientUnitId: nul(r.clientUnitId),
          testUnitId: nul(r.testUnitId),
          labTempC: toNumber(r.labTempC),
          labHumidityRh: toNumber(r.labHumidityRh),
          labAtmPressKpa: toNumber(r.labAtmPressKpa),
          pictureTaken: r.pictureTaken,
          inspectionVisual: nul(r.inspectionVisual),
          inspectionFunctional: nul(r.inspectionFunctional),
          performedById: uid(r.performedById),
        };
        const prev = rowsById.get(r.id);
        if (!prev) {
          const other = await tx.inspectionRow.findUnique({ where: { id: r.id }, select: { jobId: true } });
          if (other) continue; // id belongs to another job or a removed row: ignore
          await tx.inspectionRow.create({ data: { id: r.id, jobId: job.id, ...data } });
          changes.push(...prefix(`inspectionRows[${r.id}]`, diffFields(null, data)));
        } else {
          const c = diffFields(
            { ...prev, labTempC: prev.labTempC === null ? null : Number(prev.labTempC), labHumidityRh: prev.labHumidityRh === null ? null : Number(prev.labHumidityRh), labAtmPressKpa: prev.labAtmPressKpa === null ? null : Number(prev.labAtmPressKpa) },
            data,
          );
          if (c.length) {
            await tx.inspectionRow.update({ where: { id: r.id }, data });
            changes.push(...prefix(`inspectionRows[${r.id}]`, c));
          }
        }
      }
      // Blank rows the editor dropped because Quantity went down (it never drops a filled-in row).
      const sentIds = new Set(form.inspectionRows.map((r) => r.id));
      for (const prev of job.inspectionRows) {
        if (sentIds.has(prev.id)) continue;
        const asForm = {
          id: prev.id,
          testHour: s(prev.testHour),
          clientUnitId: s(prev.clientUnitId),
          testUnitId: s(prev.testUnitId),
          labTempC: n(prev.labTempC),
          labHumidityRh: n(prev.labHumidityRh),
          labAtmPressKpa: n(prev.labAtmPressKpa),
          pictureTaken: prev.pictureTaken,
          inspectionVisual: s(prev.inspectionVisual),
          inspectionFunctional: s(prev.inspectionFunctional),
        };
        if (!isBlankRow(asForm, job.attachments.some((a) => a.inspectionRowId === prev.id))) continue;
        const reason = `Blank row not needed: Quantity is ${form.header.quantity || "empty"}`;
        await tx.inspectionRow.update({ where: { id: prev.id }, data: { deletedAt: new Date(), deleteReason: reason } });
        changes.push({ field: `inspectionRows[${prev.id}]`, old: { no: prev.no }, new: "removed (blank)" });
      }

      // Equipment selection (snapshot of calibration dates at selection)
      const allSelections = await tx.jobEquipment.findMany({ where: { jobId: job.id } });
      const selById = new Map(allSelections.map((x) => [x.equipmentId, x]));
      const keep = new Set(acceptedEquipment.map((e) => e.equipmentId));
      for (const sel of acceptedEquipment) {
        const eq = eqById.get(sel.equipmentId)!;
        const prev = selById.get(sel.equipmentId);
        const reason = nul(sel.dueBeforePlannedEndReason);
        if (!prev) {
          await tx.jobEquipment.create({
            data: {
              jobId: job.id,
              equipmentId: eq.id,
              calibrationDateAtUse: eq.calibrationDate,
              dueDateAtUse: eq.dueDate,
              dueBeforePlannedEndReason: reason,
              notForAccredited: eq.status === "ENGINEERING_USE_ONLY",
            },
          });
          changes.push({ field: `equipment[${eq.eqtId ?? eq.importKey}]`, old: null, new: "selected" });
        } else if (prev.deletedAt) {
          await tx.jobEquipment.update({
            where: { id: prev.id },
            data: { deletedAt: null, deleteReason: null, calibrationDateAtUse: eq.calibrationDate, dueDateAtUse: eq.dueDate, dueBeforePlannedEndReason: reason, notForAccredited: eq.status === "ENGINEERING_USE_ONLY" },
          });
          changes.push({ field: `equipment[${eq.eqtId ?? eq.importKey}]`, old: "removed", new: "selected" });
        } else if (prev.dueBeforePlannedEndReason !== reason) {
          await tx.jobEquipment.update({ where: { id: prev.id }, data: { dueBeforePlannedEndReason: reason } });
          changes.push({ field: `equipment[${eq.eqtId ?? eq.importKey}].dueBeforePlannedEndReason`, old: prev.dueBeforePlannedEndReason, new: reason });
        }
      }
      for (const prev of allSelections)
        if (!prev.deletedAt && !keep.has(prev.equipmentId) && !fieldErrors[`equipment.${prev.equipmentId}`]) {
          await tx.jobEquipment.update({ where: { id: prev.id }, data: { deletedAt: new Date(), deleteReason: "Deselected on the JIS" } });
          const eq = job.equipment.find((je) => je.equipmentId === prev.equipmentId)?.equipment;
          changes.push({ field: `equipment[${eq?.eqtId ?? prev.equipmentId}]`, old: "selected", new: "removed" });
        }

      // Checklist (Y/N)
      const prevChecklist = new Map(job.checklistItems.map((c) => [c.itemKey, c]));
      for (const item of ALL_CHECKLIST_ITEMS) {
        if (!(item.key in form.checklist)) continue;
        const value = form.checklist[item.key];
        const prev = prevChecklist.get(item.key);
        if (prev ? prev.value === value : value === null) continue;
        await tx.checklistItem.upsert({
          where: { jobId_itemKey: { jobId: job.id, itemKey: item.key } },
          create: { jobId: job.id, category: item.category, itemKey: item.key, label: item.label, value },
          update: { value },
        });
        changes.push({ field: `checklist.${item.key}`, old: prev?.value ?? null, new: value });
      }

      // Appendix B (only stored once the category is ESD or a plan already exists)
      if (form.testInfo.testCategory === "ESD" || job.esdPlan) {
        const e = form.esd;
        const plan = {
          testMethod: nul(e.testMethod),
          impedanceModule: nul(e.impedanceModule),
          operationMode: e.operationMode,
          testSetup: e.testSetup,
          testSetupGrounding: e.testSetupGrounding,
          cdLevel: e.cdLevel,
          cdSpecialKv: e.cdLevel === "X" ? toNumber(e.cdSpecialKv) : null,
          adLevel: e.adLevel,
          adSpecialKv: e.adLevel === "X" ? toNumber(e.adSpecialKv) : null,
          cdTestPointCount: toInt(e.cdTestPointCount),
          adTestPointCount: toInt(e.adTestPointCount),
          cdDischargeCount: toInt(e.cdDischargeCount),
          adDischargeCount: toInt(e.adDischargeCount),
          observation: nul(e.observation),
        };
        const prevPlan = job.esdPlan
          ? { ...job.esdPlan, cdSpecialKv: job.esdPlan.cdSpecialKv === null ? null : Number(job.esdPlan.cdSpecialKv), adSpecialKv: job.esdPlan.adSpecialKv === null ? null : Number(job.esdPlan.adSpecialKv) }
          : null;
        const planChanges = diffFields(prevPlan, plan);
        const saved = await tx.esdPlan.upsert({ where: { jobId: job.id }, create: { jobId: job.id, ...plan }, update: plan });
        if (planChanges.length) changes.push(...prefix("esdPlan", planChanges));
        for (const cls of CRITERIA_CLASSES) {
          const c = e.criteria[cls];
          const data = { requirement: c.requirement, cdResult: nul(c.cdResult), adResult: nul(c.adResult) };
          const prev = job.esdPlan?.criteria.find((x) => x.class === cls) ?? null;
          const cc = diffFields(prev, data);
          if (!cc.length && prev) continue;
          if (!prev && data.requirement === null && !data.cdResult && !data.adResult) continue;
          await tx.esdCriteriaResult.upsert({
            where: { esdPlanId_class: { esdPlanId: saved.id, class: cls as CriteriaClass } },
            create: { esdPlanId: saved.id, class: cls as CriteriaClass, ...data },
            update: data,
          });
          changes.push(...prefix(`esdPlan.criteria.${cls}`, cc));
        }
      }

      // Test points: the payload is the full set for this job's drawings
      const prevPins = new Map(job.attachments.flatMap((a) => a.testPoints).map((p) => [p.id, p]));
      const keepPins = new Set<string>();
      for (const p of pins) {
        const data = {
          attachmentId: p.attachmentId,
          type: p.type,
          number: p.number,
          x: p.x,
          y: p.y,
          location: nul(p.location),
          voltageKv: toNumber(p.voltageKv),
          polarity: p.polarity,
          resultClass: p.resultClass,
          remarks: nul(p.remarks),
        };
        const prev = prevPins.get(p.id);
        const label = `testPoints[${p.type}${p.number}]`;
        if (!prev) {
          const other = await tx.testPoint.findUnique({ where: { id: p.id }, select: { id: true } });
          if (other) continue;
          await tx.testPoint.create({ data: { id: p.id, ...data } });
          changes.push(...prefix(label, diffFields(null, data)));
        } else {
          const c = diffFields({ ...prev, voltageKv: prev.voltageKv === null ? null : Number(prev.voltageKv) }, data);
          if (c.length) {
            await tx.testPoint.update({ where: { id: p.id }, data });
            changes.push(...prefix(label, c));
          }
        }
        keepPins.add(p.id);
      }
      for (const prev of prevPins.values())
        if (!keepPins.has(prev.id)) {
          await tx.testPoint.update({ where: { id: prev.id }, data: { deletedAt: new Date(), deleteReason: "Pin removed from drawing" } });
          changes.push({ field: `testPoints[${prev.type}${prev.number}]`, old: "placed", new: "removed" });
        }

      if (changes.length) await writeAudit(tx, { entityType: "Job", entityId: job.id, action: "UPDATE", userId: user.id, changes });
      return baseVersion + 1;
    },
    { timeout: 30_000 },
  );

  return { version: newVersion, fieldErrors };
}

/** Facts the workflow rules need, computed from the saved record. */
export async function jobChecks(job: LoadedJob): Promise<JobForChecks> {
  const today = todayMyt();
  const plannedEnd = job.testInfo?.plannedEnd ? toMytIsoDate(job.testInfo.plannedEnd) : null;
  const pinsOf = (kind: string) => job.attachments.filter((a) => a.kind === kind).reduce((acc, a) => acc + a.testPoints.length, 0);
  return {
    jobNo: job.jobNo,
    testCategory: job.testInfo?.testCategory ?? null,
    testStart: job.testInfo?.testStart ?? null,
    testEnd: job.testInfo?.testEnd ?? null,
    equipment: job.equipment.map((je) => {
      const check = checkEquipmentSelection(
        { eqtId: je.equipment.eqtId, status: je.equipment.status, dueDate: dbDateToIso(je.equipment.dueDate) },
        today,
        plannedEnd,
      );
      return {
        label: je.equipment.eqtId ?? je.equipment.modelNo ?? "Equipment",
        blockReason: check.kind === "BLOCK" ? check.reason : null,
        warnReason: check.kind === "WARN" ? check.reason : null,
        reasonGiven: je.dueBeforePlannedEndReason,
      };
    }),
    esd: job.esdPlan ? { cdTestPointCount: job.esdPlan.cdTestPointCount, adTestPointCount: job.esdPlan.adTestPointCount } : null,
    cdPins: pinsOf("ESD_CD_DRAWING"),
    adPins: pinsOf("ESD_AD_DRAWING"),
  };
}

export async function changeStatus(jobId: string, to: JobStatus, reason: string, user: CurrentUser): Promise<string[]> {
  const job = await loadJob(jobId);
  if (!job) throw new JobError("JIS not found.");
  const options = allowedTransitions(job.status, user.role, job.statusBeforeHold);
  const option = options.find((o) => o.to === to);
  if (!option) throw new JobError("That status change is not allowed.");
  // Content editors (and Engineers+) may move the workflow; verifying/closing is Engineer+ (checked in allowedTransitions)
  const isEditor = canEditJob({ ...job, assignedTechnicianId: job.testInfo?.assignedTechnicianId ?? null }, user);
  if (!isEditor && !hasRole(user.role, "ENGINEER")) throw new JobError("You cannot change the status of this JIS.");
  if (option.needsReason && reason.trim().length < 3) return ["Give a reason."];

  const errors = transitionErrors(to, await jobChecks(job));
  if (errors.length) return errors;

  const now = new Date();
  const data: Prisma.JobUpdateInput = { status: to, version: { increment: 1 } };
  if (to === "ON_HOLD") data.statusBeforeHold = job.status;
  if (job.status === "ON_HOLD") data.statusBeforeHold = null;
  if (to === "VERIFIED") Object.assign(data, { verifiedBy: { connect: { id: user.id } }, verifiedAt: now, lockedAt: now });
  if (to === "CLOSED") data.closedAt = now;

  await db.$transaction(async (tx) => {
    await tx.job.update({ where: { id: job.id }, data });
    await writeAudit(tx, {
      entityType: "Job",
      entityId: job.id,
      action: to === "VERIFIED" ? "VERIFY" : "STATUS",
      userId: user.id,
      changes: [{ field: "status", old: job.status, new: to }],
      reason: reason.trim() || null,
    });
  });
  return [];
}

/**
 * Removes a Draft or Cancelled JIS from the lists (soft delete with reason).
 * A removed Draft releases its Job No. so it can be used again; the old value
 * stays in the audit trail. A Cancelled job keeps its Job No.
 */
export async function removeJob(jobId: string, reason: string, user: CurrentUser): Promise<string[]> {
  const job = await db.job.findFirst({ where: { id: jobId, deletedAt: null }, select: { id: true, status: true, lockedAt: true, createdById: true, jobNo: true } });
  if (!job) throw new JobError("JIS not found.");
  if (!canRemoveJob(job, user)) throw new JobError("Only Draft or Cancelled JIS can be removed (a Draft by its creator, any by a Lab Manager).");
  const why = reason.trim().slice(0, 500);
  if (why.length < 3) return ["Give a reason."];
  const releaseJobNo = job.status === "DRAFT" && job.jobNo !== null;
  await db.$transaction(async (tx) => {
    await tx.job.update({
      where: { id: job.id },
      data: { deletedAt: new Date(), deleteReason: why, version: { increment: 1 }, ...(releaseJobNo ? { jobNo: null } : {}) },
    });
    await writeAudit(tx, {
      entityType: "Job",
      entityId: job.id,
      action: "SOFT_DELETE",
      userId: user.id,
      changes: [{ field: "deletedAt", old: null, new: "removed" }, ...(releaseJobNo ? [{ field: "jobNo", old: job.jobNo, new: null }] : [])],
      reason: why,
    });
  });
  return [];
}

/** Lab Manager unlocks a Verified/Closed JIS for correction; mandatory reason. */
export async function unlockJob(jobId: string, reason: string, user: CurrentUser): Promise<string[]> {
  if (!hasRole(user.role, "LAB_MANAGER")) throw new JobError("Only a Lab Manager can unlock a verified JIS.");
  if (reason.trim().length < 5) return ["A reason (at least 5 characters) is required to unlock."];
  const job = await loadJob(jobId);
  if (!job) throw new JobError("JIS not found.");
  if (!job.lockedAt && !LOCKED_STATUSES.includes(job.status)) return ["This JIS is not locked."];
  await db.$transaction(async (tx) => {
    await tx.job.update({
      where: { id: job.id },
      data: { status: "TEST_COMPLETED", lockedAt: null, verifiedById: null, verifiedAt: null, closedAt: null, version: { increment: 1 } },
    });
    await writeAudit(tx, {
      entityType: "Job",
      entityId: job.id,
      action: "UNLOCK",
      userId: user.id,
      changes: [
        { field: "status", old: job.status, new: "TEST_COMPLETED" },
        { field: "verifiedBy", old: job.verifiedBy?.name ?? null, new: null },
      ],
      reason: reason.trim(),
    });
  });
  return [];
}

export function isJobLocked(job: { lockedAt: Date | null; status: JobStatus }) {
  return !!job.lockedAt || LOCKED_STATUSES.includes(job.status);
}

export function assertCanEdit(job: LoadedJob, user: CurrentUser) {
  assertEditable(job, user);
}
