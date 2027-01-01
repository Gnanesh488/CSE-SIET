import { expect, test } from "@playwright/test";

test("populated demo supports mobile faculty and mentor walkthrough", async ({ page }) => {
  const password = process.env.SIET_TEST_DEMO_PASSWORD;
  test.skip(!password, "Use the isolated demo group in test:identity.");
  test.setTimeout(120000);
  page.setDefaultTimeout(30000);
  await page.setViewportSize({ width: 390, height: 844 });
  const requests:string[]=[];
  page.on("request",request=>{
    const url=new URL(request.url());
    if(url.pathname==="/api/v1/overview" || url.searchParams.has("updates")) requests.push(url.pathname);
  });
  await page.goto("/login");
  const accounts = page.getByLabel("Student or faculty account");
  await expect(accounts.locator("option")).toHaveCount(61);
  await accounts.selectOption("DEMO-STUDENT-50");
  await expect(page.getByLabel("User identifier")).toHaveValue("DEMO-STUDENT-50");
  await page.getByRole("button", { name: "Faculty", exact: true }).click();
  await expect(page.getByLabel("User identifier")).toHaveValue("DEMO-FACULTY");
  await page.getByLabel("Password", { exact: true }).fill(password!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("LOCAL DEMO / FICTIONAL RECORDS")).toBeVisible({ timeout: 30000 });
  const summary=page.getByRole("region",{name:"Live overview"});
  await expect(summary.getByText("Weekly teaching hours")).toBeVisible();
  expect(requests).toEqual([]);
  const next=page.waitForResponse(r=>r.url().endsWith("/api/v1/overview"));
  await summary.getByRole("button",{name:"Refresh",exact:true}).click();
  expect((await next).status()).toBe(200);
  const html=await (await page.request.get("/app")).text();
  expect(html).toContain("Weekly teaching hours");
  expect(html).not.toContain("Loading records…");
  await page.goto("/app/campus?area=projects");
  await expect(page.getByRole("heading", {name:/Panel reviews/})).toBeVisible();
  await expect(page.getByRole("cell", {name:"15/25",exact:true})).toBeVisible();
  await expect(page.getByText(/Approve final score/)).toHaveCount(0);
  await page.goto("/app/campus?area=learning");
  const panel = page.getByRole("region", { name: "Assignment overview" });
  await expect(panel).toContainText("Data Structures practice");
  await expect(panel).toContainText("8 of 9 submitted");
  await page.goto("/app/attendance");
  await expect(page.getByRole("button", { name: "Mark all present", exact: true })).toBeEnabled();
  await page.goto("/app");
  await page.getByLabel("Role context").selectOption({ label: "Mentor · CSE" });
  await expect(page.locator(".card-value").first()).toHaveText("Mentor");
  expect((await page.request.get("/api/v1/attendance")).status()).toBe(403);
});

test("offline restart isolates damaged drafts and holds a competing register for review", async ({ page, browser }) => {
  const password = process.env.SIET_TEST_DEMO_PASSWORD;
  test.skip(!password, "Requires isolated faculty records.");
  test.setTimeout(120000);
  page.setDefaultTimeout(30000);
  const origin = "http://127.0.0.1:3000";
  const second = await browser.newContext({ baseURL: origin });
  const credentials = { identifier:"DEMO-FACULTY", password };
  for (const context of [page.context(),second]) {
    const result = await context.request.post("/api/v1/auth/login", {headers:{origin},data:credentials});
    expect(result.status()).toBe(200);
  }
  const session = await (await second.request.get("/api/v1/auth/session")).json();
  const view = await (await second.request.get("/api/v1/attendance")).json();
  const sheet = view.sheets.find((s: {available:boolean;history:unknown[];opens:number;locked:boolean}) =>
    s.available && !s.history.length && s.opens <= view.now && !s.locked);
  expect(sheet.roster).toHaveLength(9);
  await page.goto("/app/attendance");
  await page.getByText("Prepare for offline use", {exact:true}).click();
  const phrase = crypto.randomUUID();
  await page.getByLabel(/Offline passphrase/).fill(phrase);
  await page.getByRole("button", {name:"Save offline roster"}).click();
  await expect(page.getByText(/Offline register ready/)).toBeVisible({timeout:30000});
  await page.context().setOffline(true);
  await page.goto("/offline-attendance/index.html");
  await page.getByLabel("Offline passphrase").fill(phrase);
  await page.getByRole("button",{name:"Unlock register"}).click();
  await page.getByRole("button",{name:"Mark all present"}).click();
  await page.getByRole("button",{name:"Queue attendance"}).click();
  await expect(page.getByRole("status")).toContainText("Attendance queued");
  // A competing device posts different marks. Replay must not overwrite them.
  const result = await second.request.post("/api/v1/attendance", {
    headers:{origin,"x-csrf-token":session.csrf},
    data:{session:sheet.id,action:"submit",key:crypto.randomUUID(),base:sheet.base,
      marks:Object.fromEntries(sheet.roster.map((p:{id:string}) => [p.id,"A".repeat(sheet.periods.length)]))},
  });
  expect(result.status()).toBe(200);
  await page.evaluate(() => new Promise<void>((resolve,reject) => {
    const request = indexedDB.open("siet-attendance-v1");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction("queue","readwrite");
      tx.objectStore("queue").add({id:"damaged",cipher:new ArrayBuffer(4),iv:new Uint8Array(12),expires:Date.now()+120000});
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }));
  await page.reload();
  await expect(page.locator("#pending")).toContainText("2 local attendance items");
  await page.context().setOffline(false);
  await expect(page).toHaveURL(/\/app\/attendance$/, {timeout:30000});
  await expect(page.getByText(/protected item.*could not be opened/)).toBeVisible();
  await expect(page.getByText("Needs review", {exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Review draft"}).click();
  await expect(page.getByText(/The record changed/)).toBeVisible();
  const current = await (await second.request.get("/api/v1/attendance")).json();
  const recorded = current.sheets.find((s:{id:string})=>s.id===sheet.id);
  expect(recorded.history).toHaveLength(1);
  expect(recorded.history[0].marks[sheet.roster[0].id]).toMatch(/^A+$/);
  await page.goto("/app");
  const warned = page.waitForEvent("dialog");
  const switching = page.getByLabel("Role context").selectOption({ label:"Mentor · CSE" });
  const dialog = await warned;
  expect(dialog.message()).toContain("clears local attendance");
  await dialog.dismiss();
  await switching;
  await expect(page.locator(".card-value").first()).toHaveText("Faculty");
  await second.close();
});
