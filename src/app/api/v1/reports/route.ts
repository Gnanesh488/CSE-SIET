import { checkOrigin, getStore, json, readBody, sessionToken } from "@/server/auth/runtime";
import { RecordError } from "@/server/records/register";
import { calendarFile, render } from "@/server/reports/files";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
function file(data: Buffer, name: string) {
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": 'attachment; filename="' + name + '"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox"
    }
  });
}
export async function POST(request: Request) {
  const store = await getStore(),
    token = await sessionToken(),
    session = store?.read(token),
    csrf = request.headers.get("x-csrf-token");
  if (!store || store.external || !session || !csrf || csrf !== session.csrf || !checkOrigin(request)) return json({
    error: "Sign in again to refresh permissions."
  }, 403);
  try {
    const b = await readBody(request, 65536);
    if (!b) return json({
      error: "Invalid report request."
    }, 400);
    if (b.action === "preview") return json(await store.reportCentre(token, csrf, b.spec));
    if (b.action === "calendar") return file(calendarFile(store.reportDates(token, csrf), Date.now()), "SIET-calendar.ics");
    if (b.action === "bulk") {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      const reports = await store.reportBatch(token, csrf, b);
      for (const [i, run] of reports.entries()) zip.file(i + 1 + "-" + run.reference + "." + run.format, await render(run.report, run.format));
      zip.file("index.json", JSON.stringify(reports.map(t => ({
        title: t.title,
        reference: t.reference,
        rows: t.count,
        version: t.version
      })), null, 2));
      const bytes = await zip.generateAsync({
        type: "nodebuffer"
      });
      if (store.read(token)?.csrf !== csrf) return json({
        error: "Your active role changed."
      }, 403);
      return file(bytes, "SIET-report-batch.zip");
    }
    const output = await store.reportAction(token, csrf, b);
    if (!output) return json({
      ok: true
    });
    const bytes = await render(output.report, output.format);
    if (store.read(token)?.csrf !== csrf) return json({
      error: "Your active role changed."
    }, 403);
    return file(bytes, "SIET-" + output.reference + "." + output.format);
  } catch (e) {
    return e instanceof RecordError ? json({
      error: e.message
    }, 400) : json({
      error: "Report unavailable. Check the source, format and storage."
    }, 503);
  }
}
