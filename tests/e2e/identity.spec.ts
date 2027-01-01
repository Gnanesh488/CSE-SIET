import { test, expect } from "@playwright/test";
import { Secret, TOTP } from "otpauth";
import { randomUUID, randomBytes } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
const origin = "http://127.0.0.1:3000";
test("administrator onboarding, forced password change and recovery", async ({
  page,
  request,
}) => {
  const key = process.env.SIET_TEST_ADMIN_TOTP,
    password = process.env.SIET_TEST_ADMIN_PASSWORD;
  test.skip(!key || !password, "Requires disposable synthetic admin fixtures.");
  test.setTimeout(90000);
  const identifier = "DEMO-" + randomUUID().slice(0, 8).toUpperCase();
  const message = (kind: string) => {
    const path = "data/private/outbox";
    const item = readdirSync(path)
      .filter((p) => p.endsWith(".json"))
      .map((p) => JSON.parse(readFileSync(join(path, p), "utf8")))
      .find((m) => m.identifier === identifier && m.kind === kind);
    if (!item) throw Error("Missing private development message");
    return item.value as string;
  };
  await page.goto("/login");
  await page.getByLabel("User identifier").fill("DEMO-ADMIN");
  await page.getByLabel("Password", { exact: true }).fill(password!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("Authenticator code")).toBeVisible();
  expect((await page.request.get("/api/v1/accounts")).status()).toBe(403);
  await page
    .getByLabel("Authenticator code")
    .fill(new TOTP({ secret: Secret.fromBase32(key!) }).generate());
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("button", { name: "Open directory" }).click();
  await page.getByLabel("Identifier", { exact: true }).fill(identifier);
  await page.getByLabel("Display name").fill("Synthetic entrant");
  await page.getByLabel("Reason").fill("Test admission");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText(/Change recorded/)).toBeVisible();
  await page.getByLabel("Find by name or identifier").fill("demo-faculty");
  await page.getByRole("button", { name: "Search directory" }).click();
  await expect(page.getByText("1 matching account · Page 1 of 1")).toBeVisible();
  await expect(page.getByLabel("Account", {exact:true}).locator("option")).toHaveCount(2);
  await page.getByLabel("Account", {exact:true}).selectOption("DEMO-FACULTY");
  await page.getByRole("combobox",{name:"Role",exact:true}).selectOption("coordinator");
  const responsibility = page.getByRole("combobox",{name:"Responsibility",exact:true});
  await expect(responsibility.locator('option[value="exams:manage"]')).toHaveCount(1);
  await expect(responsibility.locator('option[value="budget:manage"]')).toHaveCount(0);
  await page.getByRole("combobox",{name:"Role",exact:true}).selectOption("office");
  await expect(responsibility.locator('option[value="budget:manage"]')).toHaveCount(1);
  await expect(responsibility.locator('option[value="exams:manage"]')).toHaveCount(0);
  await page.getByRole("button",{name:"Account and role"}).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByLabel("User identifier").fill(identifier);
  await page.getByLabel("Password", { exact: true }).fill(message("temporary"));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const replacement = page.getByLabel(/New password/);
  await replacement.fill(randomBytes(24).toString("hex"));
  const submitted = page.waitForResponse(
    (res) =>
      res.url().endsWith("/api/v1/auth/login") &&
      res.request().method() === "POST",
    { timeout: 15000 },
  );
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  expect((await submitted).status()).toBe(200);
  await expect(page).toHaveURL(/\/app$/, { timeout: 15000 });
  await expect(page.getByText(/Synthetic entrant/)).toBeVisible();
  expect((await page.request.get("/api/v1/accounts")).status()).toBe(403);
  const recover = (id: string) =>
    request.post("/api/v1/auth/recovery/request", {
      headers: { origin },
      data: { identifier: id },
    });
  const [unknown, known] = await Promise.all([
    recover("NO-SUCH-ACCOUNT"),
    recover(identifier),
  ]);
  expect(known.status()).toBe(202);
  expect(await known.json()).toEqual(await unknown.json());
  const data = {
    identifier,
    token: message("recovery"),
    password: randomBytes(24).toString("hex"),
  };
  const complete = () =>
    request.post("/api/v1/auth/recovery/complete", {
      headers: { origin },
      data,
    });
  expect((await complete()).status()).toBe(200);
  expect((await complete()).status()).toBe(400);
  expect((await page.request.get("/api/v1/auth/session")).status()).toBe(401);
});
