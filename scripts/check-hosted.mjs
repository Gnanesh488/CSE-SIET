// One synthetic sign-in. No secrets in command arguments or results.
import { createJiti } from "jiti";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
const loader = createJiti(import.meta.url,{alias:{"@":resolve("src")}});
const { validOrigin } = await loader.import("../src/server/auth/domain.ts");
const { database } = await loader.import("../src/server/auth/persistence.ts");
const { connection } = await loader.import("../src/server/auth/connected.ts");
const { fromSandbox, linkedIdentity } = await loader.import("../src/server/auth/supabase.ts");
const { inspectIdentityLinks } = await loader.import("../src/server/integration/identity-links.ts");
const { verifySession, testAccount } = await loader.import("../src/server/integration/verify-session.ts");
const { inspectWorkspace } = await loader.import("../src/server/reports/monitor.ts");
const env = process.env;
const scope = {scope:"hosted-synthetic", productionReady:false};
let step = "configuration";
try {
  if (process.argv.length !== 3 || process.argv[2] !== "--synthetic-only" ||
      env.NODE_ENV === "production" || env.SIET_SYNTHETIC_DEV !== "1" || !validOrigin(env.SIET_DEV_ORIGIN) ||
      !env.SIET_STORAGE_BUCKET || env.SIET_STORAGE_MODE !== "supabase-preview" ||
      !["supabase-dashboard","supabase-attendance","supabase-academics"].includes(env.SIET_IDENTITY_MODE) || env.SIET_REPORT_WORKER !== "external" ||
      env.SIET_NOTICE_TOKEN || env.SIET_NOTICE_URL || process.stdin.isTTY) throw Error();
  const rows = JSON.parse(readFileSync("data/private/sandbox-bindings.json","utf8"));
  const verify = fromSandbox(env.SIET_SUPABASE_URL,env.SIET_SUPABASE_PUBLISHABLE_KEY,rows);
  const enabled = env.SIET_LINKED_STUDENT_PROGRESS === "1";
  const registers=env.SIET_IDENTITY_MODE === "supabase-academics" ? "academics" : env.SIET_IDENTITY_MODE === "supabase-attendance";
  const identity = linkedIdentity(rows,verify,enabled,registers);
  step = "storage and directory";
  const baseline = await inspectIdentityLinks(database(env),rows);
  if (!baseline.ok) throw Error();
  const before = await inspectWorkspace(database(env),false);
  if (before.revision !== baseline.revision) throw Error();
  step = "private synthetic input";
  let input = "";
  process.stdin.setEncoding("utf8");
  for await (const text of process.stdin) {
    input += text;
    if (input.length > 2048) throw Error();
  }
  const user = testAccount(JSON.parse(input));
  const binding=rows.find(r=>r.identifier===user.identifier);
  const assessment=registers==="academics" && binding?.assessment?.role===user.role;
  const attendance=!!registers && binding?.attendance?.role===user.role;
  if (registers && !attendance && !assessment) throw Error();
  if (user.role === "student" && !enabled && !attendance && !assessment) throw Error();
  step = "linked sign-in and access";
  const db = database(env);
  const app = await connection(db,identity)();
  if (db.revision !== baseline.revision) throw Error();
  const result = await verifySession(app,user,attendance,enabled,assessment);
  step = "unchanged workspace";
  if (await db.read() !== undefined || db.revision !== baseline.revision) throw Error();
  console.log(JSON.stringify({...scope,ok:true,revision:baseline.revision,...result}));
} catch {
  console.error(JSON.stringify({...scope,ok:false,failedStep:step}));
  process.exitCode = 1;
}
