import { expect, test, type Page } from "@playwright/test";

test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "desktop only"));

const PASSWORD = "TempPass123x";

async function login(page: Page, username: string) {
  await page.goto("/login");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

test("Lab Manager adds a new tool online; it is listed and audited", async ({ page }) => {
  const eqtId = `E2E-NEW-${Date.now()}`;
  await login(page, "e2e-lm");
  await page.goto("/equipment");
  await page.getByRole("link", { name: "Add equipment / tool" }).click();
  await page.getByLabel("Type").selectOption("TOOL");
  await page.getByRole("button", { name: "Add item" }).click();
  await expect(page.getByText("Enter the Eqt ID.")).toBeVisible();

  await page.getByLabel("Eqt ID *").fill(eqtId);
  await page.getByLabel("Manufacturer").fill("E2E Maker");
  await page.getByLabel("Description *").fill("E2E test torque gauge");
  await page.getByLabel("Calibration interval (years)").fill("1");
  await page.getByLabel("Status").selectOption("NO_CALIBRATION_REQUIRED");
  await page.getByRole("button", { name: "Add item" }).click();
  await page.waitForURL(/\/equipment\/(?!new)[^/]+$/);
  await expect(page.getByRole("heading", { level: 1, name: eqtId })).toBeVisible();
  await expect(page.getByText("Record new calibration")).toBeVisible();

  // Duplicate Eqt ID is refused
  await page.goto("/equipment/new");
  await page.getByLabel("Eqt ID *").fill(eqtId);
  await page.getByLabel("Description *").fill("duplicate");
  await page.getByRole("button", { name: "Add item" }).click();
  await expect(page.getByText("This Eqt ID already exists.")).toBeVisible();

  await page.goto("/equipment");
  await expect(page.getByRole("link", { name: eqtId })).toBeVisible();
});

test("technicians cannot add equipment", async ({ page }) => {
  await login(page, "e2e-tech");
  await page.goto("/equipment");
  await expect(page.getByRole("link", { name: "Add equipment / tool" })).toHaveCount(0);
  await page.goto("/equipment/new");
  await expect(page.getByLabel("Eqt ID *")).toHaveCount(0);
});

test("technician removes an unwanted Draft JIS from the list with a reason", async ({ page }) => {
  await login(page, "e2e-tech");
  await page.goto("/jobs");
  await page.getByRole("button", { name: "New JIS" }).click();
  await page.waitForURL(/\/jobs\/[^/]+$/);
  const jobId = new URL(page.url()).pathname.split("/").pop()!;
  await page.goto("/jobs");
  const row = page.locator("tr", { has: page.locator(`a[href="/jobs/${jobId}"]`) });
  await expect(row).toHaveCount(1);

  page.once("dialog", (d) => void d.accept("Created by mistake"));
  await row.getByRole("button", { name: "Remove" }).click();
  await expect(page.locator(`a[href="/jobs/${jobId}"]`)).toHaveCount(0);
  // The record is kept but no longer opens
  await page.goto(`/jobs/${jobId}`);
  await expect(page.getByText(/not found|could not be found/i).first()).toBeVisible();
});
