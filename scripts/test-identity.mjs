// Runs only in a fresh checkout. No pre-existing development data is overwritten.
import { prepareDemo, demoEnv } from "./demo/prepare.mjs";
import { strict as assert } from "node:assert";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
if (existsSync("data/private") || existsSync(".env.local")) {
  throw new Error("Use a clean disposable checkout for this test.");
}
const node = process.execPath;
// Each group gets a clean server and fixtures. Running all role logins in one
// minute can legitimately hit the development server's shared login limit.
for (const filter of [
  ["--grep-invert", "(academics|courses|demo).spec.ts"],
  ["courses.spec.ts"],
  ["academics.spec.ts"],
  ["demo.spec.ts"],
]) {
  const setup = spawnSync(
    node,
    ["scripts/setup-synthetic.mjs", "--test-reviewer"],
    {
      encoding: "utf8",
    },
  );
  if (setup.status !== 0)
    throw new Error("Unable to create disposable test fixtures.");
  try {
    const demo = filter[0] === "demo.spec.ts" ? await prepareDemo() : undefined;
    const state = () => JSON.parse(readFileSync("data/private/demos/"+demo.session+"/identity-v2.json","utf8"));
    const before = demo && state();
    if (demo) {
      assert(!demo.resumed && demo.credentials.length===65);
      assert.equal(new Set(demo.credentials.map(c=>c.password)).size,65);
      const students=before.register.people.filter(p=>p.kind==="student");
      const faculty=before.register.people.filter(p=>p.kind==="faculty");
      assert.equal(students.length,50);
      assert.equal(faculty.length,10);
      assert.equal(before.courses.offers.length,24);
      for (const semester of ["3","5","7"]) for (const section of ["A","B"])
        assert.equal(students.filter(p=>p.data.semester===semester && p.data.section===section).length,
          semester==="3" ? 9 : 8);
      for (const person of students) {
        assert.equal(before.register.mentoring.filter(m=>m.student===person.id).length,1);
        const offers=before.courses.offers.filter(o=>o.seats.some(s=>s.student===person.id));
        assert.equal(offers.length,4);
        assert(offers.every(o=>o.section===person.data.section && before.assessments[o.id]));
      }
      for (const person of faculty) {
        const grant=before.accounts.find(a=>a.id===person.owner).grants.find(g=>g.role==="mentor");
        assert.equal(before.register.mentoring.filter(m=>m.grant===grant.id).length,5);
      }
    }
    const extract = (label) => {
      const value = setup.stdout
        .split("\n")
        .find((x) => x.startsWith(label + ": "))
        ?.split(": ")[1];
      if (!value) throw new Error("Missing expected test fixture.");
      return value;
    };
    const test = spawnSync(
      node,
      [
        "node_modules/@playwright/test/cli.js",
        "test",
        "--workers=1",
        ...filter,
      ],
      {
        stdio: "inherit",
        env: {
          ...(demo ? demoEnv(demo.session, 3000) : process.env),
          SIET_TEST_DEMO_PASSWORD: demo?.credentials.find(
            (c) => c.identifier === "DEMO-FACULTY",
          )?.password,
          SIET_IDENTITY_MODE: "local",
          SIET_TEST_ADMIN_TOTP: extract(
            "Authenticator setup key for DEMO-ADMIN",
          ),
          SIET_TEST_ADMIN_PASSWORD: extract("DEMO-ADMIN"),
          SIET_TEST_SCHEDULER_PASSWORD: extract("DEMO-SCHEDULER"),
          SIET_TEST_PLANNER_PASSWORD: extract("DEMO-PLANNER"),
          SIET_TEST_HOD_PASSWORD: extract("DEMO-HOD"),
          SIET_TEST_REVIEWER_PASSWORD: extract("DEMO-REVIEWER"),
          SIET_TEST_REVIEWER_TOTP: extract(
            "Authenticator setup key for DEMO-REVIEWER",
          ),
          SIET_TEST_HOD_TOTP: extract("Authenticator setup key for DEMO-HOD"),
          SIET_TEST_COORDINATOR_PASSWORD: extract("DEMO-COORDINATOR"),
          SIET_TEST_FIRSTYEAR_PASSWORD: extract("DEMO-FIRSTYEAR"),
          SIET_TEST_OFFICE_PASSWORD: extract("DEMO-OFFICE"),
          SIET_TEST_STUDENT_PASSWORD: extract("DEMO-STUDENT"),
          SIET_TEST_FACULTY_PASSWORD: extract("DEMO-FACULTY"),
        },
      },
    );
    if (test.status !== 0) {
      process.exitCode = test.status ?? 1;
      break;
    }
    if (demo) {
      const reopened=await prepareDemo();
      assert(reopened.resumed && reopened.session===demo.session);
      assert(reopened.credentials.every((c,i)=>c.password===demo.credentials[i].password));
      const after=state();
      assert.equal(Object.keys(after.attendance.records).length,Object.keys(before.attendance.records).length+1);
      assert(after.audit.slice(before.audit.length).some(e=>e.action==="attendance-submit"));
      console.log("CSE demo verified 50 students, 10 faculty, 200 enrolments and a saved attendance submission.");
    }
  } finally {
    rmSync("data/private", { recursive: true, force: true });
    rmSync(".env.local", { force: true });
  }
}
