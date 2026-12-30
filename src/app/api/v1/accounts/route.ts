import {
  checkOrigin,
  getStore,
  json,
  readBody,
  sessionToken,
} from "@/server/auth/runtime";
export const dynamic = "force-dynamic";
export async function GET() {
  const result = (await getStore())?.directory(await sessionToken());
  return result ? json(result) : json({ error: "Access denied." }, 403);
}
export async function POST(request: Request) {
  const store = await getStore();
  if (!store || !checkOrigin(request))
    return json({ error: "Access denied." }, 403);
  const token = await sessionToken();
  const body = await readBody(request);
  if (
    !body ||
    Object.keys(body).some(
      (k) =>
        ![
          "action",
          "identifier",
          "role",
          "name",
          "reason",
          "revision",
          "scope",
          "expires",
          "grantId",
        ].includes(k),
    )
  )
    return json({ error: "Invalid request." }, 400);
  if (!(await store.manage(token, request.headers.get("x-csrf-token") ?? "", body)))
    return json(
      {
        error:
          "Change denied. Check the identifier, role, scope and expiry, or refresh the directory. Sign in again for privileged changes.",
      },
      403,
    );
  return json(store.directory(token));
}
