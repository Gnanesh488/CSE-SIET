import "server-only";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { parseAccounts, syntheticEnabled, validOrigin } from "./domain";
import { SyntheticStore } from "./store";
export const COOKIE = "siet_dev_session";
const shared = globalThis as typeof globalThis & { sietSyntheticStore?: SyntheticStore };
export function configuredOrigin() {
  const origin = process.env.SIET_DEV_ORIGIN;
  return syntheticEnabled(process.env) && validOrigin(origin) ? origin : null;
}
export function getStore(): SyntheticStore | null {
  if (!configuredOrigin()) return null;
  try {
    shared.sietSyntheticStore ??= new SyntheticStore(parseAccounts(JSON.parse(readFileSync(resolve("data/private/synthetic-accounts.json"), "utf8"))));
    return shared.sietSyntheticStore;
  } catch { return null; }
}
export async function sessionToken() { return (await cookies()).get(COOKIE)?.value; }
export async function getSession() { return getStore()?.read(await sessionToken()) ?? null; }
export function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
export function checkOrigin(request: Request) { return !!configuredOrigin() && request.headers.get("origin") === configuredOrigin(); }
export async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  if (!request.headers.get("content-type")?.startsWith("application/json") || !request.body) return null;
  try {
    const reader = request.body.getReader();
    let total = 0; const chunks: Uint8Array[] = [];
    for (;;) {
      const result = await reader.read();
      if (result.done) break;
      total += result.value.length;
      if (total > 4096) { await reader.cancel(); return null; }
      chunks.push(result.value);
    }
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    return body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : null;
  } catch { return null; }
}
