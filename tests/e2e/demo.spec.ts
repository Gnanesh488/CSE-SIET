import { Secret, TOTP } from "otpauth";
import { readFileSync } from "node:fs";
import { navigate } from "./navigation";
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
  await expect(page).toHaveURL(/\/app$/);
  const nav=page.getByRole("navigation",{name:"Main navigation"});
  await expect(nav).toHaveCount(1);
  await expect(page.locator(".sidebar")).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:"test-results/dashboards/faculty-mobile.png"});
  await page.setViewportSize({width:1440,height:1000});
  await expect(nav.getByRole("link",{name:"Internal Marks"})).toBeVisible();
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:"test-results/dashboards/faculty-desktop.png"});
  const moreTasks=page.getByRole("button",{name:"Show all tasks"});
  await moreTasks.click();
  await expect(page.getByRole("button",{name:"Show fewer tasks"})).toHaveAttribute("aria-expanded","true");
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
  await expect(nav).toBeInViewport();
  const register=page.locator('.dash-class a[href^="/app/attendance?session="]').first();
  await expect(register).toBeVisible();
  const selected=new URL((await register.getAttribute("href"))!,page.url()).searchParams.get("session")!;
  await register.click();
  await expect(page.getByLabel("Published session")).toHaveValue(selected);
  await navigate(page,"Projects");
  await expect(page.getByRole("heading", {name:/Panel reviews/})).toBeVisible();
  await expect(page.getByRole("cell", {name:"15/25",exact:true})).toBeVisible();
  await expect(page.getByText(/Approve final score/)).toHaveCount(0);
  await navigate(page,"Assignments");
  const panel = page.getByRole("region", { name: "Assignment overview" });
  await expect(panel).toContainText("Data Structures practice");
  await expect(panel).toContainText("8 of 9 submitted");
  await navigate(page,"Attendance");
  await expect(page.getByRole("button", { name: "Mark all present", exact: true })).toBeEnabled();
  await page.goto("/app");
  await page.getByRole("button",{name:"Account and role"}).click();
  await page.getByLabel("Role context").selectOption({ label: "Mentor · CSE" });
  await expect(page.locator(".siet-role").first()).toHaveText("Mentor");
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
  await page.getByRole("button",{name:"Account and role"}).click();
  const switching = page.getByLabel("Role context").selectOption({ label:"Mentor · CSE" });
  const dialog = await warned;
  expect(dialog.message()).toContain("clears local attendance");
  await dialog.dismiss();
  await switching;
  await expect(page.locator(".siet-role").first()).toHaveText("Faculty");
  await second.close();
});

test("each supporting role and the student have a responsive dashboard",async({browser})=>{
  const session=process.env.SIET_DEMO_SESSION;
  test.skip(!session || !process.env.SIET_TEST_DEMO_PASSWORD,"Uses disposable fixtures only.");
  test.setTimeout(120000);
  const credentials:{identifier:string;password:string;totp?:string}[]=JSON.parse(
    readFileSync("data/private/demos/"+session+"/accounts.credentials.json","utf8")).credentials;
  for(const role of ["STUDENT","HOD","ADMIN","OFFICE","LAB","COORDINATOR"]) {
    const identifier="DEMO-"+role;
    const account=credentials.find(a=>a.identifier===identifier)!;
    const page=await browser.newPage({baseURL:"http://127.0.0.1:3000",viewport:{width:1280,height:840}});
    const response=await page.request.post("/api/v1/auth/login",{
      headers:{origin:"http://127.0.0.1:3000"},
      data:{identifier,password:account.password,code:account.totp?
        new TOTP({secret:Secret.fromBase32(account.totp)}).generate():undefined}
    });
    expect(response.status(),role).toBe(200);
    await page.goto("/app");
    const nav=page.getByRole("navigation",{name:"Main navigation"});
    await expect(page.locator(".dash-hero h1")).toBeVisible();
    await expect(nav.getByRole("link",{name:"Dashboard",exact:true})).toHaveAttribute("aria-current","page");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),role).toBe(true);
    await page.setViewportSize({width:375,height:812});
    await nav.getByRole("button",{name:"Menu",exact:true}).click();
    await expect(nav.getByRole("link",{name:"Reports",exact:true})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),role).toBe(true);
    await page.keyboard.press("Escape");
    await expect(nav.getByRole("button",{name:"Menu",exact:true})).toBeFocused();
    await page.context().close();
  }
});

