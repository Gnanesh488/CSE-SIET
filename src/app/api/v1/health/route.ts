import { getStore, json } from "@/server/auth/runtime";
export const dynamic = "force-dynamic";
export function GET() {
  return json({ status: "ok", release: "2.0.0-dev.1", authentication: getStore() ? "synthetic-development" : "disabled", database: "not-connected" });
}
