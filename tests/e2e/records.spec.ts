import sharp from "sharp";
import { test, expect, type Page } from "@playwright/test";
import { TOTP, Secret } from "otpauth";
import ExcelJS from "exceljs";
import { fields } from "../../src/shared/records";
const api = "/api/v1/records";
const origin = "http://127.0.0.1:3000";
test("HOD imports a workbook, office proposes promotion, student reviews own history and updates private details", async ({
  browser,
  page,
}) => {
  test.setTimeout(150000);
  test.skip(
    !process.env.SIET_TEST_HOD_PASSWORD,
    "Disposable credentials required",
  );
  const office = await browser.newPage(),
    student = await browser.newPage({ viewport: { width: 375, height: 820 } });
  async function visit(p: Page, role: string) {
    p.setDefaultTimeout(16000);
    const res = await p.request.post("/api/v1/auth/login", {
      headers: { origin },
      data: {
        identifier: "DEMO-" + role,
        password: process.env["SIET_TEST_" + role + "_PASSWORD"],
        code:
          role === "HOD"
            ? new TOTP({
                secret: Secret.fromBase32(process.env.SIET_TEST_HOD_TOTP!),
              }).generate()
            : undefined,
      },
    });
    expect(res.status()).toBe(200);
    await p.goto("/app");
    await p
      .getByRole("link", {
        name: role === "STUDENT" ? "My record" : "Records directory",
      })
      .click();
    await expect(
      p.getByRole("heading", {
        name: role === "STUDENT" ? "My record" : "Records directory",
      }),
    ).toBeVisible({ timeout: 30000 });
  }
  await visit(page, "HOD");
  const response = await page.request.get(api + "?template=student", {
    timeout: 30000,
  });
  expect(response.status()).toBe(200);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(
    (await response.body()) as unknown as Parameters<typeof book.xlsx.load>[0],
  );
  const row = [
    "DEMO-STUDENT",
    "Synthetic student",
    "TEST-100",
    "2024",
    "2024-28",
    "Synthetic",
    "3",
    "A",
    "regular",
    "active",
    "",
  ];
  book.worksheets[0].getRow(2).values = row;
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.getByLabel("Choose XLSX or CSV").setInputFiles({
    name: "students.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from(await book.xlsx.writeBuffer()),
  });
  await page.getByRole("button", { name: /Confirm import/ }).click();
  await page.getByRole("button", { name: "Synthetic student" }).click();
  await page.getByText("Link verified account").click();
  await page.getByLabel("Reason").fill("Verified synthetic identity");
  await page.getByRole("button", { name: "Link account" }).click();
  await expect(page.getByText("Account linked")).toBeVisible();
  await visit(office, "OFFICE");
  await office.getByRole("button", { name: "Synthetic student" }).click();
  await office.getByRole("button", { name: "Propose change" }).click();
  await office.locator('select[name="semester"]').selectOption("4");
  await office.locator('input[name="section"]').fill("B");
  await office.getByLabel("Reason").fill("Verified eligibility");
  await office.getByRole("button", { name: "Submit for review" }).click();
  await expect(office.getByText("Pending review")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Synthetic student" }).click();
  await page.getByLabel("Reason").fill("Checked semester progression");
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByText("Change saved.", { exact: true })).toBeVisible();
  await visit(student, "STUDENT");
  await expect(
    student
      .locator("section")
      .filter({
        has: student.getByRole("heading", { name: "Academic details" }),
      })
      .locator('dt:text-is("Semester") + dd'),
  ).toHaveText("4");
  await student.getByText(/^Imported ·/).click();
  await expect(
    student.locator('details[open] dt:text-is("Semester") + dd'),
  ).toHaveText("3");
  const pic = await sharp({
    create: { width: 24, height: 24, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  await student
    .getByLabel(/Profile photo/)
    .setInputFiles({ name: "sample.png", mimeType: "image/png", buffer: pic });
  await expect(student.getByAltText("My profile")).toBeVisible();
  await student.getByRole("button", { name: "Edit private details" }).click();
  await student.getByLabel(/Personal email/).fill("owner@example.invalid");
  await student.getByRole("button", { name: "Save private details" }).click();
  await expect(student.getByText("owner@example.invalid")).toBeVisible();
  expect(
    await student.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(await (await page.request.get(api)).text()).not.toContain(
    "owner@example.invalid",
  );
  expect((await student.request.get(api + "?template=faculty")).status()).toBe(
    403,
  );
  expect(
    (
      await student.request.post(api, {
        headers: { origin },
        data: { action: "create" },
      })
    ).status(),
  ).toBe(403);
  await page.getByRole("button", { name: "Back to directory" }).click();
  await page
    .getByRole("button", { name: "Faculty", exact: false })
    .first()
    .click();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  const csv =
    fields.faculty.map((c) => c.label).join(",") +
    "\nFAC-1,Test faculty,Lecturer,MTech,Computing,2,2022-09-01,active,Full time";
  await page.getByLabel("Choose XLSX or CSV").setInputFiles({
    name: "staff.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await page.getByRole("button", { name: /Confirm import/ }).click();
  await expect(
    page.getByRole("button", { name: "Test faculty" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.locator("summary").first().click();
  await page.getByLabel("Reason").fill("Reverse test batch");
  await page.getByRole("button", { name: "Roll back batch" }).click();
  await expect(page.getByText(/Batch rolled back/)).toBeVisible();
  await student.close();
  await office.close();
});
