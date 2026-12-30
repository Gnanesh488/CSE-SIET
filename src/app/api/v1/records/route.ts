import { thumbnail } from "@/server/records/photo";
import {
  checkOrigin,
  getStore,
  json,
  readBody,
  sessionToken,
} from "@/server/auth/runtime";
import { kindOf, RecordError, requireThat } from "@/server/records/register";
import { access } from "@/shared/records";
import { decode, MAX_FILE, template } from "@/server/records/files";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
function failure(e: unknown) {
  return e instanceof RecordError
    ? json({ error: e.message }, 400)
    : json({ error: "Records unavailable. Please retry." }, 503);
}
export async function GET(request: Request) {
  try {
    const store = await getStore(),
      token = await sessionToken();
    const session = store?.read(token);
    if (!store || store.external || !session || !access(session.active))
      return json({ error: "Access denied." }, 403);
    const kind = new URL(request.url).searchParams.get("template");
    if (kind !== null) {
      if (access(session.active) !== "review")
        return json({ error: "Access denied." }, 403);
      const file = await template(kindOf(kind));
      return new Response(new Uint8Array(file), {
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition":
            'attachment; filename="SIET-' + kind + '-template.xlsx"',
          "Cache-Control": "no-store",
        },
      });
    }
    return json(store.records(token));
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: Request) {
  try {
    const store = await getStore(),
      token = await sessionToken(),
      session = store?.read(token);
    const csrf = request.headers.get("x-csrf-token") ?? "";
    if (
      !store ||
      store.external ||
      !session ||
      !access(session.active) ||
      !checkOrigin(request) ||
      csrf !== session.csrf
    )
      return json({ error: "Request denied." }, 403);
    const url = new URL(request.url);
    const photo = url.searchParams.has("photo");
    if (url.searchParams.has("preview") || photo) {
      if (access(session.active) !== (photo ? "own" : "review"))
        return json({ error: "Access denied." }, 403);
      const reader = request.body?.getReader();
      requireThat(reader, "Empty file.");
      const chunks: Uint8Array[] = [];
      let length = 0;
      while (true) {
        const result = await reader.read();
        if (result.done) break;
        length += result.value.length;
        if (length > MAX_FILE) {
          await reader.cancel();
          return json({ error: "Files must be at most 512 KiB." }, 413);
        }
        chunks.push(result.value);
      }
      if (photo) {
        const image = await thumbnail(Buffer.concat(chunks));
        return json(
          await store.changeRecords(token, csrf, {
            action: "photo",
            id: url.searchParams.get("photo"),
            revision: Number(url.searchParams.get("revision")),
            thumbnail: image,
          }),
        );
      }
      const kind = kindOf(url.searchParams.get("preview"));
      const rows = await decode(
        kind,
        url.searchParams.get("format") ?? "",
        Buffer.concat(chunks),
      );
      return json(await store.preview(token, csrf, kind, rows));
    }
    const body = await readBody(request, 16384);
    requireThat(
      body && body.action !== "photo" && !("thumbnail" in body),
      "Invalid request.",
    );
    return json(await store.changeRecords(token, csrf, body));
  } catch (e) {
    return failure(e);
  }
}
