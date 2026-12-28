import { COOKIE, checkOrigin, getStore, json, readBody, sessionToken } from "@/server/auth/runtime";
export const runtime = "nodejs";
export async function POST(request: Request) {
  const store = getStore();
  if (!store) return json({ error: "Authentication is not configured." }, 503);
  if (!checkOrigin(request)) return json({ error: "Origin not permitted." }, 403);
  const body = await readBody(request);
  if (!body || Object.keys(body).some(key => !["identifier", "password"].includes(key))) return json({ error: "Invalid request." }, 400);
  const result = await store.login(body.identifier, body.password);
  if (result === "rate-limit") return json({ error: "Too many attempts. Try again shortly." }, 429);
  if (!result) return json({ error: "Invalid identifier or password." }, 401);
  const previousToken = await sessionToken();
  const previous = store.read(previousToken);
  if (previous) store.logout(previousToken, previous.csrf);
  const response = json(result.session);
  response.cookies.set(COOKIE, result.token, { httpOnly: true, sameSite: "strict", secure: false, path: "/", maxAge: 8 * 60 * 60 });
  return response;
}
