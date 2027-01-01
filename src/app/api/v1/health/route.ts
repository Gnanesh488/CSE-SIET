import { version } from "../../../../../package.json";
import { getStore, json } from "@/server/auth/runtime";
export const dynamic = "force-dynamic";
export async function GET() {
  const remote = process.env.SIET_STORAGE_MODE === "supabase-preview";
  const store = await getStore().catch(() => null);
  if (remote && !store) return json({ status: "unavailable", ready:false, database: "unavailable" }, 503);
  return json({
    status: "ok",
    ready: Boolean(store),
    release: version,
    authentication: store?.external
      ? "supabase-sandbox"
      : store
        ? "synthetic-development"
        : "disabled",
    database: remote ? "supabase-preview" : "not-connected",
  });
}
