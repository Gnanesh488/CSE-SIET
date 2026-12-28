import { TOTP, Secret } from "otpauth";
import { randomBytes, scryptSync } from "node:crypto";
import { describe, it, expect } from "vitest";
import {
  normalizeIdentifier,
  parseAccounts,
  ROLES,
  syntheticEnabled,
  validOrigin,
  type Account,
} from "@/server/auth/domain";
import { SyntheticStore } from "@/server/auth/store";
const authenticator = new TOTP({ secret: new Secret({ size: 20 }) });
const password = randomBytes(18).toString("base64url");
const salt = randomBytes(16).toString("hex");
const department = { id: "synthetic-cse", code: "CSE", name: "Synthetic CSE" };
const accounts: Account[] = ROLES.map((role) => ({
  totp: authenticator.secret.base32,
  id: role,
  identifier: "DEMO-" + role.toUpperCase(),
  name: "Synthetic " + role,
  salt,
  hash: scryptSync(password, salt, 64).toString("hex"),
  grants: [
    {
      id: role + "-grant",
      role,
      department: role === "admin" ? null : department,
    },
    ...(role === "faculty"
      ? [{ id: "faculty-mentor", role: "mentor" as const, department }]
      : []),
  ],
}));
describe("synthetic boundaries", () => {
  it("cannot be enabled in production or test", () => {
    expect(
      syntheticEnabled({ NODE_ENV: "production", SIET_SYNTHETIC_DEV: "1" }),
    ).toBe(false);
    expect(
      syntheticEnabled({ NODE_ENV: "test", SIET_SYNTHETIC_DEV: "1" }),
    ).toBe(false);
    expect(syntheticEnabled({ NODE_ENV: "development" })).toBe(false);
    expect(
      syntheticEnabled({ NODE_ENV: "development", SIET_SYNTHETIC_DEV: "1" }),
    ).toBe(true);
  });
  it("accepts only local HTTP origins", () => {
    expect(validOrigin("http://127.0.0.1:3000")).toBe(true);
    for (const input of [
      "https://127.0.0.1",
      "http://localhost.evil.test",
      "http://127.0.0.1:3000/path",
      "http://evil.test",
      "http://user@localhost",
    ])
      expect(validOrigin(input)).toBe(false);
  });
  it("normalizes only supported identifiers", () => {
    expect(normalizeIdentifier("  demo-student ")).toBe("DEMO-STUDENT");
    for (const input of [
      null,
      {},
      "",
      "test@example.com",
      "../test",
      "x".repeat(65),
    ])
      expect(normalizeIdentifier(input)).toBeNull();
  });
  it("rejects duplicated identities and invalid department grants", () => {
    expect(parseAccounts(accounts)).toEqual(accounts);
    expect(() => parseAccounts([...accounts, accounts[0]])).toThrow();
    expect(() =>
      parseAccounts([
        {
          ...accounts[0],
          grants: [{ ...accounts[0].grants[0], department: null }],
        },
      ]),
    ).toThrow();
  });
});
describe("local synthetic sessions", () => {
  it.each(ROLES)("signs in as %s without returning hashes", async (role) => {
    const store = new SyntheticStore(accounts);
    const result = await store.login(
      "DEMO-" + role.toUpperCase(),
      password,
      authenticator.generate(),
    );
    expect(result).not.toBeNull();
    if (!result || typeof result === "string") throw Error("login failed");
    expect(result.session.active.role).toBe(role);
    expect(JSON.stringify(result.session)).not.toContain(accounts[0].hash);
    expect(store.read(result.token)).toEqual(result.session);
  });
  it("rejects invalid credentials and unknown sessions", async () => {
    const store = new SyntheticStore(accounts);
    expect(await store.login("DEMO-STUDENT", "wrong")).toBeNull();
    expect(await store.login("UNKNOWN", password)).toBeNull();
    expect(store.read("fake")).toBeNull();
  });
  it("only permits assigned roles, requires CSRF and rotates CSRF on switch", async () => {
    const store = new SyntheticStore(accounts);
    const r = await store.login("DEMO-FACULTY", password);
    if (!r || typeof r === "string") throw Error("login failed");
    expect(store.switch(r.token, r.session.csrf, "hod-grant")).toBeNull();
    expect(store.switch(r.token, "wrong", "faculty-mentor")).toBeNull();
    const next = store.switch(r.token, r.session.csrf, "faculty-mentor");
    expect(next?.active.role).toBe("mentor");
    expect(next?.csrf).not.toBe(r.session.csrf);
    expect(store.logout(r.token, r.session.csrf)).toBe(false);
    expect(store.logout(r.token, next!.csrf)).toBe(true);
    expect(store.read(r.token)).toBeNull();
  });
  it("expires sessions after eight hours", async () => {
    let now = 1000;
    const store = new SyntheticStore(accounts, () => now);
    const r = await store.login("DEMO-STUDENT", password);
    if (!r || typeof r === "string") throw Error("login failed");
    now += 8 * 60 * 60 * 1000;
    expect(store.read(r.token)).toBeNull();
  });
  it("throttles repeated invalid attempts and resets after one minute", async () => {
    let now = 1000;
    const store = new SyntheticStore(accounts, () => now);
    for (let i = 0; i < 12; i++)
      expect(await store.login(null, null)).toBeNull();
    expect(await store.login("DEMO-STUDENT", password)).toBe("rate-limit");
    now += 60_000;
    expect(await store.login("DEMO-STUDENT", password)).not.toBe("rate-limit");
  });
});
