import { PGlite } from "@electric-sql/pglite";
import { randomBytes, scryptSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { repository, database } from "@/server/auth/persistence";
import { connection } from "@/server/auth/connected";
import { CSE, type State } from "@/server/auth/policy";

let pg: PGlite;
const key = randomBytes(32).toString("hex");
const salt = randomBytes(16).toString("hex");
const password = randomBytes(24).toString("hex");
const replacement = randomBytes(24).toString("hex");
const seed: State = {
  accounts: [{
    id: "p1", name: "Synthetic learner", identifier: "SYN001",
    grants: [{ id: "g1", role: "student", department: CSE }],
    temporary: true, salt, hash: scryptSync(password, salt, 64).toString("hex"),
  }],
  audit: [], attendance: { records: {}, tickets: [], receipts: { example: "applied" } },
};
beforeAll(async () => {
  pg = new PGlite();
  await pg.exec("create schema app_private; create role authenticated; create role anon; create role service_role;");
  await pg.exec(readFileSync("supabase/migrations/202612300015_preview_storage.sql", "utf8"));
}, 30000);
afterAll(async () => { await pg.close(); });
beforeEach(async () => {
  await pg.exec("reset role; truncate app_private.preview_parts, app_private.preview_deliveries; update app_private.preview_head set revision=0, manifest=''; set role service_role;");
});
async function rpc(method: string, args: Record<string, unknown>) {
  const sql: Record<string, string> = {
    read: "select public.siet_preview_read($1) as v",
    save: "select public.siet_preview_save($1,$2,$3,$4) as v",
    delivery: "select public.siet_preview_delivery($1) as v",
  };
  const result = await pg.query<{v: unknown}>(sql[method],
    method === "save" ? [args.expected_revision, args.new_manifest, JSON.stringify(args.changes), args.delivery] : Object.values(args));
  return result.rows[0].v;
}
async function initialize() {
  const db = repository(rpc, key);
  expect(await db.read()).toBeNull();
  await db.save(seed, []);
  return db;
}
it("hydrates encrypted records and retains receipts across a new connection", async () => {
  const db = await initialize();
  expect(await db.read()).toBeUndefined();
  const next = repository(rpc, key);
  expect(await next.read()).toEqual(seed);
  expect(JSON.stringify(await rpc("read",{ known_revision: -1 }))).not.toContain("SYN001");
  await expect(repository(rpc, randomBytes(32).toString("hex")).read()).rejects.toThrow();
  expect(() => database({})).toThrow();
});
it("rejects stale writes, preserves the winner and commits deliveries atomically", async () => {
  const first = await initialize();
  const second = repository(rpc, key);
  await second.read();
  const delivery = [{ kind: "recovery" as const, identifier: "SYN001", value: "example" }];
  const updated = { ...seed, attendance: { ...seed.attendance!, receipts: { a: "accepted" } } };
  await first.save(updated, delivery);
  await expect(second.save(seed, delivery)).rejects.toThrow(/Stale revision/);
  expect(await second.read()).toEqual(updated);
  expect(await first.delivery(2)).toEqual(delivery);
  expect(await first.delivery(3)).toEqual([]);
  await expect(rpc("save", { expected_revision: 2, new_manifest: "x".repeat(60), changes: { bad: "short" }, delivery: null })).rejects.toThrow();
  expect(await repository(rpc,key).read()).toEqual(updated);
});
it("keeps database functions private and denies raw table reads to the service role", async () => {
  await initialize();
  await expect(pg.query("select * from app_private.preview_parts")).rejects.toThrow();
  for (const role of ["anon","authenticated"]) {
    await pg.exec("reset role; set role " + role);
    await expect(rpc("read", {known_revision: -1})).rejects.toThrow(/permission denied/);
    await expect(rpc("delivery", {requested_revision: 1})).rejects.toThrow(/permission denied/);
  }
});
it("publishes session and credential changes only after durable commit and reloads after restart", async () => {
  await initialize();
  let offline = true;
  const connect = connection(repository(async (method, args) => {
    if (offline && method === "save") throw Error("Simulated outage");
    return rpc(method,args);
  }, key));
  const app = await connect();
  await expect(app.login("SYN001",password,undefined,replacement)).rejects.toThrow(/outage/);
  expect(await app.login("SYN001",password)).toBe("temporary");
  offline = false;
  const user = await app.login("SYN001",password,undefined,replacement);
  if (!user || typeof user === "string") throw Error("Expected session");
  expect((await connect()).read(user.token)?.identifier).toBe("SYN001");
  const restarted = await connection(repository(rpc,key))();
  expect(restarted.read(user.token)).toBeNull();
  expect(await restarted.login("SYN001",password)).toBeNull();
  expect(await restarted.login("SYN001",replacement)).toMatchObject({session:{identifier:"SYN001"}});
  await Promise.all([restarted.requestRecovery("SYN001"),restarted.requestRecovery("SYN001")]);
  const db = repository(rpc,key);
  expect((await db.read())?.audit).toHaveLength(1);
  expect(db.revision).toBe(4);
  expect((await db.delivery(4))[0].kind).toBe("recovery");
  expect((await connect()).read(user.token)).toBeNull();
  await expect(app.requestRecovery("SYN001")).rejects.toThrow(/revision changed/);
}, 20000);

it("recognizes a committed write after a lost acknowledgement without duplicating delivery", async () => {
  await initialize();
  let writes = 0;
  const db = repository(async (method,args) => {
    const result = await rpc(method,args);
    if (method === "save") {
      writes++;
      throw Error("Response lost");
    }
    return result;
  },key);
  await db.read();
  await db.save(seed,[{kind:"temporary",identifier:"SYN001",value:"demo"}]);
  expect(db.revision).toBe(2);
  expect(writes).toBe(1);
  expect(await db.delivery(2)).toHaveLength(1);
  expect(await db.read()).toBeUndefined();
});
