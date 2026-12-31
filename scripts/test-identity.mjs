// Runs only in a fresh checkout. No pre-existing development data is overwritten.
import { prepareDemo, demoEnv } from "./demo/prepare.mjs";
import { existsSync, rmSync } from "node:fs";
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
  } finally {
    rmSync("data/private", { recursive: true, force: true });
    rmSync(".env.local", { force: true });
  }
}
