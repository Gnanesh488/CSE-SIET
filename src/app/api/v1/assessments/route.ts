import {
  checkOrigin,
  getStore,
  json,
  readBody,
  sessionToken,
} from "@/server/auth/runtime";
import { RecordError } from "@/server/records/register";
import { MAX_FILE } from "@/server/records/files";
import { template, parseMarks, workbook } from "@/server/assessments/excel";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
function fail(e: unknown) {
  return e instanceof RecordError
    ? json({ error: e.message }, 400)
    : json({ error: "Assessments unavailable. Please retry." }, 503);
}
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams,
      store = await getStore(),
      token = await sessionToken();
    const v = store?.assessments(token);
    if (!v) return json({ error: "Access denied." }, 403);
    if (!params.has("xlsx")) return json(v);
    const course = v.courses.find((x) => x.id === params.get("course"));
    const id = params.get("component");
    const sheet = course?.components.find((x) => String(x.index) === id);
    if (
      (params.has("course") && !course) ||
      (id !== null &&
        (!sheet ||
          !course ||
          v.mode !== "faculty" ||
          !Object.values(sheet.rows).some((r) => r.editable)))
    )
      return json({ error: "Access denied." }, 403);
    const file =
      sheet && course
        ? await template(course, sheet)
        : await workbook(v, course);
    return new Response(new Uint8Array(file), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Cache-Control": "no-store",
        "Content-Disposition":
          'attachment; filename="SIET-assessments-' +
          (id ? "template" : "report") +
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
      v = store?.assessments(token);
    if (
      !store ||
      !session ||
      !v ||
      !checkOrigin(request) ||
      csrf !== session.csrf
    )
      return json({ error: "Request denied." }, 403);
    const p = new URL(request.url).searchParams;
    if (p.has("import")) {
      const course = v.courses.find((x) => x.id === p.get("course"));
      const sheet = course?.components.find(
        (x) => String(x.index) === p.get("component"),
      );
      if (v.mode !== "faculty" || !course || !sheet || !request.body)
        return json({ error: "Import denied." }, 403);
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
      const marks = await parseMarks(course, sheet, Buffer.concat(parts));
      if (
        store.assessments(token)?.courses.find((x) => x.id === course.id)
          ?.base !== course.base ||
        store.read(token)?.csrf !== csrf
      )
        return json({ error: "Reload the session." }, 409);
      return json({ marks, base: course.base });
    }
    const b = await readBody(request, 262144);
    if (!b) return json({ error: "Invalid assessments request." }, 400);
    return json(await store.updateAssessments(token, csrf, b));
  } catch (e) {
    return fail(e);
  }
}
