import { expect, test, type Page } from "@playwright/test";

// Runs once (desktop): the check writes reminders to the shared local database.
test.describe.configure({ mode: "serial" });
test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "desktop only"));

const PASSWORD = "TempPass123x";
const DUE_30 = ["CL02", "DP01", "DP02", "DP03", "DP04", "MT03", "DC01", "CC01", "MG01", "CR01", "FG01", "ST01", "WP03"];
const OVERDUE = ["TS01", "SS01", "SR01", "WP05", "WP06", "ES03", "MM04"];

async function login(page: Page, username: string) {
  await page.goto("/login");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

async function listed(page: Page, status: string): Promise<string[]> {
  const text = await page.getByTestId(`check-${status}`).innerText();
  const after = text.slice(text.indexOf(":") + 1).trim();
  return after === "–" ? [] : after.split(",").map((s) => s.trim());
}

test("cron route rejects requests without the CRON_SECRET bearer token", async ({ request }) => {
  expect((await request.get("/api/cron/calibration")).status()).toBe(401);
  expect((await request.get("/api/cron/calibration", { headers: { Authorization: "Bearer wrong-secret-wrong-secret" } })).status()).toBe(401);
});

test("calibration check as of 11/12/2026: buckets, one digest per recipient, idempotent", async ({ page }) => {
  page.on("dialog", (d) => void d.accept());
  await login(page, "e2e-sysadmin");
  await page.goto("/admin/notifications");
  await page.getByLabel("As of date (optional, for testing)").fill("2026-12-11");
  await page.getByRole("button", { name: "Run check now" }).click();
  await expect(page.getByText(/New reminders this run \(20\)/)).toBeVisible({ timeout: 30_000 });

  expect((await listed(page, "DUE_30")).sort()).toEqual([...DUE_30].sort());
  expect((await listed(page, "OVERDUE")).sort()).toEqual([...OVERDUE].sort());
  // Under maintenance / engineering use are listed separately
  expect(await listed(page, "OUT_OF_SERVICE")).toEqual(expect.arrayContaining(["HL01", "HL02", "UT01", "MS01"]));
  expect(await listed(page, "NO_CAL_REQUIRED")).toEqual(expect.arrayContaining(["AC06", "AV01"]));

  await page.goto("/admin/outbox");
  const rows = page.getByTestId("outbox-row").filter({ hasText: "e2e-lm@example.invalid" });
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("[MIMOS Reliability Lab] Calibration due – 20 item(s)");
  await expect(rows.first()).toContainText("SENT"); // dev transport: recorded, not delivered

  // Same day again: nothing new, nothing sent
  await page.goto("/admin/notifications");
  await page.getByLabel("As of date (optional, for testing)").fill("2026-12-11");
  await page.getByRole("button", { name: "Run check now" }).click();
  await expect(page.getByText("New reminders this run (0)")).toBeVisible({ timeout: 30_000 });
  await page.goto("/admin/outbox");
  await expect(page.getByTestId("outbox-row").filter({ hasText: "e2e-lm@example.invalid" })).toHaveCount(1);
});

test("lab manager sees bell, notification centre and banner; records a calibration with certificate", async ({ page }) => {
  await login(page, "e2e-lm");
  await expect(page.getByTestId("notification-bell")).toHaveAccessibleName(/Notifications: [1-9]\d* unread/);
  await expect(page.getByTestId("banner-overdue")).toContainText("TS01");

  await page.goto("/notifications");
  await expect(page.getByTestId("notification-list")).toContainText("TS01 – Overdue");
  await expect(page.getByTestId("notification-list")).toContainText("DP01 – Due in");
  await page.getByRole("button", { name: /Mark all \d+ as read/ }).click();
  await expect(page.getByTestId("notification-bell")).toHaveAccessibleName("Notifications: 0 unread");

  // New calibration record on the test-only item
  await page.goto("/equipment");
  await page.getByRole("link", { name: "E2E-CAL01" }).click();
  await page.getByLabel("New calibration date").fill("2026-12-01");
  await expect(page.getByLabel("Calibration due date")).toHaveValue("2027-12-01");
  await page.getByLabel("Calibration due date").fill("2027-06-01");
  await page.getByRole("button", { name: "Save calibration record" }).click();
  await expect(page.getByText("The due date differs from calibration date + interval: give a reason.")).toBeVisible();
  await page.getByLabel("Reason for this due date").fill("Interval shortened per certificate");

  const pdfPage = await page.context().newPage();
  await pdfPage.setContent("<h1>Calibration certificate E2E</h1>");
  const pdf = await pdfPage.pdf();
  await pdfPage.close();
  await page.getByLabel("Calibration certificate (PDF, max 10 MB)").setInputFiles({ name: "cert-e2e.pdf", mimeType: "application/pdf", buffer: pdf });
  await page.getByRole("button", { name: "Save calibration record" }).click();
  await expect(page.getByText("Calibration recorded.")).toBeVisible({ timeout: 30_000 });

  const history = page.locator("table").filter({ hasText: "Due date reason" });
  await expect(history).toContainText("01/06/2027");
  await expect(history).toContainText("Interval shortened per certificate");
  const certLink = history.getByRole("link", { name: "cert-e2e.pdf" }).first();
  const res = await page.request.get((await certLink.getAttribute("href"))!);
  expect(res.headers()["content-type"]).toBe("application/pdf");
  await expect(page.locator("table").filter({ hasText: "Changes" })).toContainText("dueDate");
});

test("technician cannot record calibrations or open admin pages", async ({ page }) => {
  await login(page, "e2e-tech");
  await page.goto("/equipment");
  await page.getByRole("link", { name: "E2E-CAL01" }).click();
  await expect(page.getByRole("heading", { name: "E2E-CAL01" })).toBeVisible();
  await expect(page.getByText("Record new calibration")).toHaveCount(0);
  await page.goto("/admin/outbox");
  await expect(page).toHaveURL(/denied=1/);
});

test("cron route runs the check with the correct secret (counts only in the response)", async ({ request }) => {
  const secret = process.env.CRON_SECRET;
  test.skip(!secret, "CRON_SECRET not set in .env");
  const res = await request.get("/api/cron/calibration", { headers: { Authorization: `Bearer ${secret}` } });
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(Object.keys(body).sort()).toEqual(["emailsQueued", "failed", "newTriggers", "notifications", "sent", "today"]);
});

test("group address: calibration e-mails go only to the group mailbox", async ({ page }) => {
  page.on("dialog", (d) => void d.accept());
  await login(page, "e2e-sysadmin");
  await page.goto("/admin/notifications");
  await page.getByLabel("Send calibration e-mails only to").fill("not-an-email");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText('"not-an-email" is not a valid e-mail address.')).toBeVisible();
  await page.getByLabel("Send calibration e-mails only to").fill("lab-group@example.invalid");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByTestId("email-mode")).toContainText("go only to lab-group@example.invalid");

  await page.goto("/admin/outbox");
  const lmBefore = await page.getByTestId("outbox-row").filter({ hasText: "e2e-lm@example.invalid" }).count();

  await page.goto("/admin/notifications");
  await page.getByLabel("As of date (optional, for testing)").fill("2027-01-11");
  await page.getByRole("button", { name: "Run check now" }).click();
  await expect(page.getByText(/manual, as of 2027-01-11\) – [1-9]\d* new reminder/)).toBeVisible({ timeout: 30_000 });

  await page.goto("/admin/outbox");
  await expect(page.getByTestId("outbox-row").filter({ hasText: "lab-group@example.invalid" })).toHaveCount(1);
  await expect(page.getByTestId("outbox-row").filter({ hasText: "e2e-lm@example.invalid" })).toHaveCount(lmBefore);

  // Clear it again: back to personal e-mails
  await page.goto("/admin/notifications");
  await page.getByLabel("Send calibration e-mails only to").fill("");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByTestId("email-mode")).toContainText("No group address set");
});
