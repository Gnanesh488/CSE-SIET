import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createJiti } from "jiti";

export async function prepareDemo() {
  if (process.env.NODE_ENV === "production") throw Error("The demo requires local development mode.");
  const loader = createJiti(import.meta.url, { alias: { "@": resolve("src") } });
  const { academicDemo } = await loader.import("./academics.ts");
  const { populateCampus } = await loader.import("./campus.ts");
  const demo = populateCampus(academicDemo(Date.now()));
  const session = randomUUID();
  const directory = resolve("data/private/demos", session);
  mkdirSync(resolve("data/private/demos"), { recursive: true, mode: 0o700 });
  mkdirSync(directory, { mode: 0o700 });
  writeFileSync(resolve(directory, "identity-v2.json"), JSON.stringify(demo.state), {
    flag: "wx", mode: 0o600,
  });
  return { session, credentials: demo.credentials, date: demo.today };
}
export function demoEnv(session, port) {
  return {
    ...process.env,
    SIET_STORAGE_MODE: "local",
    SIET_IDENTITY_MODE: "local",
    SIET_SYNTHETIC_DEV: "1",
    SIET_DEV_ORIGIN: "http://127.0.0.1:" + port,
    SIET_DEMO_SESSION: session,
    NEXT_TELEMETRY_DISABLED: "1",
  };
}
