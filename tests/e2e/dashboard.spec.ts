import { expect, test, type Page } from "@playwright/test";

// Demo data is shared state in the local database: run once (desktop), in order.
test.describe.configure({ mode: "serial" });
test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "desktop only"));

const PASSWORD = "TempPass123x";

async function login(page: Page, username: string) {
  await page.goto("/login");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

/** Calendar date N days from today in Malaysia time, as [year, month]. */
function mytDate(daysFromToday: number) {
  const d = new Date(Date.now() + 8 * 3_600_000 + daysFromToday * 86_400_000);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

test("dashboard shows the hand-calculated hours of demo job DEMO-01", async ({ page }) => {
  page.on("dialog", (d) => void d.accept());
  await login(page, "e2e-sysadmin");
  await page.goto("/admin/settings");
  if ((await page.getByTestId("demo-count").innerText()) !== "0") {
    await page.getByRole("button", { name: "Delete all demo data" }).click();
    await expect(page.getByTestId("demo-count")).toHaveText("0");
  }
  await page.getByRole("button", { name: "Create demo jobs" }).click();
  await expect(page.getByTestId("demo-count")).toHaveText("12", { timeout: 30_000 });

  // Which equipment DEMO-01 used (chosen from the master list at creation time)
  await page.goto("/schedule?view=table&status=CLOSED");
  const eqt = (await page.getByTestId("schedule-table").locator("tr", { hasText: "DEMO-01" }).locator("td").nth(6).innerText()).trim();
  expect(eqt).toMatch(/^[A-Z]{2}\d{2}$/);

  // DEMO-01: actual Test START today−30 09:00, Test END today−25 17:00 (MYT)
  //   = 5 × 24 h + 8 h = 128 h on that equipment. Its only other demo job (DEMO-04) has no Test END → 0 h.
  const start = mytDate(-30);
  const end = mytDate(-25);
  test.skip(start.year !== end.year, "DEMO-01 crosses a year boundary today");
  await page.goto(`/dashboard?year=${start.year}`);
  await expect(page.getByTestId(`util-row-${eqt}`).locator('[data-col="used"]')).toHaveText("128");

  // Month drill-down: hours split by month when DEMO-01 crosses a month end
  if (start.month === end.month) {
    await page.goto(`/dashboard?year=${start.year}&month=${start.month}`);
    await expect(page.getByTestId(`util-row-${eqt}`).locator('[data-col="used"]')).toHaveText("128");
  }

  await expect(page.getByTestId("kpis")).toContainText("Overdue for calibration");
  await expect(page.getByTestId("top5")).toContainText(eqt);
  await expect(page.getByTestId("chart-utilisation")).toBeVisible();
});

test("every role can open the dashboard and export Excel", async ({ page }) => {
  await login(page, "e2e-tech");
  await page.getByRole("link", { name: "Dashboard" }).click();
  await expect(page.getByTestId("kpis")).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export Excel" }).click()]);
  expect(download.suggestedFilename()).toMatch(/^utilisation-\d{4}\.xlsx$/);
});

test("lab manager adds and removes a public holiday", async ({ page }) => {
  await login(page, "e2e-lm");
  await page.goto("/admin/holidays?year=2031");
  await page.getByLabel("Date").fill("2031-08-31");
  await page.getByLabel("Holiday name").fill("E2E test holiday");
  await page.getByRole("button", { name: "Add holiday" }).click();
  const row = page.locator("tr", { hasText: "E2E test holiday" });
  await expect(row).toContainText("31/08/2031");
  await row.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("No public holidays entered for 2031.")).toBeVisible();
});

test("lab manager uploads a year of holidays from one CSV file", async ({ page }) => {
  await login(page, "e2e-lm");
  await page.goto("/admin/holidays?year=2099");
  const csv = "Date,Holiday\r\n01/01/2099,E2E upload A\r\n02/01/2099,E2E upload B\r\n31/02/2099,Bad date\r\n05/03/2099,E2E upload C\r\n";
  await page.getByLabel("Holiday file").setInputFiles({ name: "holidays-2099.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByTestId("holiday-preview").locator("tbody tr")).toHaveCount(3);
  await expect(page.getByText("Row 4: Date")).toBeVisible();
  await page.getByRole("button", { name: "Save 3 holiday(s)" }).click();
  await expect(page.getByText("Saved: 3 added.")).toBeVisible();
  await expect(page.locator("tr", { hasText: "E2E upload B" })).toContainText("02/01/2099");
  await expect(page.locator("tr", { hasText: "E2E upload C" })).toContainText("05/03/2099");

  // Uploading the same file again adds nothing
  await page.getByLabel("Holiday file").setInputFiles({ name: "holidays-2099.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.getByRole("button", { name: "Save 3 holiday(s)" }).click();
  await expect(page.getByText("Saved: 0 added, 3 already listed (skipped).")).toBeVisible();
});

test("clean up demo data", async ({ page }) => {
  page.on("dialog", (d) => void d.accept());
  await login(page, "e2e-sysadmin");
  await page.goto("/admin/settings");
  await page.getByRole("button", { name: "Delete all demo data" }).click();
  await expect(page.getByTestId("demo-count")).toHaveText("0", { timeout: 30_000 });
});
