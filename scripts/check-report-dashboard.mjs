// Time the server-side work separately from framework, network and rendering.
import { createJiti } from "jiti";
import { resolve } from "node:path";
import assert from "node:assert/strict";

if (process.env.NODE_ENV==="production") throw Error("Use synthetic development data only.");
const jiti=createJiti(import.meta.url, {alias:{"@":resolve("src")}});
const { academicDemo } = await jiti.import("./demo/academics.ts");
const { populateCampus } = await jiti.import("./demo/campus.ts");
const { dashboardReader } = await jiti.import("../src/server/integration/overview.ts");
const d=populateCampus(academicDemo(Date.parse("2027-01-04T06:30:00+05:30")));
const users=[...d.students,...d.faculty,d.hod,d.admin,d.office,d.lab,d.coordinator,
  ...d.faculty.map(({account})=>({account,active:account.grants.find(g=>g.role==="mentor")}))];
assert.equal(new Set(users.map(u=>u.active.role)).size,8);
const read=dashboardReader();
const { home, workspace } = await jiti.import("../src/server/reports/service.ts");
const { preview } = await jiti.import("../src/server/reports/sources.ts");
const { blank } = await jiti.import("../src/shared/reports.ts");
const separate = user => ({
  home: home(d.state,user,d.now),
  preview: preview(d.state,user,d.now,blank()),
});
const combined = user => workspace(d.state,user,d.now,blank(),read);
for (const user of users) assert.deepEqual(combined(user),separate(user));
const samples = [[],[]];
for (let i=0;i<200;i++) {
  const user = users[i%users.length];
  for (const index of i%2 ? [0,1] : [1,0]) {
    const calculate = index ? combined : separate;
    const start = performance.now();
    JSON.stringify(calculate(user));
    samples[index].push(performance.now()-start);
  }
}
for (const [index, times] of samples.entries()) {
  times.sort((a,b)=>a-b);
  console.log(JSON.stringify({mode:index ? "combined" : "separate", users:users.length,
    roles:8, requests:times.length, elapsedMs:Math.round(times.reduce((a,b)=>a+b,0)),
    medianMs:+times[99].toFixed(2), p95Ms:+times[189].toFixed(2)}));
}
