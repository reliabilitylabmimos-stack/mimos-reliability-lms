import { db } from "@/lib/db";
import { hasRole } from "@/lib/roles";
import type { CurrentUser } from "@/lib/session";
import { DRAWING_TYPES, IMAGE_TYPES } from "@/lib/storage";
import { canEditJob } from "./workflow";

const JOB_PATH_RE = /^jobs\/([A-Za-z0-9_-]{8,40})\/(inspection_photo|esd_cd_drawing|esd_ad_drawing)\/[A-Za-z0-9-]{8,64}(-preview)?\.(jpg|jpeg|png|pdf)$/;
const CERT_PATH_RE = /^equipment\/([A-Za-z0-9_-]{8,40})\/calibration_certificate\/[A-Za-z0-9-]{8,64}\.pdf$/;

/** Content types allowed for an upload path. */
export function allowedTypesFor(pathname: string): string[] {
  if (CERT_PATH_RE.test(pathname)) return ["application/pdf"];
  if (pathname.includes("/inspection_photo/") || pathname.includes("-preview.")) return IMAGE_TYPES;
  return DRAWING_TYPES;
}

/** Checks that `user` may upload `pathname` (which encodes the job/equipment and kind). Returns an error or null. */
export async function checkUpload(pathname: string, user: CurrentUser): Promise<string | null> {
  const cert = pathname.match(CERT_PATH_RE);
  if (cert) {
    if (!hasRole(user.role, "LAB_MANAGER")) return "Only a Lab Manager can upload calibration certificates.";
    const eq = await db.equipment.findFirst({ where: { id: cert[1], deletedAt: null }, select: { id: true } });
    return eq ? null : "Equipment not found.";
  }
  const m = pathname.match(JOB_PATH_RE);
  if (!m) return "Invalid file name.";
  const [, jobId] = m;
  const job = await db.job.findFirst({
    where: { id: jobId, deletedAt: null },
    select: { status: true, lockedAt: true, createdById: true, testInfo: { select: { assignedTechnicianId: true } } },
  });
  if (!job) return "JIS not found.";
  if (!canEditJob({ ...job, assignedTechnicianId: job.testInfo?.assignedTechnicianId ?? null }, user)) return "This JIS cannot be changed.";
  return null;
}
