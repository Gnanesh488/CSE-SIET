import {
  COOKIE, hosted,
  checkOrigin,
  getStore,
  json,
  readBody,
  sessionToken,
} from "@/server/auth/runtime";
export const runtime = "nodejs";
export async function POST(request: Request) {
  const store = await getStore();
  if (!store) return json({ error: "Authentication is not configured." }, 503);
  if (!checkOrigin(request))
    return json({ error: "Origin not permitted." }, 403);
  const body = await readBody(request);
  if (
    !body ||
    Object.keys(body).some(
      (key) => !["identifier", "password", "code", "replacement"].includes(key),
    )
  )
    return json({ error: "Invalid request." }, 400);
  const result = await store.login(
    body.identifier,
    body.password,
    body.code,
    body.replacement,
  );
  if (result === "temporary")
    return json(
      { step: result, error: "Choose a new password for your first sign-in." },
      409,
    );
  if (result === "weak")
    return json(
      {
        step: "temporary",
        error: "Use a different password of 15–128 characters.",
      },
      400,
    );
  if (result === "mfa")
    return json(
      { step: result, error: "Enter a fresh code from your authenticator." },
      401,
    );
  if (result === "rate-limit")
    return json({ error: "Too many attempts. Try again shortly." }, 429);
  if (!result) return json({ error: "Invalid identifier or password." }, 401);
  const previousToken = await sessionToken();
  const previous = store.read(previousToken);
  if (previous) await store.logout(previousToken, previous.csrf);
  const response = json(result.session);
  response.cookies.set(COOKIE, result.token, {
    httpOnly: true,
    sameSite: "strict",
    secure: hosted,
    path: "/",
    maxAge: store.external ? 300 : 8 * 60 * 60,
  });
  return response;
}
