import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "TempPass123x";

async function login(page: Page, username: string) {
  await page.goto("/login");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

async function next(page: Page) {
  await page.getByRole("button", { name: "Next →" }).click();
}

/** A real PNG produced by the browser itself (no fixture files needed). */
async function makePng(page: Page, text: string): Promise<Buffer> {
  const p = await page.context().newPage();
  await p.setViewportSize({ width: 800, height: 500 });
  await p.setContent(`<body style="margin:0;background:#fff"><div style="margin:40px;border:4px solid #000;height:380px;font:40px sans-serif;padding:20px">${text}</div></body>`);
  const buf = await p.screenshot();
  await p.close();
  return buf;
}

test("technician completes an ESD JIS; engineer verifies and it locks", async ({ page, browserName }, info) => {
  test.setTimeout(180_000);
  page.on("dialog", (d) => void d.accept("Checked"));
  const jobNo = `E2E-${info.project.name}-${Date.now() % 1_000_000}`;

  // ── Technician ──
  await login(page, "e2e-tech");
  await page.goto("/jobs");
  await page.getByRole("button", { name: "ESD form" }).click();
  await page.waitForURL(/\/jobs\/[a-z0-9]+$/);
  const jobUrl = page.url();
  await expect(page.getByTestId("form-type")).toHaveText("ESD form");

  // Step 1 – header
  await page.getByLabel("Job No.").fill(jobNo);
  await page.getByLabel("PO No.").fill("PO-1");
  await page.getByLabel("Client ID.").fill("CL-TEST");
  await page.getByLabel("Submission Date").fill("2026-12-08");
  await page.getByLabel("Product Description:").fill("Demo controller board");
  await page.getByLabel("Quantity").fill("2");
  await next(page);

  // Step 2 – Lab Condition once, then the sample rows (2 from Quantity), one with a photo
  await page.getByLabel("Lab Condition Temp (°C)").fill("23.5");
  await page.getByLabel("Lab Condition Humidity (%RH)").fill("55");
  await page.getByLabel("Lab Condition Atm Press (kPa)").fill("101.3");
  await expect(page.getByTestId(/^inspection-row-/)).toHaveCount(2);
  const row = page.getByTestId("inspection-row-0");
  await row.getByLabel("Client Unit ID").fill("SN-001");
  await row.getByLabel("Test Unit ID").fill("TU-1");
  await row.getByLabel("Inspection Result Visual").fill("No damage");
  await row.getByLabel("Inspection Result Functional").fill("Pass");
  await row.getByTestId("file-input").setInputFiles({ name: "sample.png", mimeType: "image/png", buffer: await makePng(page, "Sample photo") });
  await expect(row.getByRole("img", { name: "sample.png" })).toBeVisible();
  await next(page);

  // Step 3 – test information (+ LMS scheduling fields)
  await page.getByLabel("Test Name").fill("ESD immunity");
  await page.getByLabel("Test Method").fill("IEC 61000-4-2");
  await page.getByLabel("Test START (Date / Time)").fill("2026-12-10T09:00");
  await page.getByLabel("Test END (Date / Time)").fill("2026-12-10T12:30");
  await page.getByLabel("Planned Start").fill("2026-12-10T09:00");
  await page.getByLabel("Planned End").fill("2026-12-10T17:00");
  await expect(page.getByTestId("category-fixed")).toContainText("ESD");
  await next(page);

  // Step 4 – setup checklist: ES01 and the ESD block
  await page.getByLabel("Search equipment").fill("ES01");
  await page.getByRole("button", { name: "Add ES01" }).click();
  await expect(page.getByRole("cell", { name: "ES01", exact: true })).toBeVisible();
  // an overdue item cannot be added
  await page.getByLabel("Search equipment").fill("TS01");
  await expect(page.getByText(/Calibration overdue/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Add TS01" })).toHaveCount(0);
  await page.getByLabel("Search equipment").fill("");
  for (const item of ["Verify ESD Gun with 2kV Voltage", "Metal Test Plate properly ground", "Suitable ESD Gun Discharge Tip"])
    await page.getByRole("button", { name: `${item}: Y` }).click();
  await page.getByLabel("Program File Name").fill("ESD_PLAN_01");
  await next(page);

  // Step 5 – Monitoring (Perform By / Verified By / Date are here, not on the setup checklist)
  await expect(page.getByLabel("Perform By :")).toBeVisible();
  await expect(page.getByLabel("Verified By :")).toBeVisible();
  await page.getByLabel("Monitoring and Observation :").fill("No anomaly during test");
  await next(page);

  // Step 6 – Appendix B
  await page.getByRole("button", { name: "Operating", exact: true }).click();
  await page.getByRole("button", { name: "Table Top" }).click();
  await page.getByRole("button", { name: "Grounded", exact: true }).click();
  await page.getByLabel("Contact Discharge (CD) level 2").check();
  await page.getByLabel("Air Discharge (AD) level 3").check();
  await page.getByLabel("CD No. of Test Point :").fill("2");
  await page.getByLabel("AD No. of Test Point :").fill("1");
  await page.getByLabel("No. of Discharge (CD)").fill("10");
  await page.getByLabel("No. of Discharge (AD)").fill("10");
  await page.getByLabel("CD Result class A").fill("No anomaly");

  // CD drawing (PNG) with 2 pins
  const cd = page.getByTestId("drawings-CD");
  await cd.getByTestId("file-input").setInputFiles({ name: "cd-drawing.png", mimeType: "image/png", buffer: await makePng(page, "CD drawing") });
  const cdBoard = cd.getByTestId("pin-board");
  await expect(cdBoard.locator("img")).toBeVisible();
  await expect(cd.getByTestId("pin-mismatch-CD")).toContainText("0 pin(s) placed");
  await cdBoard.click({ position: { x: 60, y: 60 } });
  await cdBoard.click({ position: { x: 200, y: 120 } });
  await expect(cd.getByTestId("pin-mismatch-CD")).toHaveCount(0);
  await cd.getByLabel("Location CD1").fill("Power button");
  await cd.getByLabel("Voltage CD1").fill("4");
  await cd.getByLabel("Polarity CD1").selectOption("BOTH");
  await cd.getByLabel("Result class CD1").selectOption("A");
  await cd.getByLabel("Location CD2").fill("USB shell");

  // AD drawing as a PDF (first page is rendered for pinning)
  const pdfPage = await page.context().newPage();
  let pdf: Buffer | null = null;
  if (browserName === "chromium") {
    await pdfPage.setContent("<h1>AD drawing (PDF)</h1><div style='width:500px;height:300px;border:3px solid black'></div>");
    pdf = await pdfPage.pdf({ format: "A5" });
  }
  await pdfPage.close();
  const ad = page.getByTestId("drawings-AD");
  await ad
    .getByTestId("file-input")
    .setInputFiles(pdf ? { name: "ad-drawing.pdf", mimeType: "application/pdf", buffer: pdf } : { name: "ad.png", mimeType: "image/png", buffer: await makePng(page, "AD") });
  const adBoard = ad.getByTestId("pin-board");
  await expect(adBoard.locator("img")).toBeVisible({ timeout: 30_000 });
  await adBoard.click({ position: { x: 80, y: 80 } });
  await expect(ad.getByTestId("pin-mismatch-AD")).toHaveCount(0);
  await ad.getByLabel("Location AD1").fill("Display bezel");

  // Workflow up to submit
  for (const label of ["Mark Registered", "Mark Sample Received", "Mark In Test", "Submit (Test Completed)"]) {
    await page.getByRole("button", { name: label }).click();
    await expect(page.getByRole("button", { name: label })).toHaveCount(0, { timeout: 15_000 });
  }
  await expect(page.getByTestId("job-status")).toHaveText("Test Completed");
  // a technician cannot verify
  await expect(page.getByRole("button", { name: "Verify and lock" })).toHaveCount(0);
  await page.goto("/logout");

  // ── An Engineer cannot verify ──
  await login(page, "e2e-eng");
  await page.goto(jobUrl);
  await expect(page.getByTestId("job-status")).toHaveText("Test Completed");
  await expect(page.getByRole("button", { name: "Verify and lock" })).toHaveCount(0);
  await page.goto("/logout");

  // ── Lab Manager verifies ──
  await login(page, "e2e-lm");
  await page.goto(jobUrl);
  await page.getByRole("button", { name: "Verify and lock" }).click();
  await expect(page.getByTestId("job-status")).toHaveText("Verified", { timeout: 15_000 });
  await expect(page.getByText("🔒 Locked")).toBeVisible();
  await expect(page.getByLabel("Job No.")).toBeDisabled();
  await expect(page.getByText(/Verified by e2e-lm/)).toBeVisible();

  // Printable JIS reproduces the form with the annotated drawings
  await page.goto(`${jobUrl}/print`);
  await expect(page.getByText("JOB INFORMATION SHEET")).toBeVisible();
  await expect(page.getByText("APPENDIX B : ESD Test Information (Part.2)")).toBeVisible();
  await expect(page.getByText("CD2", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("AD1", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("cell", { name: "Power button" })).toBeVisible();
  // Rev E fields
  await expect(page.getByTestId("print-lab-condition")).toContainText("Temp 23.5 °C · Humidity 55 %RH · Atm Press 101.3 kPa");
  await expect(page.getByText("MONITORING", { exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Table Top / Grounded" })).toBeVisible();
});

test("verified JIS can only be unlocked by a Lab Manager with a reason", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "runs once");
  page.on("dialog", (d) => void d.accept("Correct typo in observation"));
  await login(page, "e2e-lm");
  await page.goto("/jobs?status=VERIFIED");
  await page.getByRole("link", { name: /E2E-/ }).first().click();
  await page.getByRole("button", { name: "Unlock (Lab Manager)" }).click();
  await expect(page.getByTestId("job-status")).toHaveText("Test Completed", { timeout: 15_000 });
  await expect(page.getByLabel("Job No.")).toBeEnabled();
});
