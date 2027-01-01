import { createJiti } from "jiti";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
const loader = createJiti(import.meta.url, { alias: { "@": resolve("src") } });
const { validOrigin } = await loader.import("../src/server/auth/domain.ts");
const { database } = await loader.import("../src/server/auth/persistence.ts");
const { runJobs } = await loader.import("../src/server/reports/worker.ts");
const env = process.env;
const watch = process.argv[2] === "--watch";
const stop = new AbortController();
for (const signal of ["SIGTERM","SIGINT"]) process.once(signal, () => stop.abort());

if (env.SIET_SYNTHETIC_DEV !== "1" || env.NODE_ENV === "production" ||
    env.SIET_STORAGE_MODE !== "supabase-preview" || (env.SIET_IDENTITY_MODE ?? "local") !== "local" ||
    !validOrigin(env.SIET_DEV_ORIGIN)) {
  console.error("Configure a dedicated synthetic Supabase preview before starting the worker.");
  process.exitCode = 1;
} else {
  let failures = 0;
  do {
    try {
      const result = await runJobs(database(env));
      failures = 0;
      console.log(JSON.stringify({ at: new Date().toISOString(), ...result }));
      if (!watch && (result.health.attention || result.failed || result.review || result.exhausted || result.retryingNotices)) process.exitCode = 1;
    } catch {
      failures++;
      console.error(JSON.stringify({ at: new Date().toISOString(), error: "Workspace tick failed", failures }));
      if (!watch && failures >= 3) { process.exitCode = 1; break; }
    }
    if (!watch && !failures) break;
    const delay = failures ? Math.min(300000, 2000 * 2 ** Math.min(8, failures - 1)) : 60000;
    await sleep(delay, undefined, { signal: stop.signal }).catch(() => {});
  } while (!stop.signal.aborted);
}
