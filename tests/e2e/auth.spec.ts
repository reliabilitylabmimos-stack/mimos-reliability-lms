import { expect, test } from "@playwright/test";

const TEMP = "TempPass123x";

async function login(page: import("@playwright/test").Page, username: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test.describe.configure({ mode: "serial" });

test("unauthenticated requests are rejected", async ({ page, request }) => {
  await page.goto("/equipment");
  await expect(page).toHaveURL(/\/login\?callbackUrl=%2Fequipment/);
  const api = await request.get("/api/anything", { maxRedirects: 0 });
  expect(api.status()).toBe(401);
  const admin = await request.get("/admin/users", { maxRedirects: 0 });
  expect(admin.status()).toBe(307);
  for (const path of ["/api/notifications", "/api/files/abc12345", "/api/upload", "/api/cron/calibration"])
    expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(401);
  for (const path of ["/notifications", "/admin/outbox", "/admin/notifications", "/equipment/abc12345"])
    expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(307);
  // The MIMOS logo is the only public file (shown on the login page)
  const logo = await request.get("/mimos-logo.png", { maxRedirects: 0 });
  expect(logo.status()).toBe(200);
  expect(logo.headers()["content-type"]).toContain("image/png");
  await page.goto("/login");
  await expect(page.getByRole("img", { name: "MIMOS" })).toBeVisible();
});

test("account locks after 5 failed attempts", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "runs once");
  for (let i = 1; i <= 4; i++) {
    await login(page, "e2e-lock", "wrong-password-1");
    await expect(page.getByText("Wrong username or password.")).toBeVisible();
  }
  await login(page, "e2e-lock", "wrong-password-1");
  await expect(page.getByText(/account is locked/)).toBeVisible();
  // even the right password is refused now
  await login(page, "e2e-lock", TEMP);
  await expect(page.getByText(/account is locked/)).toBeVisible();
});

test("first sign-in forces a password change, then the app opens", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "runs once");
  await login(page, "e2e-admin", TEMP);
  await expect(page).toHaveURL(/\/change-password/);
  // other pages are not reachable until the password is changed
  await page.goto("/equipment");
  await expect(page).toHaveURL(/\/change-password/);

  await page.getByLabel("Current (temporary) password").fill(TEMP);
  await page.getByLabel("New password", { exact: true }).fill("Bench2026Lab");
  await page.getByLabel("Repeat new password").fill("Bench2026Lab");
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByRole("heading", { name: /Welcome, e2e-admin/ })).toBeVisible();

  // Admin creates a user and receives a one-time temporary password
  await page.goto("/admin/users");
  const uname = `e2e-new-${Date.now() % 100000}`;
  await page.getByLabel("Username").fill(uname);
  await page.getByLabel("Full name").fill("New Technician");
  await page.getByRole("button", { name: "Create user" }).click();
  await expect(page.getByText(`User "${uname}" created.`)).toBeVisible();
});

test("equipment list shows calibration status badges (tablet layout too)", async ({ page }) => {
  await login(page, "e2e-admin", "Bench2026Lab");
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  await page.goto("/equipment");
  await expect(page.getByRole("cell", { name: "CL02", exact: true })).toBeVisible();
  await expect(page.getByText("Overdue").first()).toBeVisible();
});


test("signing out sticks even while the page is still loading in the background", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "runs once");
  for (const username of ["e2e-tech", "e2e-eng", "e2e-tech"]) {
    await page.goto("/login");
    await page.getByLabel("Username").fill(username);
    await page.getByLabel("Password").fill("TempPass123x");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/login"));
    await page.goto("/jobs"); // starts background prefetches and the bell poll
    await page.goto("/logout"); // immediately, while those may still be in flight
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/login");
    await expect(page.getByLabel("Username")).toBeVisible();
  }
});
