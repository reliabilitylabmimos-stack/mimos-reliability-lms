import bcrypt from "bcryptjs";
import { randomInt } from "node:crypto";

export const MAX_FAILED_LOGINS = 5;
export const MIN_PASSWORD_LENGTH = 10;
export const SESSION_MAX_AGE_SECONDS = 8 * 60 * 60;

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 12);
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

/** Returns an error message, or null when the new password is acceptable. */
export function checkNewPassword(newPassword: string, opts: { username: string; currentPassword?: string }): string | null {
  if (newPassword.length < MIN_PASSWORD_LENGTH) return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (!/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) return "Password must contain letters and numbers.";
  if (newPassword.toLowerCase().includes(opts.username.toLowerCase())) return "Password must not contain your username.";
  if (opts.currentPassword && newPassword === opts.currentPassword) return "New password must be different from the current one.";
  return null;
}

/** State after one failed login attempt. */
export function afterFailedLogin(failedLoginCount: number): { failedLoginCount: number; lock: boolean } {
  const next = failedLoginCount + 1;
  return { failedLoginCount: next, lock: next >= MAX_FAILED_LOGINS };
}

/** Temporary password the Admin hands to a new user (must be changed at first login). */
export function generateTemporaryPassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  let out = "";
  for (let i = 0; i < 12; i++) out += alphabet[randomInt(alphabet.length)];
  // guarantee letters + digits
  return out.slice(0, 10) + String(randomInt(10)) + "x";
}
