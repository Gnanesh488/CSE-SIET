import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { bindings, fromSandbox, sandboxProvider } from "@/server/auth/supabase";
import { SyntheticStore } from "@/server/auth/store";
import { CSE } from "@/server/auth/policy";

const binding = {
  identifier: "TEST",
  email: "sandbox@example.invalid",
  subject: randomUUID(),
};
const password = randomBytes(32).toString("hex");
function mock(level = "aal2", subject = binding.subject, verified = true) {
  const auth = {
    signInWithPassword: vi.fn(async () => ({
      data: { session: { access_token: "first" } },
    })),
    getUser: vi.fn(async () => ({
      data: {
        user: {
          id: subject,
          email: binding.email,
          email_confirmed_at: verified ? "confirmed" : null,
          factors: [{ id: "test", factor_type: "totp", status: "verified" }],
        },
      },
    })),
    mfa: {
      challengeAndVerify: vi.fn(async () => ({
        data: { access_token: "second" },
      })),
      getAuthenticatorAssuranceLevel: vi.fn(async () => ({
        data: { currentLevel: level },
      })),
    },
    signOut: vi.fn(async () => ({ error: null })),
  };
  return {
    auth,
    provider: sandboxProvider(
      [binding],
      () => ({ auth }) as unknown as SupabaseClient,
    ),
  };
}
describe("Supabase sandbox verification", () => {
  it("rejects duplicate, ambiguous and malformed mappings", () => {
    expect(bindings([binding])).toEqual([binding]);
    expect(() =>
      bindings([binding, { ...binding, identifier: "TEST2" }]),
    ).toThrow();
    expect(() =>
      fromSandbox("http://example.invalid", "invalid", [binding]),
    ).toThrow();
  });
  it("requires verified subject and email, then TOTP and AAL2", async () => {
    const { auth, provider } = mock();
    expect(await provider("TEST", password, true)).toBe("mfa");
    expect(await provider("TEST", password, true, "123456")).toBe("verified");
    expect(auth.mfa.getAuthenticatorAssuranceLevel).toHaveBeenCalledWith(
      "second",
    );
    expect(auth.signOut).toHaveBeenCalledTimes(2);
    expect(
      await mock("aal1").provider("TEST", password, true, "123456"),
    ).toBeNull();
    expect(
      await mock("aal2", randomUUID()).provider(
        "TEST",
        password,
        true,
        "123456",
      ),
    ).toBeNull();
    expect(
      await mock("aal2", binding.subject, false).provider(
        "TEST",
        password,
        true,
        "123456",
      ),
    ).toBeNull();
  });
  it("fails closed if provider is unavailable or the directory has no match", async () => {
    const { auth, provider } = mock();
    expect(await provider("UNKNOWN", password, true)).toBeNull();
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
    auth.signInWithPassword.mockRejectedValueOnce(new Error("network"));
    expect(await provider("TEST", password, true)).toBeNull();
  });
  it("never accepts a local password in provider mode and caps sessions at five minutes", async () => {
    const salt = randomBytes(16).toString("hex");
    let now = 1000;
    const { provider } = mock();
    const store = new SyntheticStore(
      [
        {
          ...binding,
          id: "test",
          name: "Test",
          salt,
          hash: scryptSync(password, salt, 64).toString("hex"),
          grants: [{ role: "hod", id: "grant", department: CSE }],
        },
      ],
      () => now,
      undefined,
      [],
      provider,
    );
    expect(await store.login("test", password)).toBe("mfa");
    const r = await store.login("test", password, "123456");
    if (!r || typeof r === "string") throw Error("Provider sign-in failed");
    expect(store.directory(r.token)).toBeNull();
    expect(store.read(r.token)?.identifier).toBe("TEST");
    now += 300000;
    expect(store.read(r.token)).toBeNull();
  });
});
