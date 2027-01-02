import { hostedOrigin, checkAuthSettings } from "./hosting";
import { hostedLogin } from "./hosted-auth";
import { providerClient, fromSandbox, linkedIdentity } from "./supabase";
import "server-only";
import { readFileSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { parseAccounts, syntheticEnabled, validOrigin } from "./domain";
import { randomUUID } from "node:crypto";
import { connection, type Connected } from "./connected";
import { database } from "./persistence";
import { SyntheticStore } from "./store";
export const demoMode = process.env.NODE_ENV === "development" && Boolean(process.env.SIET_DEMO_SESSION);
export const hosted = Boolean(hostedOrigin(process.env));
export const COOKIE = hosted ? "__Host-siet_cse" : demoMode ? "siet_demo_session" : "siet_dev_session";
const shared = globalThis as typeof globalThis & {
  sietSyntheticStore?: SyntheticStore;
  sietDatabase?: ReturnType<typeof connection>;
  sietDatabaseMode?: string;
  sietAuthCheckedUntil?: number;
  sietAuthProbe?: Promise<void>;
};
export function configuredOrigin() {
  if (process.env.SIET_HOSTED_DEMO) return hostedOrigin(process.env);
  const origin = process.env.SIET_DEV_ORIGIN;
  return syntheticEnabled(process.env) && validOrigin(origin) ? origin : null;
}
function sandbox() {
  const rows = JSON.parse(readFileSync(resolve("data/private/sandbox-bindings.json"), "utf8"));
  const verify = fromSandbox(process.env.SIET_SUPABASE_URL, process.env.SIET_SUPABASE_PUBLISHABLE_KEY, rows);
  return {rows,verify};
}
export async function getStore(): Promise<SyntheticStore | Connected | null> {
  if (!configuredOrigin()) return null;
  if (hosted && (shared.sietAuthCheckedUntil ?? 0) <= Date.now()) {
    shared.sietAuthProbe ??= checkAuthSettings(process.env)
      .then(()=>{ shared.sietAuthCheckedUntil = Date.now()+60000; })
      .finally(()=>{ shared.sietAuthProbe=undefined; });
    try { await shared.sietAuthProbe; } catch { return null; }
  }
  const storage = hosted ? "supabase-preview" : process.env.SIET_STORAGE_MODE ?? "local";
  const demo = process.env.SIET_DEMO_SESSION;
  const notices = process.env.SIET_NOTICE_MODE ?? "simulate";
  if (notices !== "simulate" && (notices !== "sandbox" || storage !== "supabase-preview" ||
      process.env.SIET_REPORT_WORKER !== "external")) throw Error("Incompatible notice configuration.");
  if (demo && (storage !== "local" || process.env.SIET_IDENTITY_MODE !== "local" ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(demo))) return null;
  if (storage === "supabase-preview") {
    const mode = hosted ? "hosted-demo" : process.env.SIET_IDENTITY_MODE ?? "local";
    const registers = mode === "supabase-academics" ? "academics" : mode === "supabase-attendance";
    const linked = mode === "supabase-dashboard" || registers;
    if (registers && (!process.env.SIET_STORAGE_BUCKET || process.env.SIET_NOTICE_TOKEN ||
        process.env.SIET_NOTICE_URL)) throw Error("Use a private bucket and separate notice worker.");
    if ((!hosted && !linked && mode !== "local") || shared.sietSyntheticStore ||
        (linked && process.env.SIET_REPORT_WORKER !== "external") ||
        (shared.sietDatabase && shared.sietDatabaseMode !== mode))
      throw Error("Incompatible preview storage configuration.");
    if (!shared.sietDatabase) {
      const auth = linked ? sandbox() : undefined;
      const url = process.env.SIET_SUPABASE_URL!;
      const verify = hosted ? hostedLogin(providerClient(url,process.env.SIET_STORAGE_SERVICE_KEY!),
        () => providerClient(url,process.env.SIET_SUPABASE_PUBLISHABLE_KEY!)) : undefined;
      const connect = connection(database(process.env),auth ? linkedIdentity(auth.rows,auth.verify,
        process.env.SIET_LINKED_STUDENT_PROGRESS === "1",registers) : undefined, Date.now, verify);
      shared.sietDatabaseMode = mode;
      shared.sietDatabase = connect;
      if (process.env.SIET_REPORT_WORKER === "external") return connect();
      const timer = setInterval(async () => {
        try { await (await connect()).runDueReports(); }
        catch { console.error("Scheduled reports unavailable. Retrying on the next tick."); }
      }, 60000);
      timer.unref();
    }
    if (hosted) return shared.sietDatabase().catch(()=>null);
    return shared.sietDatabase();
  }
  if (storage !== "local" || shared.sietDatabase) throw Error("Unknown or changed storage mode.");
  try {
    const mode = process.env.SIET_IDENTITY_MODE ?? "local";
    if (!["local", "supabase-sandbox"].includes(mode)) return null;
    if (
      shared.sietSyntheticStore &&
      shared.sietSyntheticStore.external !== (mode === "supabase-sandbox")
    )
      return null;
    if (!shared.sietSyntheticStore) {
      const provider = mode === "supabase-sandbox" ? sandbox().verify : undefined;
      const directory = demo ? resolve("data/private/demos", demo) : resolve("data/private");
      const file = resolve(directory, "identity-v2.json");
      const state = JSON.parse(readFileSync(file, "utf8"));
      if (!Array.isArray(state.audit)) return null;
      shared.sietSyntheticStore = new SyntheticStore(
        parseAccounts(state.accounts),
        Date.now,
        (next, messages) => {
          const dir = resolve(directory, "outbox");
          if (messages.length) mkdirSync(dir, { recursive: true, mode: 0o700 });
          for (const msg of messages) {
            const path = resolve(
              dir,
              Date.now() + "-" + randomUUID() + ".json",
            );
            writeFileSync(path, JSON.stringify(msg), {
              flag: "wx",
              mode: 0o600,
            });
          }
          const temp = file + "." + randomUUID();
          writeFileSync(temp, JSON.stringify(next), {
            flag: "wx",
            mode: 0o600,
          });
          renameSync(temp, file);
        },
        state.audit,
        provider,
        state.register,
        state.academics,
        state.courses,
        state.calendar,
        state.attendance,
        state.assessments,
        state.campus,
        state.reporting,
      );
      if (!provider) {
        const instance = shared.sietSyntheticStore;
        const timer = setInterval(() => {
          if (shared.sietSyntheticStore !== instance) return clearInterval(timer);
          try { instance.runDueReports(); }
          catch { console.error("Could not persist scheduled reports. Retrying on the next tick."); }
        }, 60000);
        timer.unref();
      }
    }
    return shared.sietSyntheticStore;
  } catch {
    return null;
  }
}
export async function sessionToken() {
  return (await cookies()).get(COOKIE)?.value;
}
export async function getSession() {
  return (await getStore())?.read(await sessionToken()) ?? null;
}
export function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}
export function checkOrigin(request: Request) {
  return (
    !!configuredOrigin() && request.headers.get("origin") === configuredOrigin()
  );
}
export async function readBody(
  request: Request,
  limit = 4096,
): Promise<Record<string, unknown> | null> {
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
      "application/json" ||
    !request.body
  )
    return null;
  try {
    const reader = request.body.getReader();
    let total = 0;
    const chunks: Uint8Array[] = [];
    for (;;) {
      const result = await reader.read();
      if (result.done) break;
      total += result.value.length;
      if (total > limit) {
        await reader.cancel();
        return null;
      }
      chunks.push(result.value);
    }
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
