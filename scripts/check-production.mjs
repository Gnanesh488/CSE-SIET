// Exercise the compiled application on a disposable loopback port.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { once } from "node:events";
import { readFileSync, readdirSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { randomUUID } from "node:crypto";

const version = JSON.parse(readFileSync("package.json","utf8")).version;
// Inspect files that can be served publicly, without loading private config.
const serverOnly = ["SIET_HOSTED_DEMO","SIET_SUPABASE_PUBLISHABLE_KEY",".env.hosting","SIET_RESEND_KEY","SIET_TWILIO_KEY_SECRET","SIET_TWILIO_KEY_SID",
  "SIET_WHATSAPP_NUMBER","SIET_SMS_NUMBER",".env.providers.local","SIET_STORAGE_SERVICE_KEY","SIET_STORAGE_KEY_HEX","SIET_NOTICE_TOKEN",
  "SIET_BACKUP_PASSPHRASE","SIET_RESTORE_KEY_HEX","SIET_RESTORE_SERVICE_KEY",
  "sandbox-bindings.json","identity-v2.json","accounts.credentials.json","current-cse.json"];
let assetsChecked = 0;
for (const root of [".next/static","public"]) {
  const entries = readdirSync(root,{withFileTypes:true,recursive:true});
  assert.ok(entries.some(file=>file.isFile() && file.name.endsWith(".js")));
  for (const file of entries) {
    if (!file.isFile()) continue;
    assert.ok(!/^\.env($|\.)|\.(?:siet|key|pem|dump|pfx|sqlite|sql)$/i.test(file.name),
      "Private file type in publicly served assets");
    const content = readFileSync(file.parentPath+"/"+file.name);
    assert.ok(serverOnly.every(name=>!file.name.includes(name) && !content.includes(name)),
      "Server-only setting or private file name in publicly served assets");
    assetsChecked++;
  }
}
const manifest = JSON.parse(readFileSync(".next/server/app-paths-manifest.json", "utf8"));
const protectedRoutes = Object.keys(manifest).filter(p =>
  p.startsWith("/api/") || p.startsWith("/app/")).sort();
async function exercise(identity, linked = false) {
  const covered = new Set();
  const probe = createServer().listen(0,"127.0.0.1");
  await once(probe,"listening");
  const port = probe.address().port;
  probe.close();
  await once(probe,"close");
  const origin = "http://127.0.0.1:" + port;
  const marker = randomUUID();
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p",String(port)], {
    stdio:"inherit",
    env: {...process.env, NODE_ENV:"production", NEXT_TELEMETRY_DISABLED:"1",
      SIET_SYNTHETIC_DEV:"1", SIET_DEV_ORIGIN:origin, SIET_DEMO_SESSION:identity==="local" ? randomUUID() : "",
      SIET_SUPABASE_URL:"https://unconfigured.invalid", SIET_SUPABASE_PUBLISHABLE_KEY:marker,
      SIET_STORAGE_KEY_HEX:marker, SIET_STORAGE_BUCKET:"synthetic-private",
      SIET_NOTICE_MODE:linked ? "sandbox" : "simulate", SIET_NOTICE_URL:"http://127.0.0.1:1",
      SIET_LINKED_STUDENT_PROGRESS:"1", SIET_IDENTITY_MODE:identity, SIET_STORAGE_MODE:linked ? "supabase-preview" : "local", SIET_NOTICE_TOKEN:marker,
      SIET_STORAGE_SERVICE_KEY:marker, SIET_REPORT_WORKER:"external"},
  });
  const stopped = once(server,"exit");
  let requests = 0;
  async function check(path, expected, method="GET", payload={}) {
    const route = path.split("?")[0];
    if (route.startsWith("/api/")) covered.add(route + "/route");
    if (route.startsWith("/app")) covered.add(route + "/page");
    const r = await fetch(origin+path, {method, redirect:"manual", signal:AbortSignal.timeout(10000),
      ...(method==="POST" ? {headers:{origin,"content-type":"application/json"},body:JSON.stringify(payload)} : {})});
    assert.equal(r.status,expected,method+" "+path+" returned "+r.status);
    assert.equal(r.headers.get("x-content-type-options"),"nosniff");
    assert.equal(r.headers.get("x-frame-options"),"DENY");
    assert.equal(r.headers.get("referrer-policy"),"no-referrer");
    assert.match(r.headers.get("content-security-policy") ?? "",/frame-ancestors 'none'/);
    assert.equal(r.headers.has("set-cookie"),false);
    assert.equal(r.headers.has("x-powered-by"),false);
    if (path.startsWith("/api/") || path.startsWith("/app") || path === "/offline-attendance/sw.js")
      assert.match(r.headers.get("cache-control") ?? "",/no-store/);
    if (expected===307) assert.equal(new URL(r.headers.get("location"),origin).href,origin+"/login");
    assert.equal(r.headers.has("content-disposition"),false);
    for (const value of r.headers.values()) assert.ok(!value.includes(marker));
    const body = await r.text();
    assert.ok(!body.includes(marker) && !body.includes("DEMO-FACULTY"));
    requests++;
    return body;
  }
  try {
    for(let i=0;i<160;i++) {
      if(server.exitCode!==null || server.signalCode) throw Error("Production process exited early.");
      try {
        const response = await fetch(origin+"/api/v1/health",{signal:AbortSignal.timeout(2000)});
        await response.body?.cancel();
        break;
      } catch { await wait(150); }
    }
    const api = "/api/v1/";
    const health = JSON.parse(await check(api+"health",linked ? 503 : 200));
    if (linked) assert.equal(health.database, "unavailable");
    else {
      assert.equal(health.release,version);
      assert.equal(health.authentication,"disabled");
    }
    assert.equal(health.ready,false);
    assert.equal(JSON.parse(await check(api+"ready",503)).ready,false);
    const login = await check("/login",200);
    assert.match(login,/Sign-in is disabled/);
    assert.ok(login.includes(version), "Sign-in release differs from package version");
    assert.doesNotMatch(login,/<form\b|npm run setup:synthetic|DEMO-STUDENT-50/);
    await check(api+"auth/session",401);
    await check(api+"auth/login",503,"POST");
    for(const item of ["logout","switch-context","recovery/request","recovery/complete"])
      await check(api+"auth/"+item,403,"POST");
    for(const name of ["accounts","academics","assessments","attendance","campus","courses","overview","records","timetable","tools"]){
      await check(api+name,403);
      await check(api+name,403,"POST");
    }
    await check(api+"family",403,"POST");
    await check("/family",307);
    await check(api+"reports",403,"POST");
    for(const suffix of ["","/academics","/assessments","/attendance","/campus","/courses","/records","/reports","/timetable","/progress","/tools"])
      await check("/app"+suffix,307);
    for (const name of ["campus?area=parents&xlsx=1","campus?area=nba&bundle=1",
      "campus?area=documents&file=sample","records?template=student","assessments?xlsx=1",
      "attendance?xlsx=1","timetable?updates=1","timetable?xlsx=plan"])
      await check(api+name,403);
    for (const name of ["attendance?import=1","records?preview=student","assessments?import=1"])
      await check(api+name,403,"POST");
    for (const action of ["calendar","preview","bulk","regenerate"])
      await check(api+"reports",403,"POST",{action});
    await check("/app/reports?tab=history",307);
    await check("/app/campus?area=parents",307);
    for (const path of ["/.env.local","/.env.providers.local","/data/private/sandbox-bindings.json",
      "/data/private/identity-v2.json","/data/private/demos/current-cse.json",
      "/data/private/demos/sample/accounts.credentials.json","/backups/database/sample.siet"])
      await check(path,404);
    await check("/offline-attendance/sw.js",200);
    assert.match(await check("/verify?id=synthetic-check",200),/No matching sample/);
    assert.deepEqual([...covered].sort(),protectedRoutes,"Add isolation checks for changed application routes");
    return {identity,linked,requests,protectedRoutes:covered.size};
  } finally {
    if(server.exitCode===null && !server.signalCode) server.kill("SIGTERM");
    const timer = setTimeout(()=>server.kill("SIGKILL"),5000);
    try { await stopped; } finally {clearTimeout(timer);}
  }
}

const profiles = [
  await exercise("local"),
  await exercise("supabase-sandbox"),
  await exercise("supabase-dashboard",true),
  await exercise("supabase-attendance",true),
  await exercise("supabase-academics",true),
];
console.log(JSON.stringify({version,assetsChecked,requests:profiles.reduce((n,p)=>n+p.requests,0),
  profiles,productionIsolation:"passed",productionReady:false}));
