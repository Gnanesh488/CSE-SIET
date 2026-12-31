// Node 24 operator tool. Dedicated synthetic sandbox only.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createJiti } from "jiti";
const loader = createJiti(import.meta.url);
const { database } = await loader.import("../src/server/auth/persistence.ts");
const { parseAccounts, validOrigin } = await loader.import("../src/server/auth/domain.ts");

const { reconcile } = await loader.import("../src/server/auth/recovery.ts");
const { isDeepStrictEqual } = await import("node:util");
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
    const counts = reconcile(local);
    await db.save(local, []);
    const check = await database(process.env).read();
    if (!check || !isDeepStrictEqual(counts, reconcile(check)) || !isDeepStrictEqual(local, check))
      throw Error("Readback did not match. Stop and review the database.");
    console.log("Verified import", counts);
  } else if (action === "migrate") {
    if (!state || arg !== "--synthetic-only" || !db.linkedCapable)
      throw Error("An initialized synthetic workspace and migration 016 are required.");
    parseAccounts(state.accounts);
    const counts = reconcile(state);
    await db.save(state, []);
    const verified = await database(process.env).read();
    if (!verified || !isDeepStrictEqual(counts, reconcile(verified)) || !isDeepStrictEqual(state, verified))
      throw Error("Migration readback did not match.");
    console.log("Verified migration", counts);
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
  console.log("Preview revision", db.revision, db.linked ? "linked" : "legacy or empty");
}

run().catch(() => {
  console.error("Storage operation failed. Check the isolated preview configuration, revision, action and destination. Existing exports cannot be overwritten.");
  process.exitCode = 1;
});
