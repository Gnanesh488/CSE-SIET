// Worker-side, read-only checks. Never run a tick or submit a test message.
import { createJiti } from "jiti";
import { resolve } from "node:path";

const loader = createJiti(import.meta.url, { alias: { "@": resolve("src") } });
const { validOrigin } = await loader.import("../src/server/auth/domain.ts");
const { database } = await loader.import("../src/server/auth/persistence.ts");
const { noticeGateway } = await loader.import("../src/server/integration/notice-gateway.ts");
const { inspectWorkspace } = await loader.import("../src/server/reports/monitor.ts");
const env = process.env;
let step = "configuration";
try {
  if (process.argv.length !== 2 || env.NODE_ENV === "production" ||
      env.SIET_SYNTHETIC_DEV !== "1" || !validOrigin(env.SIET_DEV_ORIGIN) ||
      env.SIET_STORAGE_MODE !== "supabase-preview" || !env.SIET_STORAGE_BUCKET ||
      env.SIET_REPORT_WORKER !== "external" || (env.SIET_IDENTITY_MODE ?? "local") !== "local")
    throw Error();
  const sandbox = Boolean(noticeGateway(env));
  const db = database(env);
  step = "storage and workspace consistency";
  const result = await inspectWorkspace(db, sandbox);
  console.log(JSON.stringify({scope:"synthetic", productionReady:false, checkedAt:new Date().toISOString(),
    storageVerified:true, noticeMode:sandbox ? "sandbox" : "simulate", providerContacted:false, ...result}));
  if (result.health.attention) process.exitCode = 2;
} catch {
  console.error(JSON.stringify({scope:"synthetic", productionReady:false, verified:false, failedStep:step}));
  process.exitCode = 1;
}