test("CSE tools work from the phone menu and parent sign-in stays separate",async({browser,page})=>{
  const session=process.env.SIET_DEMO_SESSION;
  test.skip(!session||!process.env.SIET_TEST_DEMO_PASSWORD,"Requires isolated demo data.");
  test.setTimeout(150000);
  const {credentials,parentCodes}=JSON.parse(readFileSync("data/private/demos/"+session+"/accounts.credentials.json","utf8"));
  const origin="http://127.0.0.1:3000";
  await page.setViewportSize({width:390,height:844});
  await page.goto("/login");
  await page.getByRole("link",{name:"Parent sign in"}).click();
  await page.getByLabel("Student ID").fill("DEMO-STUDENT");
  await page.getByLabel("Parent code").fill(parentCodes["DEMO-STUDENT"]);
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Academic progress"})).toBeVisible();
  await expect(page.getByText(/next family meeting/)).toBeVisible();
  expect((await page.request.get("/api/v1/auth/session")).status()).toBe(401);
  await page.getByRole("button",{name:"Sign out"}).click();
  await expect(page.getByLabel("Student ID")).toBeVisible();
  const teacher=await browser.newPage({baseURL:origin,viewport:{width:1280,height:900}});
  for(const [p,identifier] of [[page,"DEMO-STUDENT"],[teacher,"DEMO-FACULTY"]] as const){
    const password=credentials.find((c:{identifier:string})=>c.identifier===identifier).password;
    const r=await p.request.post("/api/v1/auth/login",{headers:{origin},data:{identifier,password}});
    expect(r.status()).toBe(200);
    await p.goto("/app");
  }
  await teacher.getByRole("button",{name:"More",exact:true}).click();
  await teacher.getByLabel("Find a tool").fill("staff attendance");
  await teacher.getByRole("link",{name:"Staff attendance",exact:true}).click();
  await teacher.getByRole("button",{name:"Check in",exact:true}).click();
  await expect(teacher.getByRole("button",{name:"Check out",exact:true})).toBeVisible();
  await navigate(teacher,"Faculty reviews");
  await expect(teacher.getByRole("button",{name:"Start self-review"})).toBeVisible();
  await navigate(teacher,"Incidents & trends");
  await expect(teacher.getByRole("heading",{name:"Behaviour trends"})).toBeVisible();
  await navigate(page,"Live classroom");
  const poll=page.locator("article").filter({hasText:"Data Structures"}).first();
  await poll.getByRole("button",{name:"Concepts",exact:true}).click();
  await expect(poll).toContainText("You chose Concepts");
  await navigate(teacher,"Live classroom");
  await expect(teacher.locator("article").filter({hasText:"Data Structures"}).filter({hasText:"4 of 9 answered"})).toHaveCount(1);
  await navigate(page,"Online exams");
  const exam=page.locator("article").filter({hasText:"Data Structures"}).first();
  await exam.getByRole("button",{name:"Take exam"}).click();
  const dialog=page.getByRole("dialog");
  await dialog.getByRole("radio",{name:"Queue",exact:true}).check();
  await dialog.getByRole("radio",{name:"True",exact:true}).check();
  await dialog.getByRole("checkbox",{name:"Stack",exact:true}).check();
  await dialog.getByRole("checkbox",{name:"Queue",exact:true}).check();
  await dialog.getByRole("textbox").fill("5");
  await dialog.getByRole("button",{name:"Submit exam"}).click();
  await expect(exam).toContainText("Submitted");
  await page.reload();
  await expect(exam).toContainText("Submitted");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await navigate(teacher,"Online exams");
  await expect(teacher.locator("article").filter({hasText:"Data Structures"}).filter({hasText:"1 of 9 submitted"})).toHaveCount(1);
  await teacher.getByRole("button",{name:"New exam"}).click();
  const composer=teacher.getByRole("dialog");
  await expect(composer).toBeVisible();
  await composer.getByRole("combobox",{name:"Class",exact:true}).selectOption({index:1});
  await composer.getByLabel("Exam title").fill("Queue practice");
  await composer.getByRole("combobox",{name:"Reuse a question",exact:true}).selectOption({index:1});
  await composer.getByRole("button",{name:"Save",exact:true}).click();
  await expect(teacher.getByRole("heading",{name:"Queue practice",exact:true})).toBeVisible();
  await teacher.context().close();
});
