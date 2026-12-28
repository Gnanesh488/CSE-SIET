import { test, expect } from "@playwright/test";
test("anonymous visitor cannot access the workspace", async ({ page, request }) => {
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  expect((await request.get("/api/v1/auth/session")).status()).toBe(401);
});
test("login page fits a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
test("faculty can sign in, switch assigned roles and sign out", async ({ page }) => {
  const password = process.env.SIET_TEST_FACULTY_PASSWORD;
  test.skip(!password, "Set the generated synthetic faculty password.");
  await page.goto("/login");
  await page.getByLabel("User identifier").fill("DEMO-FACULTY");
  await page.getByLabel("Password", { exact: true }).fill(password!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByRole("heading",{name:"Welcome, Synthetic faculty"})).toBeVisible();
  await page.getByLabel("Role context").selectOption({label:"Mentor · CSE"});
  await expect(page.getByLabel("Role context")).toHaveValue(/.+/);
  await expect(page.locator(".card-value").first()).toHaveText("Mentor");
  await page.getByRole("button",{name:"Sign out"}).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login$/);
});
