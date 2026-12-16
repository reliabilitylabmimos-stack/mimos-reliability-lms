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

test("admin creates demo jobs; schedule flags double-booking and calibration expiry", async ({ page }) => {
  page.on("dialog", (d) => void d.accept());
  await login(page, "e2e-sysadmin");
  await page.goto("/admin/settings");
  if ((await page.getByTestId("demo-count").innerText()) !== "0") {
    await page.getByRole("button", { name: "Delete all demo data" }).click();
    await expect(page.getByTestId("demo-count")).toHaveText("0");
  }
  await page.getByRole("button", { name: "Create demo jobs" }).click();
  await expect(page.getByText("12 demo jobs created.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("demo-count")).toHaveText("12");

  await page.goto("/schedule");
  const flags = page.getByTestId("schedule-flags");
  await expect(flags).toContainText(/DEMO-04.*double-booked/);
  await expect(flags).toContainText(/DEMO-06.*double-booked.*also used by DEMO-04/);
  await expect(flags).toContainText(/DEMO-09.*calibration expires/);
  // not flagged: cancelled DEMO-11 and past jobs
  await expect(flags).not.toContainText("DEMO-11");
  await expect(flags).not.toContainText("DEMO-01");

  // Gantt: one row per equipment, conflicting bars marked
  await expect(page.getByTestId("bar-DEMO-06")).toHaveAttribute("aria-label", /double-booked/);
  await expect(page.getByTestId("bar-DEMO-04")).toHaveAttribute("aria-label", /double-booked/);
  await expect(page.getByTestId("bar-DEMO-09")).toHaveAttribute("aria-label", /calibration expires/);
  await expect(page.getByLabel("today")).toHaveCount(await page.locator('[data-testid^="gantt-row-"]').count());

  // Month view and table view with a filter
  await page.getByRole("link", { name: "Month" }).click();
  await expect(page.getByTestId("month-calendar")).toContainText("DEMO-04");
  await page.goto("/schedule?view=table&status=IN_TEST");
  const table = page.getByTestId("schedule-table");
  await expect(table.locator("tbody tr")).toHaveCount(2);
  await expect(table).toContainText("DEMO-05");
  await expect(table.locator("tr", { hasText: "DEMO-05" })).toContainText("overdue");
});

test("home widgets: in test today, starting soon, overdue", async ({ page }) => {
  await login(page, "e2e-tech");
  await expect(page.getByTestId("widget-in-test")).toContainText("DEMO-04");
  await expect(page.getByTestId("widget-starting")).toContainText("DEMO-07");
  await expect(page.getByTestId("widget-overdue")).toContainText("DEMO-05");
  await expect(page.getByTestId("widget-overdue")).toContainText("DEMO-12");
  // technicians can view the schedule but not drag
  await page.goto("/schedule");
  await expect(page.getByTestId("bar-DEMO-07")).toHaveClass(/cursor-pointer/);
});

test("lab manager drags a bar two days to the right; planned dates move by 2 days", async ({ page }) => {
  page.on("dialog", (d) => void d.accept());
  await login(page, "e2e-lm");
  await page.goto("/schedule?view=table");
  const before = await page.getByTestId("schedule-table").locator("tr", { hasText: "DEMO-07" }).locator("td").nth(7).innerText();

  await page.goto("/schedule");
  const bar = page.getByTestId("bar-DEMO-07");
  await expect(bar).toHaveClass(/cursor-grab/);
  const box = (await bar.boundingBox())!;
  const area = (await bar.locator("..").boundingBox())!; // the row's timeline area = 42 days
  const dayPx = area.width / 42;
  await page.mouse.move(box.x + 10, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 10 + dayPx, box.y + box.height / 2, { steps: 5 });
  await page.mouse.move(box.x + 10 + dayPx * 2, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(bar).not.toHaveClass(/opacity-60/, { timeout: 15_000 });

  await page.goto("/schedule?view=table");
  const after = await page.getByTestId("schedule-table").locator("tr", { hasText: "DEMO-07" }).locator("td").nth(7).innerText();
  const day = (s: string) => Number(s.slice(0, 2));
  expect(after).not.toBe(before);
  const shift = (Date.UTC(+after.slice(6, 10), +after.slice(3, 5) - 1, day(after)) - Date.UTC(+before.slice(6, 10), +before.slice(3, 5) - 1, day(before))) / 86_400_000;
  expect(shift).toBe(2);
});

test("for a technician a bar only opens the JIS", async ({ page }) => {
  await login(page, "e2e-tech");
  await page.goto("/schedule");
  await page.getByTestId("bar-DEMO-07").click();
  await page.waitForURL(/\/jobs\/[a-z0-9]+$/);
});

test("admin deletes all demo data in one click", async ({ page }) => {
  page.on("dialog", (d) => void d.accept());
  await login(page, "e2e-sysadmin");
  await page.goto("/admin/settings");
  await page.getByRole("button", { name: "Delete all demo data" }).click();
  await expect(page.getByText("12 demo job(s) deleted.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("demo-count")).toHaveText("0");
  await page.goto("/jobs");
  await expect(page.getByText(/DEMO-0/)).toHaveCount(0);
});
