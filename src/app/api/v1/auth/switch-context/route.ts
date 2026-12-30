import { checkOrigin, getStore, json, readBody, sessionToken } from "@/server/auth/runtime";
export async function POST(request: Request) {
  const store = await getStore();
  if (!store || !checkOrigin(request)) return json({ error: "Request not permitted." }, 403);
  const token = await sessionToken();
  if (!store.read(token)) return json({ error: "Authentication required." }, 401);
  const body = await readBody(request);
  if (!body || typeof body.grantId !== "string" || Object.keys(body).length !== 1) return json({ error: "Invalid request." }, 400);
  const result = await store.switch(token, request.headers.get("x-csrf-token") ?? "", body.grantId);
  return result ? json(result) : json({ error: "Context change not permitted." }, 403);
}
