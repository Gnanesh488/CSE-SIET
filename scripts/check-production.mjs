// Exercise the compiled application on a disposable loopback port.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { randomUUID } from "node:crypto";

const version = JSON.parse(readFileSync("package.json","utf8")).version;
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
    SIET_SYNTHETIC_DEV:"1", SIET_DEV_ORIGIN:origin, SIET_DEMO_SESSION:randomUUID(),
    SIET_IDENTITY_MODE:"local", SIET_STORAGE_MODE:"local", SIET_NOTICE_TOKEN:marker,
    SIET_STORAGE_SERVICE_KEY:marker, SIET_REPORT_WORKER:"external"},
});
const stopped = once(server,"exit");
let requests = 0;
async function check(path, expected, method="GET") {
  const r = await fetch(origin+path, {method, redirect:"manual", signal:AbortSignal.timeout(10000),
    ...(method==="POST" ? {headers:{origin,"content-type":"application/json"},body:"{}"} : {})});
  assert.equal(r.status,expected,method+" "+path+" returned "+r.status);
  assert.equal(r.headers.get("x-content-type-options"),"nosniff");
  assert.equal(r.headers.get("x-frame-options"),"DENY");
  assert.equal(r.headers.get("referrer-policy"),"no-referrer");
  assert.match(r.headers.get("content-security-policy") ?? "",/frame-ancestors 'none'/);
  assert.equal(r.headers.has("set-cookie"),false);
  assert.equal(r.headers.has("x-powered-by"),false);
  if (path.startsWith("/api/") || path.startsWith("/app"))
    assert.match(r.headers.get("cache-control") ?? "",/no-store/);
  if (expected===307) assert.equal(new URL(r.headers.get("location"),origin).pathname,"/login");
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
  const health = JSON.parse(await check(api+"health",200));
  assert.equal(health.release,version);
  assert.equal(health.authentication,"disabled");
  assert.equal(health.ready,false);
  assert.equal(JSON.parse(await check(api+"ready",503)).ready,false);
  const login = await check("/login",200);
  assert.match(login,/Sign-in is disabled/);
  assert.doesNotMatch(login,/<form\b|npm run setup:synthetic/);
  await check(api+"auth/session",401);
  await check(api+"auth/login",503,"POST");
  for(const item of ["logout","switch-context","recovery/request","recovery/complete"])
    await check(api+"auth/"+item,403,"POST");
  for(const name of ["accounts","academics","assessments","attendance","campus","courses","overview","records","timetable"]){
    await check(api+name,403);
    await check(api+name,403,"POST");
  }
  await check(api+"reports",403,"POST");
  for(const suffix of ["","/academics","/assessments","/attendance","/campus","/courses","/records","/reports","/timetable"])
    await check("/app"+suffix,307);
  console.log(JSON.stringify({version,requests,productionIsolation:"passed",productionReady:false}));
} finally {
  if(server.exitCode===null && !server.signalCode) server.kill("SIGTERM");
  const timer = setTimeout(()=>server.kill("SIGKILL"),5000);
  try { await stopped; } finally {clearTimeout(timer);}
}
