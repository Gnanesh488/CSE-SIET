import { checkOrigin, getStore, json, readBody } from "@/server/auth/runtime";
export async function POST(request: Request) {
  const store = await getStore();
  if (!store || store.external || !checkOrigin(request))
    return json({ error: "Request unavailable." }, 403);
  const body = await readBody(request);
  if (
    !body ||
    Object.keys(body).length !== 1 ||
    typeof body.identifier !== "string"
  )
    return json({ error: "Invalid request." }, 400);
  await store.requestRecovery(body.identifier);
  return json(
    {
      message:
        "If eligible, a recovery code will be available in the private development outbox.",
    },
    202,
  );
}
