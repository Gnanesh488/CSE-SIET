import { test, expect, type Page } from "@playwright/test";
import { Secret, TOTP } from "otpauth";
test("academic approval, pinned batches and restricted first-year transfer", async ({
  browser,
  page,
}) => {
  test.skip(
    !process.env.SIET_TEST_REVIEWER_PASSWORD,
    "Disposable fixtures required",
  );
  test.setTimeout(180000);
  const origin = "http://127.0.0.1:3000";
  const hod = await browser.newPage(),
    fy = await browser.newPage({ viewport: { width: 375, height: 830 } }),
    student = await browser.newPage();
  async function login(p: Page, role: string) {
    p.setDefaultTimeout(25000);
    const r = await p.request.post("/api/v1/auth/login", {
      headers: { origin },
      data: {
        identifier: "DEMO-" + role,
        password: process.env["SIET_TEST_" + role + "_PASSWORD"],
        code:
          role === "REVIEWER"
            ? new TOTP({
                secret: Secret.fromBase32(process.env.SIET_TEST_REVIEWER_TOTP!),
              }).generate()
            : undefined,
      },
    });
    expect(r.status()).toBe(200);
    await p.goto("/app");
    await p
      .getByRole("link", {
        name:
          role === "FIRSTYEAR" ? "First-year handovers" : "Academic structure",
      })
      .click();
    await expect(p.locator("h1")).toHaveText(
      role === "FIRSTYEAR" ? "First-year handovers" : "Academic structure",
      { timeout: 30000 },
    );
  }
  const click = (p: Page, name: string) =>
    p.getByRole("button", { name, exact: true }).click();
  async function propose(p: Page, kind: string) {
    if (p !== fy) {
      await p.reload();
      await click(p, kind);
    }
    await click(p, "New proposal");
    await click(p, "Fill example");
    if (kind === "Admission batch")
      await p.getByLabel("Approved scheme version").selectOption({ index: 1 });
    await click(p, "Submit for review");
    await expect(
      p.getByText("Submitted for independent review."),
    ).toBeVisible();
  }
  async function approve(kind: string, code: string) {
    await hod.reload();
    await click(hod, kind);
    await hod
      .getByRole("button", { name: new RegExp(code + " .*pending", "i") })
      .click();
    await hod.getByLabel("Decision reason").fill("Checked practice data");
    await click(hod, "Approve");
    await expect(hod.getByText("Approved and recorded.")).toBeVisible();
  }
  await login(page, "COORDINATOR");
  await propose(page, "Academic year");
  await login(hod, "REVIEWER");
  await approve("Academic year", "2026-27");
  await propose(page, "VTU scheme");
  await approve("VTU scheme", "TEST-24");
  await propose(page, "Admission batch");
  await approve("Admission batch", "TEST-2024");
  await login(fy, "FIRSTYEAR");
  expect((await fy.request.get("/api/v1/records")).status()).toBe(403);
  await propose(fy, "First-year handover");
  expect(
    await fy.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
  await approve("First-year handover", "TEST-001");
  expect((await hod.request.get("/api/v1/records")).status()).toBe(200);
  expect(await (await hod.request.get("/api/v1/records")).text()).toContain(
    "TEST-001",
  );
  await login(student, "STUDENT");
  await expect(
    student.getByRole("button", { name: "New proposal" }),
  ).toHaveCount(0);
  expect(
    await (await student.request.get("/api/v1/academics")).text(),
  ).not.toContain("TEST-001");
  expect(
    (
      await student.request.post("/api/v1/academics", {
        headers: { origin },
        data: { action: "approve" },
      })
    ).status(),
  ).toBe(403);
  await hod.close();
  await student.close();
  await fy.close();
});
