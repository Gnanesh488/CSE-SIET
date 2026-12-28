import { test, expect, type Page } from "@playwright/test";
import { Secret, TOTP } from "otpauth";
import { example } from "../../src/shared/academics";
test("planner prepares subjects, independent HOD publishes, linked accounts see scoped roster", async ({
  page,
  browser,
}) => {
  test.skip(
    !process.env.SIET_TEST_PLANNER_PASSWORD,
    "Use disposable credentials",
  );
  test.setTimeout(210000);
  const origin = "http://127.0.0.1:3000";
  const hod = await browser.newPage(),
    coord = await browser.newPage(),
    student = await browser.newPage({ viewport: { width: 375, height: 780 } }),
    faculty = await browser.newPage();
  async function login(p: Page, role: string) {
    p.setDefaultTimeout(30000);
    const r = await p.request.post("/api/v1/auth/login", {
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
    expect(r.status()).toBe(200);
    const csrf = (await r.json()).csrf;
    return async (path: string, data: Record<string, unknown>) => {
      const resp = await p.request.post("/api/v1/" + path, {
        headers: { origin, "x-csrf-token": csrf },
        data,
      });
      expect(resp.status()).toBe(200);
      return resp.json();
    };
  }
  const review = await login(hod, "HOD"),
    draft = await login(coord, "COORDINATOR");
  const day = (offset: number) =>
    new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  const calendar = {
    code: "PRACTICE",
    start: day(-100),
    oddStart: day(-90),
    oddEnd: day(20),
    evenStart: day(23),
    evenEnd: day(130),
    end: day(150),
    week: "Mon,Tue,Wed,Thu,Fri",
    holidays: "",
    extra: "",
  };
  let revision = 0;
  async function publish(kind: string, data: Record<string, string>) {
    const submitted = await draft("academics", {
      action: "submit",
      kind,
      data,
      revision: revision++,
    });
    const id = submitted.entries.at(-1).id;
    await review("academics", {
      action: "approve",
      id,
      revision: revision++,
      reason: "Verified synthetic rules",
    });
    return id;
  }
  await publish("year", calendar);
  const scheme = await publish("scheme", example.scheme);
  await publish("batch", { ...example.batch, scheme });
  for (const [kind, data] of Object.entries({
    faculty: {
      identifier: "DEMO-FACULTY",
      name: "Synthetic faculty",
      designation: "Lecturer",
      qualifications: "MTech",
      specialization: "Computing",
      experience: "4",
      joined: "2020-01-01",
      status: "active",
    },
    student: {
      identifier: "DEMO-STUDENT",
      name: "Synthetic student",
      admission: "S-1",
      year: "2024",
      batch: "TEST-2024",
      scheme: "TEST-24",
      semester: "3",
      section: "A",
      entry: "regular",
      status: "active",
      mentor: "",
    },
  })) {
    const v = await review("records", { action: "create", kind, data });
    const p = v.people.find((r: { kind: string }) => r.kind === kind);
    await review("records", {
      action: "link",
      id: p.id,
      revision: p.revision,
      reason: "Checked synthetic account",
    });
  }
  const click = async (p: Page, name: string | RegExp) =>
    p.getByRole("button", { name, exact: typeof name === "string" }).click();
  const open = async (p: Page) => {
    await p.goto("/app");
    await p.getByRole("link", { name: "Subjects and teaching" }).click();
    await expect(p.locator("h1")).toHaveText("Subjects and teaching", {
      timeout: 30000,
    });
  };
  async function approve() {
    await hod.goto("/app/courses");
    await click(hod, /Review/);
    const card = hod.locator("article").first();
    await card.locator("summary").click();
    await card.getByLabel("Decision reason").fill("Verified test evidence");
    await click(hod, "Approve");
    await expect(hod.getByText("Approved and published.")).toBeVisible();
    await page.reload();
  }
  await login(page, "PLANNER");
  await open(page);
  await click(page, "New subject");
  await click(page, "Fill example");
  await page.getByLabel("Approved scheme").selectOption({ index: 1 });
  async function send(name: string) {
    await page
      .getByLabel("Reason or verification reference")
      .fill("Practice only");
    await click(page, name);
    await expect(page.getByText("Submitted for HOD review.")).toBeVisible();
    await approve();
  }
  await send("Submit subject proposal");
  await click(page, "Allocate faculty");
  await page.getByLabel("Academic year").selectOption({ index: 1 });
  await page.getByLabel("Admission batch").selectOption({ index: 1 });
  await page.getByLabel("A", { exact: true }).check();
  const lecturers = page.getByRole("combobox", {
    name: "Faculty",
    exact: true,
  });
  await expect(lecturers).toHaveCount(2);
  for (const select of await lecturers.all())
    await select.selectOption({ index: 1 });
  await page.getByLabel("Lab batch").last().fill("G1");
  await send("Submit allocation");
  await click(page, "Classes");
  await click(page, "Enrol students");
  await page.getByLabel(/DEMO-STUDENT/).check();
  await send("Submit enrolment");
  await login(student, "STUDENT");
  await open(student);
  await click(student, "Classes");
  await expect(student.getByText(/Lab G1/)).toBeVisible();
  expect(
    await student.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(
    (
      await student.request.post("/api/v1/courses", {
        headers: { origin },
        data: { action: "approve" },
      })
    ).status(),
  ).toBe(403);
  await login(faculty, "FACULTY");
  await open(faculty);
  await click(faculty, "Classes");
  await faculty.locator("summary").click();
  await expect(faculty.getByText(/DEMO-STUDENT/)).toBeVisible();
  await click(faculty, "Workload");
  await expect(
    faculty.getByRole("cell", { name: "5", exact: true }),
  ).toBeVisible();
  for (const p of [hod, coord, student, faculty]) await p.close();
});
