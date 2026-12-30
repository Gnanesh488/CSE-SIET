import { checkOrigin, getStore, json, readBody } from "@/server/auth/runtime";
export async function POST(request: Request) {
  const store = await getStore();
  if (!store || store.external || !checkOrigin(request))
    return json({ error: "Request unavailable." }, 403);
  const body = await readBody(request);
  if (
    !body ||
    Object.keys(body).some(
      (k) => !["identifier", "token", "password", "code"].includes(k),
    ) ||
    !(await store.recover(body.identifier, body.token, body.password, body.code))
  )
    return json(
      {
        error:
          "Check the recovery code, password length and authenticator code.",
      },
      400,
    );
  return json({ message: "Password changed. Sign in again." });
}
