import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import { Secret } from "otpauth";
import { mkdirSync, existsSync, writeFileSync } from "node:fs";
const file = "data/private/identity-v2.json";
if (existsSync(file)) {
  console.error(
    "Local fixtures already exist. Existing credentials are not overwritten. Remove only your synthetic fixture and rerun to reset.",
  );
  process.exit(1);
}
mkdirSync("data/private", { recursive: true, mode: 0o700 });
const department = {
  id: "synthetic-cse",
  code: "CSE",
  name: "Computer Science & Engineering",
};
const roles = [
  "hod",
  "faculty",
  "student",
  "mentor",
  "coordinator",
  "admin",
  "office",
  "lab",
  "firstyear",
  "planner",
  "scheduler",
  ...(process.argv.includes("--test-reviewer") ? ["reviewer"] : []),
];
const credentials = [];
const accounts = roles.map((alias) => {
  const role = alias === "reviewer" ? "hod" : alias;
  const identifier = `DEMO-${alias.toUpperCase()}`;
  const password = randomBytes(18).toString("base64url");
  const salt = randomBytes(16).toString("hex");
  const grants = [
    {
      id: randomUUID(),
      role: ["scheduler", "planner"].includes(role)
        ? "coordinator"
        : role === "firstyear"
          ? "office"
          : role,
      scope:
        role === "scheduler"
          ? "timetable:prepare"
          : role === "planner"
            ? "courses:prepare"
            : role === "firstyear"
              ? "handover:send"
              : role === "coordinator"
                ? "academics:prepare"
                : role === "office"
                  ? "records:prepare"
                  : undefined,
      department:
        role === "firstyear"
          ? { id: "synthetic-first-year", code: "FY", name: "First year" }
          : role === "admin"
            ? null
            : department,
    },
  ];
  if (role === "faculty")
    grants.push({ id: randomUUID(), role: "mentor", department });
  const totp =
    role === "admin" || role === "hod"
      ? new Secret({ size: 20 }).base32
      : undefined;
  credentials.push({ identifier, password, totp });
  return {
    totp,
    id: randomUUID(),
    identifier,
    name: `Synthetic ${role}`,
    salt,
    hash: scryptSync(password, salt, 64).toString("hex"),
    grants,
  };
});
writeFileSync(file, JSON.stringify({ accounts, audit: [] }, null, 2), {
  flag: "wx",
  mode: 0o600,
});
if (!existsSync(".env.local"))
  writeFileSync(
    ".env.local",
    "SIET_SYNTHETIC_DEV=1\nSIET_DEV_ORIGIN=http://127.0.0.1:3000\n",
    { flag: "wx", mode: 0o600 },
  );
else
  console.log(
    "Existing .env.local preserved. Set SIET_SYNTHETIC_DEV=1 and SIET_DEV_ORIGIN=http://127.0.0.1:3000 for local development.",
  );
console.log(
  "Development-only credentials. Keep these local; never commit or publish them.",
);
for (const { identifier, password, totp } of credentials) {
  console.log(`${identifier}: ${password}`);
  if (["DEMO-HOD", "DEMO-ADMIN", "DEMO-REVIEWER"].includes(identifier))
    console.log(`Authenticator setup key for ${identifier}: ${totp}`);
}
