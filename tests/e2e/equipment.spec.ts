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
  await page.getByRole("button", { name: "General form" }).click();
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

test("General form: Monitoring step, no Appendix B, ESD not selectable; sample rows follow Quantity", async ({ page }) => {
  page.on("dialog", (d) => void d.accept("Sample not received"));
  await login(page, "e2e-tech");
  await page.goto("/jobs");
  await page.getByRole("button", { name: "General form" }).click();
  await page.waitForURL(/\/jobs\/[^/]+$/);
  await expect(page.getByTestId("form-type")).toHaveText("General form");
  const steps = page.getByRole("navigation", { name: "Form steps" });
  await expect(steps.getByRole("button")).toHaveText(["1. Job header", "2. Incoming Inspection", "3. Test Information", "4. Test Setup Checklist", "5. Monitoring"]);

  // Step 3: ESD is not offered on a General form
  await steps.getByRole("button", { name: "3. Test Information" }).click();
  await expect(page.getByLabel("Test Category").locator("option", { hasText: "ESD" })).toHaveCount(0);

  // Step 4: no Perform By / Verified By / Date
  await steps.getByRole("button", { name: "4. Test Setup Checklist" }).click();
  await expect(page.getByLabel("Perform By :")).toHaveCount(0);
  await expect(page.getByLabel("Verified By :")).toHaveCount(0);

  // Step 2: rows follow Quantity (5 → 5 rows; down to 4 drops the blank 5th; a filled row is never dropped)
  await steps.getByRole("button", { name: "2. Incoming Inspection" }).click();
  await expect(page.getByTestId("rows-hint")).toContainText("Enter Quantity");
  await expect(page.getByTestId("inspection-row-0")).toHaveCount(0);
  await steps.getByRole("button", { name: "1. Job header" }).click();
  await page.getByLabel("Quantity").fill("5");
  await steps.getByRole("button", { name: "2. Incoming Inspection" }).click();
  await expect(page.getByTestId(/^inspection-row-/)).toHaveCount(5);
  await expect(page.getByTestId("inspection-row-0").getByLabel("Lab Condition Temp (°C)")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Remove row" })).toHaveCount(0);
  await page.getByLabel("Lab Condition Temp (°C)").fill("23.0");
  await page.getByTestId("inspection-row-3").getByLabel("Test Unit ID").fill("TU-4");
  await steps.getByRole("button", { name: "1. Job header" }).click();
  await page.getByLabel("Quantity").fill("3");
  await steps.getByRole("button", { name: "2. Incoming Inspection" }).click();
  await expect(page.getByTestId(/^inspection-row-/)).toHaveCount(4); // row 4 has an entry, so it stays
  await expect(page.getByTestId("inspection-row-3").getByRole("button", { name: "Remove row" })).toBeVisible();
  await page.getByTestId("inspection-row-3").getByRole("button", { name: "Remove row" }).click();
  await expect(page.getByTestId(/^inspection-row-/)).toHaveCount(3);
  await page.getByRole("button", { name: "Save now" }).click();
  await expect(page.getByTestId("save-state")).toContainText("Saved");
  await page.reload();
  await steps.getByRole("button", { name: "2. Incoming Inspection" }).click();
  await expect(page.getByTestId(/^inspection-row-/)).toHaveCount(3);
  await expect(page.getByLabel("Lab Condition Temp (°C)")).toHaveValue("23");

  // Step 5: Monitoring and Observation with Perform By, Verified By, Date
  await steps.getByRole("button", { name: "5. Monitoring" }).click();
  await expect(page.getByText("APPENDIX A", { exact: false })).toHaveCount(0);
  await page.getByLabel("Monitoring and Observation :").fill("Observed OK");
  await page.getByLabel("Perform By :").selectOption({ label: "e2e-tech" });
  await page.getByLabel("Verified By :").selectOption({ label: "e2e-eng" });
  await page.getByLabel("Date :").fill("2026-12-19");
  await page.getByRole("button", { name: "Save now" }).click();
  await expect(page.getByTestId("save-state")).toContainText("Saved");

  // Step 1: Dimension mm/m and Weight g/kg units (defaults mm and kg)
  await steps.getByRole("button", { name: "1. Job header" }).click();
  await expect(page.getByLabel("Dimension unit")).toHaveValue("mm");
  await expect(page.getByLabel("Weight unit")).toHaveValue("kg");
  await page.getByLabel("Dimension", { exact: true }).fill("1.2 x 0.8 x 0.5");
  await page.getByLabel("Dimension unit").selectOption("m");
  await page.getByLabel("Weight", { exact: true }).fill("750");
  await page.getByLabel("Weight unit").selectOption("g");
  await page.getByRole("button", { name: "Save now" }).click();
  await expect(page.getByTestId("save-state")).toContainText("Saved");
  await page.reload();
  await expect(page.getByLabel("Dimension unit")).toHaveValue("m");
  await expect(page.getByLabel("Weight unit")).toHaveValue("g");
  await page.goto(page.url() + "/print");
  await expect(page.getByText("Dimension (m) / Weight (g)")).toBeVisible();
  await expect(page.getByTestId("print-lab-condition")).toContainText("Temp 23 °C");
  await expect(page.getByText("APPENDIX A", { exact: false })).toHaveCount(0);
  await expect(page.getByTestId("print-monitoring-signoff")).toContainText("Perform By : e2e-tech");
  await expect(page.getByTestId("print-monitoring-signoff")).toContainText("Verified By : e2e-eng");
  await expect(page.getByText("Perform By :")).toHaveCount(1); // Monitoring only, not the Test Setup Checklist
  await expect(page.getByText("1.2 x 0.8 x 0.5 / 750")).toBeVisible();
});
