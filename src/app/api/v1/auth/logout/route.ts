import { COOKIE, hosted, checkOrigin, getStore, json, sessionToken } from "@/server/auth/runtime";
export async function POST(request: Request) {
  const store = await getStore();
  if (!store || !checkOrigin(request)) return json({ error: "Request not permitted." }, 403);
  if (!(await store.logout(await sessionToken(), request.headers.get("x-csrf-token") ?? ""))) return json({ error: "Session or request not permitted." }, 403);
  const response = json({ ok: true });
  response.cookies.set(COOKIE, "", { httpOnly: true, secure: hosted, sameSite: "strict", path: "/", maxAge: 0 });
  return response;
}
