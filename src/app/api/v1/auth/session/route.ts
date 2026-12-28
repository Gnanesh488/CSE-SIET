import { getSession, json } from "@/server/auth/runtime";
export const dynamic = "force-dynamic";
export async function GET() {
  const session = await getSession();
  return session ? json(session) : json({ error: "Authentication required." }, 401);
}
