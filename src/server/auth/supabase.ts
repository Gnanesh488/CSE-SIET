import { academicPins, type AcademicPins } from "../integration/attendance-links";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { DIRECTORY_LIMIT, normalizeIdentifier, type Account } from "./domain";

export type Provider = (
  identifier: string,
  password: string,
  needsMfa: boolean,
  code?: unknown,
) => Promise<"verified" | "mfa" | null>;
type Binding = { identifier: string; subject: string; email: string };
export type LinkedIdentity = { attendance?:AcademicPins; assessment?:AcademicPins; studentProgress?: boolean; bind: (accounts: Account[]) => Provider };
export function pinnedBindings(raw: unknown) {
  const rows = bindings(raw) as (Binding & {accountId?:string})[];
  const pins = new Map(rows.map(r=>[r.identifier,r.accountId]));
  const ids = new Set(pins.values());
  if (ids.size !== rows.length || [...ids].some(id=>typeof id !== "string" || !id.trim()))
    throw Error("Pin each sandbox subject to a distinct synthetic account ID.");
  return pins;
}
export function linkedIdentity(raw: unknown, verify: Provider, studentProgress = false, registers: boolean | "academics" = false): LinkedIdentity {
  const pins = pinnedBindings(raw);
  const attendance=registers ? academicPins(raw,"attendance") : undefined;
  const assessment=registers==="academics" ? academicPins(raw,"assessment") : undefined;
  if (assessment && !assessment.size) throw Error("No pinned assessment grant.");
  if (registers===true && !attendance?.size) throw Error("No pinned attendance grant.");
  return {studentProgress, attendance, assessment, bind(accounts) {
    const matched = new Set(accounts.filter(a=>pins.get(a.identifier)===a.id).map(a=>a.identifier));
    return (identifier,password,mfa,code) => matched.has(identifier)
      ? verify(identifier,password,mfa,code) : Promise.resolve(null);
  }};
}
type Client = Pick<SupabaseClient, "auth">;
export function bindings(raw: unknown): Binding[] {
  if (!Array.isArray(raw) || !raw.length || raw.length > DIRECTORY_LIMIT)
    throw Error("Invalid sandbox directory");
  const identifiers = new Set(),
    subjects = new Set(),
    emails = new Set();
  for (const row of raw) {
    if (
      !row ||
      typeof row.identifier !== "string" ||
      normalizeIdentifier(row.identifier) !== row.identifier ||
      typeof row.subject !== "string" ||
      !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(row.subject) ||
      typeof row.email !== "string" ||
      !/^[^@\s]+@[^@\s]+$/.test(row.email) ||
      subjects.has(row.subject) ||
      identifiers.has(row.identifier) ||
      emails.has(row.email.toLowerCase())
    )
      throw Error("Invalid sandbox binding");
    identifiers.add(row.identifier);
    subjects.add(row.subject);
    emails.add(row.email.toLowerCase());
  }
  return raw;
}
// A new, non-persisting client per attempt. Provider credentials never reach the browser.
export function sandboxProvider(
  rows: Binding[],
  client: () => Client,
): Provider {
  const byId = new Map(rows.map((b) => [b.identifier, b]));
  return async (identifier, password, needsMfa, code) => {
    const binding = byId.get(identifier);
    if (!binding) return null;
    const auth = client().auth;
    try {
      const login = await auth.signInWithPassword({
        email: binding.email,
        password,
      });
      if (login.error || !login.data.session) return null;
      const subject = await auth.getUser(login.data.session.access_token);
      if (
        subject.error ||
        subject.data.user.id !== binding.subject ||
        subject.data.user.email?.toLowerCase() !==
          binding.email.toLowerCase() ||
        !subject.data.user.email_confirmed_at
      )
        return null;
      const factors =
        subject.data.user.factors?.filter((f) => f.status === "verified") ?? [];
      if (needsMfa || factors.length) {
        const factor = factors.find((f) => f.factor_type === "totp");
        if (!factor) return null;
        if (typeof code !== "string" || !/^\d{6}$/.test(code)) return "mfa";
        const challenge = await auth.mfa.challengeAndVerify({
          factorId: factor.id,
          code,
        });
        if (challenge.error) return "mfa";
        const verified = await auth.getUser(challenge.data.access_token);
        const level = await auth.mfa.getAuthenticatorAssuranceLevel(
          challenge.data.access_token,
        );
        if (
          verified.error ||
          verified.data.user.id !== binding.subject ||
          verified.data.user.email?.toLowerCase() !== binding.email.toLowerCase() ||
          !verified.data.user.email_confirmed_at ||
          level.error ||
          level.data.currentLevel !== "aal2"
        )
          return null;
      }
      return "verified";
    } catch {
      return null;
    } finally {
      try {
        await auth.signOut({ scope: "local" });
      } catch {
        /* Client and tokens are discarded. */
      }
    }
  };
}
export function fromSandbox(
  url: string | undefined,
  key: string | undefined,
  raw: unknown,
): Provider {
  if (
    !url ||
    !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) ||
    !key?.startsWith("sb_publishable_")
  )
    throw Error("Missing sandbox configuration");
  return sandboxProvider(bindings(raw), () => providerClient(url,key));
}

export function providerClient(url:string, key:string) {
  return createClient(url, key, {
      global: {fetch: (input, init) => fetch(input, {
        ...init, redirect:"error", cache:"no-store", signal:AbortSignal.timeout(10000),
      })},
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    });
}
