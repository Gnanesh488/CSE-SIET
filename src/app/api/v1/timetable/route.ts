import {
  checkOrigin,
  getStore,
  json,
  readBody,
  sessionToken,
} from "@/server/auth/runtime";
import { RecordError } from "@/server/records/register";
import { MAX_FILE } from "@/server/records/files";
import { spreadsheet, importSlots } from "@/server/timetable/excel";
import { timetableAccess } from "@/shared/timetable";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
function fail(e: unknown) {
  return e instanceof RecordError
    ? json({ error: e.message }, 400)
    : json({ error: "Timetable unavailable. Please retry." }, 503);
}
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams,
      store = await getStore(),
      token = await sessionToken();
    if (params.has("updates")) {
      const csrf = request.headers.get("x-csrf-token");
      const session = store?.read(token);
      if (!session || (csrf !== null && session.csrf !== csrf)) return json({error:"Refresh your session."},403);
      return json(store?.weekUpdates(token) ?? []);
    }
    const v = store?.schedule(token, params.get("week"));
    if (!v) return json({ error: "Access denied." }, 403);
    if (!params.has("xlsx")) return json(v);
    const edit = params.get("xlsx") === "plan";
    if (edit && v.mode !== "plan")
      return json({ error: "Access denied." }, 403);
    const file = await spreadsheet(v, edit);
    return new Response(new Uint8Array(file), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Cache-Control": "no-store",
        "Content-Disposition":
          'attachment; filename="SIET-' +
          (edit ? "draft" : "timetable") +
          "-" +
          v.week +
          '.xlsx"',
      },
    });
  } catch (e) {
    return fail(e);
  }
}
export async function POST(request: Request) {
  try {
    const store = await getStore(),
      token = await sessionToken(),
      session = store?.read(token);
    const csrf = request.headers.get("x-csrf-token"),
      mode = session && timetableAccess(session.active);
    if (
      !store ||
      store.external ||
      !session ||
      !(mode === "plan" || mode === "review") ||
      !checkOrigin(request) ||
      csrf !== session.csrf
    )
      return json({ error: "Request denied." }, 403);
    if (new URL(request.url).searchParams.has("import")) {
      if (mode !== "plan" || !request.body)
        return json({ error: "Import unavailable." }, 403);
      const reader = request.body.getReader(),
        parts: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        total += chunk.value.length;
        if (total > MAX_FILE) {
          await reader.cancel();
          return json({ error: "Use a workbook up to 512 KiB." }, 413);
        }
        parts.push(chunk.value);
      }
      return json({ rows: await importSlots(Buffer.concat(parts)) });
    }
    const b = await readBody(request, 262144);
    if (!b)
      return json({ error: "Invalid request or payload too large." }, 400);
    if (
      (mode === "review") !==
      ["publish", "return"].includes(String(b.action))
    )
      return json({ error: "Request denied." }, 403);
    return json(await store.updateSchedule(token, csrf, b));
  } catch (e) {
    return fail(e);
  }
}
