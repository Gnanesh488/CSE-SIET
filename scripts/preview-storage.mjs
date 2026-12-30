// Node 24 operator tool. Dedicated synthetic sandbox only.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { database } from "../src/server/auth/persistence.ts";
import { parseAccounts, validOrigin } from "../src/server/auth/domain.ts";

async function run() {
  const [action, arg] = process.argv.slice(2);
  if (process.env.SIET_SYNTHETIC_DEV !== "1" ||
      process.env.SIET_STORAGE_MODE !== "supabase-preview" ||
      process.env.NODE_ENV === "production" || !validOrigin(process.env.SIET_DEV_ORIGIN))
    throw Error("Requires explicit localhost preview configuration.");
  const db = database(process.env);
  const state = await db.read();
  if (action === "seed") {
    if (state !== null || arg !== "--synthetic-only")
      throw Error("Seed requires an empty database and --synthetic-only.");
    const local = JSON.parse(readFileSync("data/private/identity-v2.json","utf8"));
    parseAccounts(local.accounts);
    if (!Array.isArray(local.audit)) throw Error("Missing audit records.");
    await db.save(local, []);
    const check = await database(process.env).read();
    if (!check || Object.keys(local).some(k => JSON.stringify(local[k]) !== JSON.stringify(check[k])))
      throw Error("Readback did not match. Stop and review the database.");
  } else if (action === "export" || action === "delivery") {
    if (!state) throw Error("Database not initialized.");
    const data = action === "export" ? state : await db.delivery(Number(arg));
    if (action === "delivery" && !data.length) throw Error("No delivery at this revision.");
    const folder = "data/private/exports";
    mkdirSync(folder,{recursive:true,mode:0o700});
    const suffix = action === "export" ? db.revision : Number(arg);
    writeFileSync(folder + "/" + action + "-" + suffix + ".json", JSON.stringify(data), {
      flag:"wx",mode:0o600,
    });
    console.log("Saved a private copy under data/private/exports.");
  } else if (action !== "status") {
    throw Error("Use status, seed --synthetic-only, export or delivery REVISION.");
  }
  console.log("Preview revision", db.revision);
}

run().catch(() => {
  console.error("Storage operation failed. Check the isolated preview configuration, revision, action and destination. Existing exports cannot be overwritten.");
  process.exitCode = 1;
});
