// Test-only: (re)creates the users the Playwright tests sign in with, a test-only
// equipment item, and clears calibration reminders/Outbox so the calibration
// check can be re-run "as of" a fixed date.
// Refuses to run against anything but a local database, or with SMTP configured.
import "dotenv/config";
import { db } from "../src/lib/db";
import { hashPassword } from "../src/lib/password";

export const E2E_PASSWORD = "TempPass123x";

async function main() {
  const url = process.env.DATABASE_URL ?? "";
  if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) throw new Error("e2e-setup only runs against a local database.");
  if (process.env.SMTP_HOST) throw new Error("e2e tests must not run with SMTP configured (they would send real e-mail). Remove SMTP_HOST from .env.");
  const passwordHash = await hashPassword(E2E_PASSWORD);
  const users = [
    // [username, role, must change password at first sign-in, e-mail (.invalid never delivers)]
    ["e2e-admin", "ADMIN", true, null],
    ["e2e-sysadmin", "ADMIN", false, null],
    ["e2e-lock", "TECHNICIAN", true, null],
    ["e2e-tech", "TECHNICIAN", false, null],
    ["e2e-eng", "ENGINEER", false, null],
    ["e2e-lm", "LAB_MANAGER", false, "e2e-lm@example.invalid"],
  ] as const;
  for (const [username, role, mustChangePassword, email] of users) {
    await db.user.upsert({
      where: { username },
      create: { username, name: username, role, passwordHash, mustChangePassword, email },
      update: { role, passwordHash, mustChangePassword, failedLoginCount: 0, lockedAt: null, isActive: true, email, emailNotifications: true },
    });
  }
  await db.user.deleteMany({ where: { username: { startsWith: "e2e-new-" } } });

  // JIS records left by earlier test runs would push demo jobs out of the
  // home-page widgets as the calendar moves on; retire them (soft delete).
  await db.job.updateMany({ where: { jobNo: { startsWith: "E2E-" }, deletedAt: null }, data: { deletedAt: new Date(), deleteReason: "Automated test data from an earlier run" } });

  // Holidays uploaded by the holiday-upload test (year 2099 only).
  await db.publicHoliday.deleteMany({ where: { date: { gte: new Date("2099-01-01"), lte: new Date("2099-12-31") } } });

  // Items added by the "add equipment" test in earlier runs (local test DB only).
  const added = await db.equipment.findMany({ where: { importKey: { startsWith: "E2E-NEW-" } }, select: { id: true } });
  await db.equipmentStatusHistory.deleteMany({ where: { equipmentId: { in: added.map((a) => a.id) } } });
  await db.equipment.deleteMany({ where: { id: { in: added.map((a) => a.id) } } });

  // Test-only equipment item (valid far into the future, so it never appears in reminder lists).
  await db.equipment.upsert({
    where: { importKey: "E2E-CAL01" },
    create: {
      importKey: "E2E-CAL01",
      eqtId: "E2E-CAL01",
      type: "TOOL",
      description: "E2E test item (local test database only)",
      calibrationDate: new Date("2025-01-01"),
      dueDate: new Date("2030-01-01"),
      intervalYears: 1,
      statusHistory: { create: { status: "ACTIVE", fromDate: new Date("2025-01-01") } },
    },
    update: { calibrationDate: new Date("2025-01-01"), dueDate: new Date("2030-01-01"), status: "ACTIVE" },
  });

  // Calibration reminders are re-created by the tests.
  await db.emailLog.deleteMany({});
  await db.emailOutbox.deleteMany({});
  await db.notification.deleteMany({ where: { type: "CALIBRATION" } });
  await db.calibrationTrigger.deleteMany({});
  await db.setting.deleteMany({ where: { key: { in: ["lastCalibrationRun", "calibrationEmailTo"] } } });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
