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
  test.setTimeout(280000);
  const origin = "http://127.0.0.1:3000";
  const hod = await browser.newPage(),
    coord = await browser.newPage(),
    student = await browser.newPage({ viewport: { width: 375, height: 780 } }),
    facultyContext = await browser.newContext({ baseURL: origin }),
    faculty = await facultyContext.newPage();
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
    week: "Mon,Tue,Wed,Thu,Fri,Sat,Sun",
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
  const scheme = await publish("scheme", { ...example.scheme, adjustment: "Separately approved adjustment" });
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
  const scheduler = await browser.newPage();
  const schedule = await login(scheduler, "SCHEDULER");
  await scheduler.goto("/app");
  await scheduler.getByRole("link", { name: "Timetable", exact: true }).click();
  await click(scheduler, "Planning");
  await scheduler.getByLabel("Teaching duty").selectOption({ index: 1 });
  await click(scheduler, "Add session");
  const tue = scheduler.locator(".tt-grid > div").nth(1);
  await scheduler
    .locator(".tt-chip")
    .first()
    .dragTo(tue.locator(".tt-drop").first());
  await expect(tue.locator(".tt-chip")).toHaveCount(1);
  await click(scheduler, "Suggest remaining sessions");
  await expect(
    scheduler.getByText("No conflicts or missing weekly hours found."),
  ).toBeVisible({ timeout: 20000 });
  await click(scheduler, "Save draft");
  await expect(scheduler.getByText("Draft saved.")).toBeVisible();
  const draftFile = await scheduler.request.get("/api/v1/timetable?xlsx=plan");
  expect(draftFile.status()).toBe(200);
  scheduler.once("dialog", (dialog) => dialog.accept());
  await scheduler.locator('input[type="file"]').setInputFiles({
    name: "schedule.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: await draftFile.body(),
  });
  await expect(scheduler.getByText(/Imported rows replace/)).toBeVisible({
    timeout: 15000,
  });
  await scheduler.getByLabel("Proposal note").fill("Practice schedule");
  await click(scheduler, "Submit for review");
  await expect(scheduler.getByText("Submitted for HOD review.")).toBeVisible();
  const pre = await student.request.get("/api/v1/timetable");
  expect((await pre.json()).lessons).toEqual([]);
  expect(
    (await student.request.get("/api/v1/timetable?xlsx=plan")).status(),
  ).toBe(403);
  await hod.goto("/app/timetable");
  await click(hod, "Planning");
  await hod.getByLabel("Decision reason").fill("Checked practice week");
  await click(hod, "Approve and publish");
  await expect(hod.getByText("Week published.")).toBeVisible();
  const updates = await (
    await student.request.get("/api/v1/timetable?updates=1")
  ).json();
  expect(updates).toHaveLength(1);
  await student.goto("/app/timetable");
  await expect(student.locator(".tt-lesson")).toHaveCount(4);
  expect(
    await student.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(
    (await faculty.request.get("/api/v1/timetable?xlsx=week")).status(),
  ).toBe(200);
  const live = await (await faculty.request.get("/api/v1/timetable")).json();
  expect(live.versions).toEqual([]);
  expect(live.lessons).toHaveLength(4);
  // Publish one period that has started on any test day, including Monday.
  const prior = await (await scheduler.request.get("/api/v1/timetable")).json();
  const todaySlot = {
    ...prior.plan.rows.find(
      (r: { start: string; end: string }) =>
        Number(r.end.slice(0, 2)) - Number(r.start.slice(0, 2)) === 1,
    ),
    date: prior.today,
    start: "00:00",
    end: "01:00",
  };
  const proposal = await schedule("timetable", {
    action: "submit",
    week: prior.week,
    revision: prior.revision,
    plan: {
      ...prior.plan,
      rows: [todaySlot],
      periods: "Mon,Tue,Wed,Thu,Fri,Sat,Sun 00:00-01:00",
    },
    note: "Offline test",
  });
  await review("timetable", {
    action: "publish",
    week: prior.week,
    revision: proposal.revision,
    reason: "Test the register",
    acceptShortfall: true,
  });
  await faculty.goto("/app");
  await faculty.getByRole("link", { name: "Attendance", exact: true }).click();
  await expect(faculty.getByText("Mark all present")).toBeVisible({
    timeout: 30000,
  });
  await expect(
    faculty.getByRole("button", { name: "Refresh and sync" }),
  ).toBeEnabled({ timeout: 30000 });
  await faculty.getByText("Prepare for offline use", { exact: true }).click();
  const passphrase = "Temporary offline " + crypto.randomUUID();
  await faculty.getByLabel(/Offline passphrase/).fill(passphrase);
  await click(faculty, "Save offline roster");
  await expect(faculty.getByText(/Offline register ready/)).toBeVisible({ timeout: 30000 });
  await faculty.context().setOffline(true);
  // Exercise the warm-page queue and discard before testing a new offline page.
  await click(faculty, "Mark all present");
  await click(faculty, "Queue for sync");
  await expect(faculty.getByText("Waiting to sync")).toBeVisible();
  faculty.once("dialog", dialog => dialog.accept());
  await click(faculty, "Discard local copy");
  await expect(faculty.getByText("Waiting to sync")).toHaveCount(0);
  const offlinePage = await faculty.context().newPage();
  await offlinePage.goto(origin + "/offline-attendance/index.html");
  await offlinePage.getByLabel("Offline passphrase").fill("Wrong passphrase");
  await click(offlinePage, "Unlock register");
  await expect(offlinePage.getByRole("status")).toContainText("Cannot unlock");
  await expect(offlinePage.locator("fieldset")).toHaveCount(0);
  await offlinePage.getByLabel("Offline passphrase").fill(passphrase);
  await click(offlinePage, "Unlock register");
  const staleTab = await faculty.context().newPage();
  await staleTab.goto(origin + "/offline-attendance/index.html");
  await staleTab.getByLabel("Offline passphrase").fill(passphrase);
  await click(staleTab, "Unlock register");
  await expect(staleTab.getByText("Weekly timetable")).toBeVisible();
  await click(offlinePage, "Mark all present");
  await expect(offlinePage.getByText("Weekly timetable")).toBeVisible();
  await offlinePage.getByLabel("Hours taught").fill("1");
  await offlinePage.getByLabel("Topics taught").fill("Synthetic offline topic");
  // Let autosave finish without pressing Save draft. A stale second tab cannot overwrite it.
  await expect(offlinePage.getByRole("status")).toContainText("Draft saved");
  await staleTab.locator("fieldset select").first().selectOption("A");
  await expect(staleTab.getByRole("status")).toContainText("Register changed");
  await staleTab.close();
  await offlinePage.reload();
  await expect(offlinePage.locator("fieldset")).toHaveCount(0);
  await offlinePage.getByLabel("Offline passphrase").fill(passphrase);
  await click(offlinePage, "Unlock register");
  await expect(offlinePage.locator("fieldset select").first()).toHaveValue("P");
  await expect(offlinePage.getByLabel("Topics taught")).toHaveValue("Synthetic offline topic");
  await click(offlinePage, "Queue attendance");
  await expect(offlinePage.getByRole("status")).toContainText("Attendance queued");
  await offlinePage.getByLabel("Offline passphrase").fill(passphrase);
  await click(offlinePage, "Unlock register");
  await expect(offlinePage.locator("#timing")).toContainText("Queued on this device");
  await expect(offlinePage.getByRole("button", {name:"Queue attendance"})).toBeHidden();
  await offlinePage.reload();
  await expect(offlinePage.locator("#pending")).toContainText("1 local attendance item");
  await offlinePage.close();
  expect(
    (await (await student.request.get("/api/v1/attendance")).json()).sheets[0]
      .history,
  ).toHaveLength(0);
  const sealed = await faculty.evaluate(
    async () =>
      new Promise<boolean>((resolve, reject) => {
        const db = indexedDB.open("siet-attendance-v1");
        db.onerror = () => reject(db.error);
        db.onsuccess = () => {
          const query = db.result
            .transaction("queue")
            .objectStore("queue")
            .getAll();
          query.onsuccess = () => {
            const r = query.result[0];
            resolve(
              query.result.length === 1 &&
                r.cipher instanceof ArrayBuffer &&
                r.cipher.byteLength > 32 &&
                Object.keys(r).sort().join(",") === "cipher,expires,id,iv",
            );
            db.result.close();
          };
        };
      }),
  );
  expect(sealed).toBe(true);
  // Lose only the acknowledgement. A manual retry must reuse the operation key.
  let lost = false;
  await faculty.route("**/api/v1/attendance", async (route) => {
    if (!lost && route.request().method() === "POST") {
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      lost = true;
      return route.abort("failed");
    }
    return route.continue();
  });
  await faculty.context().setOffline(false);
  await expect(faculty.getByText(/Sync unavailable/)).toBeVisible({
    timeout: 20000,
  });
  await click(faculty, "Refresh and sync");

  await expect(faculty.getByText("Recorded present")).toBeVisible({
    timeout: 20000,
  });
  await expect(faculty.getByText("Waiting to sync")).toHaveCount(0);
  await expect(faculty.getByText("Revision history · 1")).toBeVisible();
  const optIn = faculty.locator("input[name=correction]");
  if (!(await optIn.isVisible()))
    await faculty.getByText("Prepare for offline use", { exact: true }).click();
  await optIn.check();
  await faculty.getByLabel(/Offline passphrase/).fill(passphrase);
  faculty.once("dialog", d => d.accept());
  await click(faculty, "Save offline roster");
  await expect(faculty.getByText(/Offline register ready/)).toBeVisible({timeout:30000});
  await faculty.context().setOffline(true);
  const correction = await faculty.context().newPage();
  await correction.goto(origin + "/offline-attendance/index.html");
  await correction.getByLabel("Offline passphrase").fill(passphrase);
  await click(correction, "Unlock register");
  await expect(correction.locator("fieldset select").first()).toHaveValue("");
  await correction.locator("fieldset select").first().selectOption("A");
  await correction.getByLabel("Reason for correction").fill("Practice correction");
  await click(correction, "Transfer correction for review");
  await expect(correction.getByRole("status")).toContainText("Draft transferred");
  await correction.close();
  await faculty.context().setOffline(false);
  await expect(faculty.getByText("Needs review",{exact:true})).toBeVisible({timeout:20000});
  await click(faculty,"Review draft");
  await expect(faculty.getByLabel("Reason for change")).toHaveValue("Practice correction");
  faculty.once("dialog",d=>d.accept());
  await click(faculty,"Discard local copy");
  await expect(faculty.getByText("Needs review",{exact:true})).toHaveCount(0);
  const notes = await faculty.context().newPage();
  await notes.goto(origin + "/app/campus?area=diary");
  await expect(notes.getByText("Synthetic offline topic")).toBeVisible();
  notes.once("dialog", d => d.accept());
  await click(notes, "Discard diary draft");
  await expect(notes.getByText("Synthetic offline topic")).toHaveCount(0);
  await notes.close();
  await student.goto("/app/attendance");
  await expect(student.getByText("100.00%", { exact: true })).toBeVisible();
  await expect(student.getByText(/Adjusted 100\.00%/)).toBeVisible();
  expect(
    await student.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await click(student, "Register");
  await click(student, / absent$/);
  await student.getByLabel("Reason for change").fill("Absent in practice");
  await click(student, "Request HOD review");
  await expect(student.getByText("Request updated.")).toBeVisible();
  await hod.goto("/app/attendance");
  await click(hod, "Requests");
  await hod.getByLabel("Decision reason").fill("Checked the register");
  await click(hod, "Approve correction");
  await expect(hod.getByText("Request updated.")).toBeVisible();
  await student.reload();
  await expect(student.getByText("0.00%", { exact: true })).toBeVisible();
  expect(
    (await student.request.get("/api/v1/attendance?xlsx=1")).status(),
  ).toBe(200);
  expect((await scheduler.request.get("/api/v1/attendance")).status()).toBe(
    403,
  );
  await hod.goto("/app/assessments");
  await hod.locator(".ia-fields").first().getByLabel("Type").selectOption("Assignment");
  await click(hod, "Save assessment plan");
  await expect(hod.getByText("Assessment plan saved.")).toBeVisible();
  await faculty.goto("/app/campus?area=learning");
  await click(faculty, "Create assignment");
  const work = faculty.getByRole("dialog");
  await work.getByLabel("Audience").selectOption("*");
  await work.getByLabel("Title", { exact: true }).fill("Queues exercise");
  await work.getByLabel("Submission", { exact: true }).selectOption("Individual");
  await work.getByLabel(/Instructions · optional/).fill("Describe a queue");
  await work.getByLabel("Evaluation rubric").fill("Accuracy");
  await work.getByLabel("Maximum marks").fill("50");
  await work.getByLabel("Sync verified scores to IA").selectOption("0");
  await work.getByLabel("Deadline in IST").fill(day(2) + "T17:00");
  await click(faculty, "Confirm and save");
  const panel = (p: Page) => p.getByRole("region", { name: "Assignment overview" });
  await expect(panel(faculty)).toContainText("Queues exercise");
  await student.goto("/app/campus?area=learning");
  await click(student, /To submit 1/);
  await click(student, "Start submission");
  await student.getByRole("dialog").getByLabel("Your submission").fill("First in, first out");
  await click(student, "Confirm and save");
  await expect(panel(student)).toContainText("No assignments match");
  await click(student, /Submitted 1/);
  await expect(panel(student)).toContainText("Awaiting evaluation");
  await faculty.goto("/app");
  await faculty.getByRole("link", { name: "Internal assessments" }).click();
  const mark = faculty.getByPlaceholder("Unmarked");
  await mark.fill("40");
  await click(faculty, "Save draft");
  await expect(faculty.getByText("Draft saved.")).toBeVisible();
  const before = await (
    await student.request.get("/api/v1/assessments")
  ).json();
  expect(JSON.stringify(before)).not.toContain('"draft"');
  expect(Object.values(before.courses[0].components[0].rows)[0]).toMatchObject({
    history: [],
  });
  for (const [i, score] of ["40", "30", "20"].entries()) {
    if (i)
      await faculty
        .getByRole("combobox", { name: "Assessment", exact: true })
        .selectOption(String(i));
    await mark.fill(score);
    await faculty
      .getByLabel("Submission or correction reason")
      .fill("Checked paper");
    await faculty.getByLabel("I verified the changed marks").check();
    await click(faculty, "Submit marks");
    await expect(
      faculty.getByText("Provisional marks submitted."),
    ).toBeVisible();
    await expect(
      faculty.getByLabel("I verified the changed marks"),
    ).not.toBeChecked();
  }
  await student.goto("/app/assessments");
  await expect(student.getByText("31.00", { exact: true })).toBeVisible();
  expect(
    await student.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await hod.reload();
  await hod.getByLabel("Review reason").fill("Independent verification");
  await click(hod, "Approve and lock");
  await expect(hod.getByText("Marks locked.")).toBeVisible();
  await hod.getByLabel("Review reason").fill("Authorized release");
  await click(hod, "Publish marks");
  await expect(hod.getByText("Marks published.")).toBeVisible();
  await student.reload();
  await click(student, "Marks register");
  await student.getByLabel("Student record").selectOption({ index: 1 });
  await student.getByLabel("Requested mark").fill("45");
  await student.getByLabel("Discrepancy reason").fill("Correct total on paper");
  await click(student, "Send for review");
  await expect(student.getByText("Correction requested.")).toBeVisible();
  await hod.reload();
  await hod.getByLabel("Decision reason").fill("Recalculated total");
  await click(hod, "Approve change");
  await expect(hod.getByText("Correction approved.")).toBeVisible();
  await student.reload();
  await expect(student.getByText("33.00", { exact: true })).toBeVisible();
  expect(
    (await student.request.get("/api/v1/assessments?xlsx=1")).status(),
  ).toBe(200);
  expect((await scheduler.request.get("/api/v1/assessments")).status()).toBe(
    403,
  );
  // P2 reuses the same course, active duty and mobile student.
  await faculty.goto("/app/campus?area=learning");
  await click(faculty, "Review IA feedback");
  await work.getByLabel("Student and current IA mark").selectOption({ index: 1 });
  await work.getByLabel("Feedback and review notes").fill("Checked the revised queue example");
  await click(faculty, "Confirm and save");
  await expect(panel(faculty)).toContainText("Evaluated");
  await faculty.getByRole("button", { name: "Publish material" }).click();
  const modal = faculty.getByRole("dialog");
  await modal.getByLabel("Audience").selectOption({ index: 1 });
  await modal
    .getByRole("combobox", { name: "Type", exact: true })
    .selectOption("Notes");
  await modal.getByLabel("Module").fill("Module 1");
  await modal.getByLabel("Title").fill("Stacks workbook");
  await modal
    .getByLabel("Instructions or content")
    .fill("Review the worked examples");
  await modal.getByLabel("Allow reuse").selectOption("Author");
  await modal.getByLabel("Attachments").setInputFiles({
    name: "demo.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Synthetic material"),
  });
  await modal.getByRole("button", { name: "Confirm and save" }).click();
  await expect(
    faculty.getByText("Stacks workbook", { exact: true }),
  ).toBeVisible();
  await student.goto("/app/campus?area=learning");
  await expect(panel(student)).toContainText("45 / 50 · Published");
  await click(student, "Show records");
  await expect(student.getByText("Checked the revised queue example", { exact: true })).toBeVisible();
  await click(student, "Clear search");
  await expect(
    student.getByText("Stacks workbook", { exact: true }),
  ).toBeVisible();
  await expect(
    student.getByRole("button", { name: "Publish material" }),
  ).toHaveCount(0);
  const [download] = await Promise.all([
    student.waitForEvent("download"),
    student.getByRole("button", { name: "demo.txt" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("demo.txt");
  expect(
    await student.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await student.getByRole("button", { name: "Leave & OD" }).click();
  await student.getByRole("button", { name: "Apply for leave or OD" }).click();
  const leave = student.getByRole("dialog");
  await leave.getByLabel("Category").selectOption("On duty");
  await leave
    .getByLabel("Reason or verification reference")
    .fill("Synthetic event");
  await leave.getByRole("button", { name: "Confirm and save" }).click();
  await expect(
    student.getByText("Synthetic event", { exact: true }),
  ).toBeVisible();
  await hod.goto("/app/campus?area=leave");
  await hod.getByRole("button", { name: "Decide application" }).click();
  await hod.getByRole("dialog").getByLabel("Decision").selectOption("Approve");
  await hod
    .getByRole("dialog")
    .getByLabel("Reason or verification reference")
    .fill("Reviewed event");
  await hod
    .getByRole("dialog")
    .getByRole("button", { name: "Confirm and save" })
    .click();
  await expect(hod.getByText("Reviewed event", { exact: true })).toBeVisible();
  await student.getByRole("button", { name: "Refresh" }).click();
  await expect(
    student.getByText("Reviewed event", { exact: true }),
  ).toBeVisible();
  const [report] = await Promise.all([
    student.waitForEvent("download"),
    student.getByRole("button", { name: "Excel · all" }).click(),
  ]);
  expect(report.suggestedFilename()).toBe("leave.xlsx");
  expect(
    (await student.request.get("/api/v1/campus?area=leave")).status(),
  ).toBe(403);
  // One absent period is credited and later withdrawn, without editing actuals.
  await faculty.goto("/app/campus?area=leave");
  await expect(faculty.getByText("Synthetic event", { exact: true })).toHaveCount(0);
  await click(faculty, /Request attendance credit/);
  await modal.getByRole("checkbox").check();
  await modal.getByLabel(/Verification reference without/).fill("OD register 14");
  await click(faculty, "Confirm and save");
  await expect(faculty.getByText("Awaiting HOD", { exact: true })).toBeVisible();
  await hod.getByRole("link", { name: "Open pending attendance requests" }).click();
  await expect(hod.getByLabel("Request status")).toHaveValue("Pending");
  await hod.getByLabel("Request type").selectOption("Leave / OD");
  await expect(hod.getByText(/Absent → Credited/)).toBeVisible();
  await hod.getByLabel("Decision reason").fill("Reviewed period");
  await click(hod, "Approve adjustment");
  await expect(hod.getByText("Request updated.")).toBeVisible();
  await hod.getByLabel("Request status").selectOption("Approved");
  await expect(hod.getByText(/Absent → Credited/)).toBeVisible();
  await click(student, "Refresh");
  await expect(student.getByText("Linked credit", { exact: true })).toBeVisible();
  await click(student, "Request cancellation");
  await leave.getByLabel("Reason or verification reference").fill("Event cancelled");
  await click(student, "Confirm and save");
  await expect(student.getByText(/Request cancellation · Saved/)).toBeVisible();
  await hod.goto("/app/campus?area=leave");
  await click(hod, /Review cancellation.*Withdraw 1 linked/);
  await hod.getByRole("dialog").getByLabel("Decision").selectOption("Approve");
  await hod.getByRole("dialog").getByLabel("Reason or verification reference").fill("Confirmed cancellation");
  await click(hod, "Confirm and save");
  await expect(hod.getByText("Cancelled", { exact: true })).toBeVisible();
  const revised = (await (await student.request.get("/api/v1/attendance")).json()).sheets[0].history;
  expect(Object.values(revised.at(-2).adjusted)).toEqual(["P"]);
  expect(Object.values(revised.at(-1).marks)).toEqual(["A"]);
  expect(revised.at(-1).adjusted).toBeUndefined();
  // The anonymous reference never appears in the URL or a reviewer download.
  await student.getByRole("button", { name: "Grievances & surveys" }).click();
  await student.getByRole("button", { name: "File anonymously" }).click();
  const privateDialog = student.getByRole("dialog");
  const secret = await privateDialog
    .locator('input[name="token"]')
    .inputValue();
  expect(secret).toHaveLength(64);
  await privateDialog.getByRole("checkbox").check();
  await privateDialog.getByLabel("Category").selectOption("Academic");
  await privateDialog.getByLabel("Priority").selectOption("Normal");
  await privateDialog
    .getByLabel("Description")
    .fill("Synthetic anonymous concern");
  await privateDialog.getByRole("button", { name: "Confirm and save" }).click();
  await expect(student.getByText("File anonymously · Saved")).toBeVisible();
  await student.getByRole("button", { name: "Track anonymous case" }).click();
  await privateDialog.getByLabel("Private tracking code").fill(secret);
  await privateDialog.getByRole("button", { name: "Confirm and save" }).click();
  await expect(
    student.getByRole("heading", { name: /Private tracking result/ }),
  ).toBeVisible();
  expect(student.url()).not.toContain(secret);
  await expect(student.getByRole("button", { name: /Excel/ })).toHaveCount(0);
  await student.getByRole("button", { name: "Clubs & achievements" }).click();
  await student.getByRole("button", { name: "Submit achievement" }).click();
  await privateDialog.getByLabel("Category").selectOption("Competition");
  await privateDialog.getByLabel("Achievement title").fill("Synthetic contest");
  await privateDialog.getByLabel("Date", { exact: true }).fill("2025-02-15");
  await privateDialog.getByLabel("Description or citation").fill("Finalist");
  await privateDialog.locator("input[type=file]").setInputFiles({
    name: "proof.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Synthetic only"),
  });
  await privateDialog.getByRole("button", { name: "Confirm and save" }).click();
  await expect(
    student.getByText("Synthetic contest", { exact: true }),
  ).toBeVisible();
  await hod.goto("/app/campus?area=activities");
  await hod.getByRole("button", { name: "Review Synthetic contest" }).click();
  const reviewForm = hod.getByRole("dialog");
  await reviewForm.getByLabel("Decision").selectOption("Approve");
  await reviewForm.getByLabel("Verified activity points").fill("5");
  await reviewForm
    .getByLabel("Reason or verification reference")
    .fill("Evidence checked");
  await reviewForm.getByRole("button", { name: "Confirm and save" }).click();
  await expect(
    hod.getByRole("heading", { name: /Verified activity points/ }),
  ).toBeVisible();
  await student.getByRole("button", { name: "Refresh" }).click();
  await expect(
    student.getByRole("heading", { name: /Digital portfolio/ }),
  ).toBeVisible();
  await hod.goto("/app/campus?area=notices");
  await hod
    .getByRole("button", { name: "Publish or schedule circular" })
    .click();
  const circular = hod.getByRole("dialog");
  await circular.getByLabel("Title", { exact: true }).fill("Lab orientation");
  await circular.getByLabel("Details").fill("Bring your sample record");
  await circular
    .getByLabel("Source", { exact: true })
    .selectOption("Department");
  await circular.getByLabel("Audience").selectOption("student");
  await circular.getByLabel("Priority").selectOption("Urgent");
  await circular.getByLabel("Expiry IST").fill("2035-01-01T12:00");
  await circular.getByLabel("Acknowledgement").selectOption("Mandatory");
  await circular.getByRole("button", { name: "Confirm and save" }).click();
  await expect(
    hod.getByRole("heading", { name: /In-app distribution/ }),
  ).toBeVisible();
  await student.goto("/app/campus?area=notices");
  await student.getByRole("button", { name: /Acknowledge CSE/ }).click();
  await privateDialog
    .getByLabel("I have read this circular")
    .selectOption("Confirm");
  await privateDialog.getByRole("button", { name: "Confirm and save" }).click();
  await expect(
    student.getByText("Acknowledged", { exact: true }),
  ).toBeVisible();
  await expect(
    student.getByRole("button", { name: "Budget & purchases" }),
  ).toHaveCount(0);
  await hod.getByRole("button", { name: "Refresh" }).click();
  await expect(hod.getByText("Read", { exact: true })).toBeVisible();
  await hod.goto("/app/campus?area=audits");
  await expect(hod.getByRole("heading", { name: /Course file checklist/ })).toBeVisible();
  await expect(hod.getByRole("heading", { name: /Annual department comparison/ })).toBeVisible();
  await faculty.goto("/app/campus?area=development");
  await expect(faculty.getByRole("button", { name: "Submit professional contribution" })).toBeVisible();
  await student.goto("/app/campus?area=outcomes");
  await expect(student.getByRole("heading", { name: "Outcomes & attainment", exact: true })).toBeVisible();
  await expect(student.getByRole("button", { name: "Define program and method" })).toHaveCount(0);

  // Exercise the report centre through both the mobile and desktop layouts.
  await student.goto("/app/reports");
  await expect(student.getByRole("heading", {name: "Reports and automation"})).toBeVisible();
  await expect(student.getByRole("button", {name: /Yearly budget/})).toHaveCount(0);
  expect(await student.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await hod.goto("/app/reports");
  await hod.getByRole("button", {name: "Build report"}).click();
  await hod.getByLabel("Report title").fill("Department overview");
  await hod.getByRole("button", {name: "Save version"}).click();
  await expect(hod.getByText("Template version saved")).toBeVisible();
  await hod.getByRole("button", {name: "Schedules", exact: true}).click();
  await hod.getByRole("button", {name: "Create schedule"}).click();
  await expect(hod.getByText("Completed", {exact:true})).toBeVisible();
  await hod.goto("/app");
  await hod.getByRole("link", {name: /Scheduled reports received today/}).click();
  await expect(hod.getByRole("heading", {name: "Generation history"})).toBeVisible();
  await expect(hod.getByRole("button", {name: "History", exact:true})).toHaveAttribute("aria-current", "page");
  await hod.getByLabel("File format").selectOption("docx");
  const [word] = await Promise.all([
    hod.waitForEvent("download"),
    hod.getByRole("button", {name:"Regenerate"}).click(),
  ]);
  expect(word.suggestedFilename()).toMatch(/\.docx$/);
  await hod.getByText("Bulk generation from saved templates").click();
  await hod.getByRole("checkbox", {name:/Department overview/}).check();
  const [bundle] = await Promise.all([
    hod.waitForEvent("download"),
    hod.getByRole("button", {name:/Generate batch/}).click(),
  ]);
  expect(bundle.suggestedFilename()).toBe("SIET-report-batch.zip");

  // Reconcile dashboard totals against the submitted registers and mentor policy.
  const overview = async (p: Page) => {
    const { csrf } = await (await p.request.get("/api/v1/auth/session")).json();
    const r = await p.request.get("/api/v1/overview", {
      headers: { "x-csrf-token": csrf },
    });
    expect(r.status()).toBe(200);
    return r.json();
  };
  const personal = await overview(student);
  expect(personal.progress).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ attendance: "0.00%" }),
      expect.objectContaining({ marks: "33.00/50" }),
    ]),
  );
  const team = await overview(hod);
  const member = team.students[0];
  expect(team.mentors).toHaveLength(1);
  const assigned = await review("overview", {
    action: "mentor",
    students: [member],
    grant: team.mentors[0].id,
    reason: "Verify assigned mentor",
  });
  await faculty.goto("/app");
  await faculty
    .getByLabel("Role context")
    .selectOption({ label: "Mentor · CSE" });
  await expect(faculty.locator(".card-value").first()).toHaveText("Mentor");
  await expect(faculty.getByText("33.00/50 provisional")).toBeVisible();
  expect((await faculty.request.get("/api/v1/assessments")).status()).toBe(403);
  expect((await faculty.request.get("/api/v1/attendance")).status()).toBe(403);
  await review("overview", {
    action: "mentor",
    students: [assigned.students[0]],
    grant: null,
    reason: "Handover completed",
  });
  expect((await overview(faculty)).progress).toEqual([]);
  await student.goto("/app");
  await expect(
    student.getByRole("heading", { name: "Academic progress" }),
  ).toBeVisible();
  expect(
    await student.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await student.getByRole("link", {name:"My semester record"}).click();
  await expect(student.getByRole("heading", {name:"My semester record"})).toBeVisible();
  await student.locator("summary").first().click();
  await expect(student.getByText(/Actual · /).first()).toContainText("0.00%");
  await expect(student.getByText("33.00/50", {exact:true}).first()).toBeVisible();
  expect(await student.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await hod.goto("/app/progress");
  await expect(hod).toHaveURL(/\/app$/);
  await scheduler.close();
  await facultyContext.close();
  for (const p of [hod, coord, student]) await p.close();
});
