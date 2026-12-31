import { getStore, json } from "@/server/auth/runtime";
export const dynamic = "force-dynamic";

// Availability of the configured workspace only. Never treat a successful
// application boot or a synthetic workspace as institutional release approval.
export async function GET() {
  const store = await getStore().catch(() => null);
  return store
    ? json({ ready:true, scope:"synthetic" })
    : json({ ready:false, scope:"unavailable" },503);
}
