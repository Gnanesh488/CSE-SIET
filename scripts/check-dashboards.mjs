// Time the server-side work separately from framework, network and rendering.
import { createJiti } from "jiti";
import { resolve } from "node:path";
import assert from "node:assert/strict";

if (process.env.NODE_ENV==="production") throw Error("Use synthetic development data only.");
const jiti=createJiti(import.meta.url, {alias:{"@":resolve("src")}});
const { academicDemo } = await jiti.import("./demo/academics.ts");
const { populateCampus } = await jiti.import("./demo/campus.ts");
const { dashboardReader,overview } = await jiti.import("../src/server/integration/overview.ts");
const d=populateCampus(academicDemo(Date.parse("2027-01-04T06:30:00+05:30")));
const users=[...d.students,...d.faculty,d.hod,d.admin,d.office,d.lab,d.coordinator,
  ...d.faculty.map(({account})=>({account,active:account.grants.find(g=>g.role==="mentor")}))];
assert.equal(new Set(users.map(u=>u.active.role)).size,8);
const read=dashboardReader();
for(const user of users) assert.deepEqual(read(d.state,user,d.now),overview(d.state,user,d.now));
const samples=[];
for(let i=0;i<200;i++) {
  const start=performance.now();
  JSON.stringify(read(d.state,users[i%users.length],d.now+i));
  samples.push(performance.now()-start);
}
samples.sort((a,b)=>a-b);
console.log(JSON.stringify({users:users.length,roles:8,requests:samples.length,
  elapsedMs:Math.round(samples.reduce((a,b)=>a+b,0)),medianMs:+samples[99].toFixed(2),
  p95Ms:+samples[189].toFixed(2),maxMs:+samples.at(-1).toFixed(2)}));
