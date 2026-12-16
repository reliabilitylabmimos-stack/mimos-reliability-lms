import { describe, expect, it } from "vitest";
import { afterFailedLogin, checkNewPassword, generateTemporaryPassword, MAX_FAILED_LOGINS } from "@/lib/password";

describe("password rules", () => {
  it("locks the account on the 5th failed attempt", () => {
    let count = 0;
    for (let i = 1; i < MAX_FAILED_LOGINS; i++) {
      const s = afterFailedLogin(count);
      expect(s.lock).toBe(false);
      count = s.failedLoginCount;
    }
    expect(afterFailedLogin(count)).toEqual({ failedLoginCount: 5, lock: true });
  });

  it("checks new passwords", () => {
    expect(checkNewPassword("short1", { username: "ali" })).toMatch(/at least/);
    expect(checkNewPassword("onlyletters", { username: "ali" })).toMatch(/letters and numbers/);
    expect(checkNewPassword("aminah12345", { username: "aminah" })).toMatch(/username/);
    expect(checkNewPassword("Bench2026xx", { username: "ali", currentPassword: "Bench2026xx" })).toMatch(/different/);
    expect(checkNewPassword("Bench2026xx", { username: "ali" })).toBeNull();
  });

  it("generates temporary passwords that pass the rules", () => {
    for (let i = 0; i < 50; i++) expect(checkNewPassword(generateTemporaryPassword(), { username: "zz-no-match" })).toBeNull();
  });
});
