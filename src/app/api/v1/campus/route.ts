import {
  configuredOrigin,
  checkOrigin,
  getStore,
  json,
  readBody,
  sessionToken,
} from "@/server/auth/runtime";
import { RecordError, requireThat as check } from "@/server/records/register";
import { decode } from "@/server/records/files";
import { attachments } from "@/server/campus/files";
import { importColumns, type Area } from "@/shared/campus";
import ExcelJS from "exceljs";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const denied = () =>
  json({ error: "Sign in again or switch to an authorized role." }, 403);
function failure(e: unknown) {
  return e instanceof RecordError
    ? json({ error: e.message }, 400)
    : json({ error: "Service unavailable. Refresh before trying again." }, 503);
}
function download(data: Uint8Array, name: string) {
  return new Response(new Uint8Array(data), {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Type": "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": 'attachment; filename="' + name + '"',
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams,
      area = params.get("area") as Area;
    const v = (await getStore())?.campus(
      await sessionToken(),
      request.headers.get("x-csrf-token") ?? "",
      area,
      params.get("date") ?? undefined,
    );
    if (!v) return denied();
    if (params.has("bundle")) {
      if (!["nba", "naac", "audits", "development"].includes(area)) return denied();
      const { evidenceZip } = await import("@/server/campus/evidence");
      return download(await evidenceZip(v.screen, v.downloads), area + "-evidence.zip");
    }
    if (params.has("file")) {
      const file = v.downloads.get(params.get("file")!);
      if (!file) return denied();
      if (file.certificate) {
        const { renderLetter } = await import("@/server/campus/letter-pdf");
        const output = await renderLetter(
          file.certificate,
          configuredOrigin()!,
        );
        return download(output.bytes, file.name.replace(/pdf$/, output.ext));
      }
      return download(Buffer.from(file.bytes, "base64"), file.name);
    }
    if (params.has("xlsx")) {
      if (area === "grievances") return denied();
      const book = new ExcelJS.Workbook();
      if (params.has("template")) {
        if (!v.screen.forms.some((f) => f.id.startsWith("import:")))
          return denied();
        book.addWorksheet("Results").addRow(importColumns);
      } else
        for (const [i, t] of v.screen.tables.entries()) {
          if (t.title === "Private counselling notes"||t.title==="Identified survey responses") continue;
          const sheet = book.addWorksheet(
            (i + 1 + " " + t.title).slice(0, 31),
            { views: [{ state: "frozen", ySplit: 1 }] },
          );
          sheet.addRow(t.columns);
          for (const r of t.rows) sheet.addRow(r);
        }
      if (!book.worksheets.length)
        return json({ error: "No rows to export." }, 400);
      for (const sheet of book.worksheets) {
        sheet.columns.forEach((c) => {
          c.width = 26;
          c.alignment = { vertical: "top", wrapText: true };
        });
        sheet.getRow(1).eachCell((c) => {
          c.font = { bold: true, color: { argb: "FFFFFFFF" } };
          c.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FF11384D" },
          };
        });
      }
      return download(
        new Uint8Array(await book.xlsx.writeBuffer()),
        area + ".xlsx",
      );
    }
    return json(v.screen);
  } catch (e) {
    return failure(e);
  }
}
export async function POST(request: Request) {
  try {
    const token = await sessionToken(),
      csrf = request.headers.get("x-csrf-token"),
      store = await getStore(),
      session = store?.read(token);
    if (
      !store ||
      store.external ||
      !session ||
      !csrf ||
      session.csrf !== csrf ||
      !checkOrigin(request)
    )
      return denied();
    const b = await readBody(request, 2400000);
    if (!b) return json({ error: "Invalid request or files too large." }, 400);
    if (b.preview === true) {
      if (
        session.active.role !== "hod" ||
        !store
          .campus(token, csrf, "exams")
          ?.screen.forms.some(
            (f) => f.id === b.command && f.id.startsWith("import:"),
          )
      )
        return denied();
      check(typeof b.data === "string" && typeof b.format === "string");
      const rows = await decode(
        "student",
        b.format,
        Buffer.from(b.data, "base64"),
        importColumns.map((key) => ({ key, label: key })),
      );
      check(
        rows.every(
          (r) => /^[A-Za-z0-9-]+$/.test(r.USN) && /^\d+(\.\d+)?$/.test(r.SEE),
        ),
        "Use one USN and numeric SEE mark per row.",
      );
      return json({
        rows: rows.map((r) => [r.USN, r.SEE].join(",")).join("\n"),
      });
    }
    return json(await store.changeCampus(token, csrf, b, await attachments(b.files)));
  } catch (e) {
    return failure(e);
  }
}
