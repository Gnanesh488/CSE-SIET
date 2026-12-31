import { expect, test } from "@playwright/test";

test("populated demo supports mobile faculty and mentor walkthrough", async ({ page }) => {
  const password = process.env.SIET_TEST_DEMO_PASSWORD;
  test.skip(!password, "Use the isolated demo group in test:identity.");
  test.setTimeout(120000);
  page.setDefaultTimeout(30000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.getByRole("button", { name: "Faculty", exact: true }).click();
  await expect(page.getByLabel("User identifier")).toHaveValue("DEMO-FACULTY");
  await page.getByLabel("Password", { exact: true }).fill(password!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("LOCAL DEMO / FICTIONAL RECORDS")).toBeVisible({ timeout: 30000 });
  await page.goto("/app/campus?area=learning");
  const panel = page.getByRole("region", { name: "Assignment overview" });
  await expect(panel).toContainText("Data Structures practice");
  await expect(panel).toContainText("11 of 12 submitted");
  await page.goto("/app/attendance");
  await expect(page.getByRole("button", { name: "Mark all present", exact: true })).toBeEnabled();
  await page.goto("/app");
  await page.getByLabel("Role context").selectOption({ label: "Mentor · CSE" });
  await expect(page.locator(".card-value").first()).toHaveText("Mentor");
  expect((await page.request.get("/api/v1/attendance")).status()).toBe(403);
});
