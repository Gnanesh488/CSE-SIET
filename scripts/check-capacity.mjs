// Run only on an isolated checkout. No remote target or supplied accounts.
import { strict as assert } from "node:assert";
import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync, unlinkSync, rmdirSync } from "node:fs";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { TOTP, Secret } from "otpauth";

if (existsSync("data/private") || existsSync(".env.local") || process.env.NODE_ENV === "production")
  throw Error("Use a clean development checkout without local configuration or records.");
const origin = "http://127.0.0.1:3104";
const department = { id: "synthetic-cse", name: "Computer Science & Engineering", code: "CSE" };
const auth = new TOTP({ secret: new Secret({ size: 20 }) });
const logins = [];
const accounts = [], people = [];
for (let i = 0; i < 1100; i++) {
  const id = randomUUID(), identifier = "LOAD-" + String(i).padStart(4, "0");
  const role = i === 0 ? "hod" : i < 100 ? "faculty" : "student";
  const salt = randomBytes(16).toString("hex");
  const active = i === 0 || (i >= 100 && i < 299);
  const password = randomBytes(24).toString("hex");
  // Only the 200 exercising sessions need credentials. Other rows are inert.
  const hash = active ? scryptSync(password, salt, 64).toString("hex") : randomBytes(64).toString("hex");
  if (active) logins.push({ identifier, password });
  const name = "Capacity test " + i;
  accounts.push({ id, identifier, salt, hash, name, totp: i === 0 ? auth.secret.base32 : undefined,
    grants: [{ id: randomUUID(), role, department }] });
  people.push({ id: randomUUID(), owner: id, kind: i < 100 ? "faculty" : "student",
    revision: 1, history: [], data: { name, identifier, status: "active", semester: "3", section: "A" } });
}
const env = { ...process.env, SIET_STORAGE_MODE: "local", SIET_IDENTITY_MODE: "local",
  SIET_SYNTHETIC_DEV: "1", SIET_DEMO_SESSION: "", SIET_DEV_ORIGIN: origin, NEXT_TELEMETRY_DISABLED: "1" };
const file = "data/private/identity-v2.json";
mkdirSync("data", {recursive:true});
mkdirSync("data/private", {mode:0o700});
writeFileSync(file, JSON.stringify({ accounts, audit:[], register:{people, batches:[],events:[]} }),
  { flag:"wx", mode:0o600 });
let child;
const sessions = [];
const request = async (path, session, body) => {
  const response = await fetch(origin + "/api/v1/" + path, {
    method: body ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(30000),
    headers: { origin, "content-type":"application/json", ...(session || {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  assert.equal(response.status, 200, path + " returned " + response.status);
  return response;
};
const handler = [];
const read = async (session, i) => {
  const start = performance.now();
  const response = await request("overview", session);
  const timing = response.headers.get("server-timing") ?? "";
  const durations = Array.from(timing.matchAll(/(?:store|dashboard);dur=([0-9.]+)/g),m=>Number(m[1]));
  assert.equal(durations.length,2);
  const data = await response.json();
  handler.push(durations[0]+durations[1]);
  assert.equal(data.students.length, i === 0 ? 1000 : 0);
  assert.ok(data.metrics.length > 0);
  return performance.now() - start;
};
const search = async () => {
  const start = performance.now();
  const data = await (await request("accounts", sessions[0],
    {action:"search", page:1, query:"LOAD-1099", ending:false})).json();
  assert.equal(data.total, 1);
  assert.equal(data.accounts[0].identifier, "LOAD-1099");
  return performance.now() - start;
};
function stats(ms, target) {
  ms.sort((a,b) => a-b);
  return { samples:ms.length, medianMs:Math.ceil(ms[Math.floor(ms.length / 2)]),
    p95Ms:Math.ceil(ms[Math.ceil(ms.length * 0.95)-1]), maxMs:Math.ceil(ms.at(-1)),
    overTarget:ms.filter(n => n > target).length, targetMs:target };
}
try {
  child = spawn(process.execPath, ["node_modules/next/dist/bin/next","dev","--hostname","127.0.0.1","--port","3104"],
    { env, stdio: ["ignore","ignore","inherit"] });
  let ready = false;
  for (let i = 0; i < 90 && !ready; i++) {
    if (child.exitCode !== null) throw Error("Unable to start isolated server.");
    await delay(500);
    try { ready = (await (await request("health")).json()).authentication === "synthetic-development"; }
    catch { /* Wait for compilation. */ }
  }
  assert.ok(ready, "Server unavailable");
  await fetch(origin + "/api/v1/auth/login", {redirect:"error"});
  for (let start = 0; start < logins.length; start += 4) {
    sessions.push(...await Promise.all(logins.slice(start, start+4).map(async (entry) => {
      const response = await request("auth/login", null, { ...entry,
        code: entry === logins[0] ? auth.generate() : undefined });
      const user = await response.json();
      assert.equal(user.identifier,entry.identifier);
      return {cookie:response.headers.get("set-cookie").split(";")[0], "x-csrf-token":user.csrf};
    })));
  }
  assert.equal(new Set(sessions.map(s => s.cookie)).size, 200);
  await read(sessions[0],0);
  await search();
  handler.length = 0;
  const dashboards = [], lookups = [];
  for (let round=0; round<3; round++) dashboards.push(...await Promise.all(sessions.map(read)));
  for (let i=0; i<20; i++) lookups.push(await search());
  console.log(JSON.stringify({students:1000,staff:100,concurrentSessions:200,
    overview:stats(dashboards,3000), search:stats(lookups,2000),
    handlerP95Ms:handler.sort((a,b)=>a-b)[Math.ceil(handler.length*0.95)-1],
    metTargets:dashboards.every(v=>v<=3000)&&lookups.every(v=>v<=2000)}));
} finally {
  if (child && child.exitCode === null) child.kill("SIGTERM");
  unlinkSync(file);
  rmdirSync("data/private");
}
