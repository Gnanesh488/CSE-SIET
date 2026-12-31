import { spawnSync } from "node:child_process";
import { prepareDemo, demoEnv } from "./demo/prepare.mjs";

console.log("Preparing an isolated CSE demo with fictional records…");
const { session, credentials, date } = await prepareDemo();
const env = demoEnv(session, 3001);
console.log("\nSIET • Local demo • " + date + " IST");
console.log("24 students, 12 faculty, 12 courses, 4 timetable weeks and 14 HOD reports.");
console.log("Keep this terminal private. Each launch creates fresh credentials and a new dataset.");
for (const { identifier, password, totp } of credentials) {
  if (!process.argv.includes("--all") && identifier !== "DEMO-STUDENT-13" && /-\d+$/.test(identifier)) continue;
  console.log(identifier.padEnd(20) + " " + password);
  if (totp) console.log("Authenticator setup key for " + identifier + "  " + totp);
}
console.log("\nUse DEMO-FACULTY and switch to Mentor in the workspace.");
console.log("Wait for Ready, then open " + env.SIET_DEV_ORIGIN + "/login\n");
const server = spawnSync(process.execPath, [
  "node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1", "--port", "3001",
], { env, stdio: "inherit" });
if (server.error) throw server.error;
process.exitCode = server.status ?? 1;
