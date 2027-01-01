// Validate the web preview's private mapping without signing anyone in.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createJiti } from "jiti";

const loader = createJiti(import.meta.url, {alias:{"@":resolve("src")}});
const {validOrigin} = await loader.import("../src/server/auth/domain.ts");
const {database} = await loader.import("../src/server/auth/persistence.ts");
const {fromSandbox} = await loader.import("../src/server/auth/supabase.ts");
const {inspectIdentityLinks} = await loader.import("../src/server/integration/identity-links.ts");
const env = process.env;
const scope = {scope:"synthetic", productionReady:false, signInTested:false};
let stage = "configuration";
try {
  if (process.argv.length !== 2 || env.NODE_ENV === "production" ||
      env.SIET_SYNTHETIC_DEV !== "1" || !validOrigin(env.SIET_DEV_ORIGIN) ||
      env.SIET_STORAGE_MODE !== "supabase-preview" || !env.SIET_STORAGE_BUCKET ||
      env.SIET_REPORT_WORKER !== "external" || !["supabase-dashboard","supabase-attendance","supabase-academics"].includes(env.SIET_IDENTITY_MODE))
    throw Error();
  stage = "private bindings";
  const rows = JSON.parse(readFileSync("data/private/sandbox-bindings.json","utf8"));
  fromSandbox(env.SIET_SUPABASE_URL, env.SIET_SUPABASE_PUBLISHABLE_KEY, rows);
  stage = "linked directory";
  const result = await inspectIdentityLinks(database(env), rows);
  if (env.SIET_IDENTITY_MODE === "supabase-attendance" && !result.totals.attendancePins) result.ok=false;
  if (env.SIET_IDENTITY_MODE === "supabase-academics" && !result.totals.assessmentPins) result.ok=false;
  console.log(JSON.stringify({...scope,...result}));
  if (!result.ok) process.exitCode = 2;
} catch {
  console.error(JSON.stringify({...scope, ok:false, failedStep:stage}));
  process.exitCode = 1;
}
