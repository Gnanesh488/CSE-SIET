import { spawnSync } from "node:child_process";
import { prepareDemo, demoEnv } from "./demo/prepare.mjs";

const args=process.argv.slice(2);
const fresh=args.includes("--fresh");
const sessionOption=args.find(a=>a.startsWith("--session="));
if ((fresh && sessionOption) || args.some(a=>!["--fresh","--all",sessionOption].includes(a)))
  throw Error("Use --all, --fresh or --session=FOLDER-ID.");
console.log("Opening the local CSE demo. Initial setup may take a few minutes…");
const { session, credentials, date, resumed, parentCodes } = await prepareDemo({fresh,session:sessionOption?.slice(10)});
const env = demoEnv(session, 3001);
console.log("\nSIET • Local CSE demo • " + (resumed ? "Reopened" : "Created") + " • Seed date " + date + " IST");
console.log("50 fictional students in years 2–4, sections A and B. 10 faculty and 5 staff accounts.");
console.log("Saved on this computer in data/private/demos/" + session);
console.log("Keep this terminal private. These are the original passwords. Use your new password if changed.");
const examples=new Map([["DEMO-STUDENT","2A"],["DEMO-STUDENT-10","2B"],["DEMO-STUDENT-19","3A"],
  ["DEMO-STUDENT-27","3B"],["DEMO-STUDENT-35","4A"],["DEMO-STUDENT-43","4B"]]);
for (const { identifier, password, totp } of credentials) {
  if (!args.includes("--all") && !examples.has(identifier) && /-\d+$/.test(identifier)) continue;
  console.log(identifier.padEnd(20) + " " + password + " " + (examples.get(identifier) ?? ""));
  if (totp) console.log("Authenticator setup key for " + identifier + "  " + totp);
}
if(parentCodes?.["DEMO-STUDENT"]){
  console.log("Parent sign in · original private codes (unless replaced or revoked)");
  for(const [id,code] of Object.entries(parentCodes))if(id==="DEMO-STUDENT"||args.includes("--all"))console.log(id.padEnd(20)+" "+code);
}else console.log("For parent sign in, the HOD can issue a code under Parent access.");
console.log("\nUse DEMO-FACULTY and switch to Mentor in the workspace.");
console.log("For every original login, start with npm run demo -- --all.");
console.log("Wait for Ready, then open " + env.SIET_DEV_ORIGIN + "/login\n");
const server = spawnSync(process.execPath, [
  "node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1", "--port", "3001",
], { env, stdio: "inherit" });
if (server.error) throw server.error;
process.exitCode = server.status ?? 1;
