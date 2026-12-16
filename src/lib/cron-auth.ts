import { timingSafeEqual } from "node:crypto";

/** True only for `Authorization: Bearer <CRON_SECRET>` (constant-time compare, secret ≥ 16 chars). */
export function cronAuthorized(header: string | null, secret: string | undefined): boolean {
  if (!secret || secret.length < 16 || !header) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
