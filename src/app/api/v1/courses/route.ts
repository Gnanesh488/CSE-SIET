import {
  checkOrigin,
  getStore,
  json,
  readBody,
  sessionToken,
} from "@/server/auth/runtime";
import { RecordError } from "@/server/records/register";
import { courseAccess } from "@/shared/courses";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function GET() {
  const view = (await getStore())?.courses(await sessionToken());
  return view ? json(view) : json({ error: "Access denied." }, 403);
}
export async function POST(request: Request) {
  try {
    const store = await getStore(),
      token = await sessionToken(),
      session = store?.read(token);
    const csrf = request.headers.get("x-csrf-token"),
      mode = session && courseAccess(session.active);
    if (
      !store ||
      store.external ||
      !session ||
      !mode ||
      ["catalogue", "faculty"].includes(mode) ||
      !checkOrigin(request) ||
      csrf !== session.csrf
    )
      return json({ error: "Request denied." }, 403);
    const body = await readBody(request, 196608);
    if (!body)
      return json({ error: "Invalid request or payload too large." }, 400);
    if (
      (body.action !== "submit" && mode !== "review") ||
      (mode === "student" && body.kind !== "elective")
    )
      return json({ error: "Request denied." }, 403);
    return json(await store.updateCourses(token, csrf, body));
  } catch (e) {
    return e instanceof RecordError
      ? json({ error: e.message }, 400)
      : json({ error: "Courses unavailable. Refresh and retry." }, 503);
  }
}
