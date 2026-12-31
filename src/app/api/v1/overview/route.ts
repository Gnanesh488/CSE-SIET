import type { NextRequest } from "next/server";
import {
  checkOrigin,
  COOKIE,
  getStore,
  json,
  readBody,
  sessionToken,
} from "@/server/auth/runtime";
import { RecordError } from "@/server/records/register";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const denied = () => json({ error: "Refresh your session." }, 403);
export async function GET(request: NextRequest) {
  const began = performance.now();
  const store = await getStore();
  const loaded = performance.now();
  const s = store?.overview(
    request.cookies.get(COOKIE)?.value,
    request.headers.get("x-csrf-token") ?? "",
  );
  if (!s) return denied();
  const response = json(s);
  response.headers.set("Server-Timing",
    "store;dur=" + (loaded-began).toFixed(2) +
    ", dashboard;dur=" + (performance.now()-loaded).toFixed(2));
  return response;
}
export async function POST(request: Request) {
  const store = await getStore(),
    token = await sessionToken(),
    csrf = request.headers.get("x-csrf-token"),
    session = store?.read(token);
  if (
    !store ||
    store.external ||
    !checkOrigin(request) ||
    !session ||
    !csrf ||
    session.csrf !== csrf ||
    session.active.role !== "hod"
  )
    return denied();
  try {
    const body = await readBody(request, 65536);
    if (!body) return json({ error: "Invalid selection." }, 400);
    return json(await store.updateOverview(token, csrf, body));
  } catch (e) {
    return e instanceof RecordError
      ? json({ error: e.message }, 400)
      : json(
          { error: "Change unavailable. Reload and check the directory." },
          503,
        );
  }
}
