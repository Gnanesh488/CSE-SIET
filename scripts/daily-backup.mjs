// Runs only when explicitly started by the local operator.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  mkdirSync,
  existsSync,
  mkdtempSync,
  rmSync,
  appendFileSync,
  linkSync,
  readFileSync,
} from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
const root = "backups/synthetic";
const worker = fileURLToPath(new URL("./snapshot.mjs", import.meta.url));
const watch = process.argv.includes("--watch");
const day = () => new Date(Date.now() + 19800000).toISOString().slice(0, 10);
function run(...args) {
  const p = spawnSync(process.execPath, [worker, ...args], {
    stdio: "ignore",
    timeout: 120000,
  });
  if (p.status !== 0) throw Error("Snapshot action failed.");
}
function attempt(key) {
  const file = join(root, key + ".siet");
  const temporary = mkdtempSync(join(root, ".verify-"));
  try {
    const existing = existsSync(file);
    const candidate = existing ? file : join(temporary, "new.siet");
    if (!existing) run("backup", candidate);
    run("restore", candidate, join(temporary, "check"));
    if (!existing) {
      if (
        !readFileSync(join(temporary, "check", "identity-v2.json")).equals(
          readFileSync("data/private/identity-v2.json"),
        )
      )
        throw Error("Concurrent update.");
      linkSync(candidate, file);
    }
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}
async function daily() {
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const key = day();
  for (let i = 1; i <= 3; i++) {
    let verified = false;
    try {
      attempt(key);
      verified = true;
    } catch {
      console.error("Local snapshot verification failed on attempt " + i);
    }
    appendFileSync(
      join(root, "runs.jsonl"),
      JSON.stringify({
        day: key,
        at: new Date().toISOString(),
        attempt: i,
        verified,
      }) + "\n",
      { mode: 0o600 },
    );
    if (verified) {
      console.log("Verified daily snapshot for " + key);
      return true;
    }
    if (i < 3) await delay(i * 1000);
  }
  return false;
}
do {
  const success = await daily();
  if (!watch) {
    process.exitCode = success ? 0 : 1;
    break;
  }
  const tomorrow = Date.parse(day() + "T00:00:00+05:30") + 86400000;
  await delay(success ? Math.max(1000, tomorrow - Date.now()) : 900000);
} while (watch);
