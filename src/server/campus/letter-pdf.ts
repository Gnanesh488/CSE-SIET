import qrcode from "qrcode-generator";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { Fields } from "@/shared/records";
import { hostedOrigin } from "../auth/hosting";
import { validOrigin } from "../auth/domain";

export async function renderLetter(v: Fields, origin: string) {
  if (!validOrigin(origin) && origin !== hostedOrigin(process.env)) throw Error("Unconfigured sample origin");
  const link = origin + "/verify?id=" + v.id;
  const qr = qrcode(0, "M");
  qr.addData(link);
  qr.make();
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.09, 0.19, 0.3),
    green = rgb(0.02, 0.4, 0.37);
  const text = [
    v.heading,
    v.name,
    v.identifier,
    v.details,
    v.type,
    v.body,
    v.signatory,
    v.seal,
  ].join("");
  const chars = font.getCharacterSet();
  // Preserve names and regional text when the built-in PDF fonts cannot represent them.
  if (
    [...text].some((c) => !chars.includes(c.codePointAt(0)!) && !/\s/.test(c))
  ) {
    const escape = (s: string) =>
      s.replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
    const html =
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; style-src &apos;unsafe-inline&apos;"><title>SIET sample</title><style>body{font:16px/1.65 sans-serif;max-width:720px;margin:36px auto;padding:30px;border-top:8px solid teal;color:#153650;overflow-wrap:anywhere}p{white-space:pre-wrap}</style><small>DEVELOPMENT SAMPLE · NO OFFICIAL VALIDITY</small><h2>' +
      escape(v.heading) +
      "</h2>" +
      escape(v.number + " · " + v.date) +
      "<h1>" +
      escape(v.type) +
      "</h1><b>" +
      escape(v.name + " / " + v.identifier) +
      "</b><p>" +
      escape(v.details + "\n\n" + v.body) +
      "</p><hr>" +
      escape(v.signatory + " · " + v.seal) +
      "<br>" +
      qr.createSvgTag(3, 16) +
      "<br>" +
      escape(link) +
      "</html>";
    return { bytes: Buffer.from(html), ext: "html" };
  }
  const wrap = (s: string, size: number, width = 470) => {
    const result: string[] = [];
    for (const line of s.replace(/\r/g, "").replace(/\t/g, " ").split("\n")) {
      let row = "";
      for (const word of line.split(/\s+/)) {
        if (row && bold.widthOfTextAtSize(row + " " + word, size) > width) {
          result.push(row);
          row = "";
        }
        if (row) row += " ";
        for (const ch of word) {
          if (bold.widthOfTextAtSize(row + ch, size) > width) {
            result.push(row);
            row = "";
          }
          row += ch;
        }
      }
      result.push(row);
    }
    return result;
  };
  const lines = wrap(v.body, 12);
  if (lines.length > 120) throw Error("Too many lines");
  const count = Math.ceil(lines.length / 19);
  for (let n = 0; n < count; n++) {
    const page = pdf.addPage([595, 842]);
    const draw = (
      s: string,
      y: number,
      size = 11,
      heavy = false,
      color = ink,
    ) => page.drawText(s, { x: 56, y, size, font: heavy ? bold : font, color });
    page.drawRectangle({ x: 0, y: 828, width: 595, height: 14, color: green });
    draw(
      "SIET   /   CSE                                      DEVELOPMENT SAMPLE   ·   NO OFFICIAL VALIDITY",
      780,
      10,
      true,
      green,
    );
    wrap(v.heading, 15).forEach((s, i) => draw(s, 743 - i * 19, 15, true));
    draw(
      v.number +
        "     /     " +
        v.date +
        "     /     " +
        (n + 1) +
        " of " +
        count,
      674,
      10,
    );
    draw(v.type, 624, 23, true);
    wrap(v.name + "   /   " + v.identifier, 13).forEach((s, i) =>
      draw(s, 584 - i * 17, 13, true),
    );
    wrap(v.details, 11).forEach((s, i) => draw(s, 530 - i * 14));
    lines
      .slice(n * 19, n * 19 + 19)
      .forEach((s, i) => draw(s, 480 - i * 17, 12));
    page.drawRectangle({ x: 56, y: 154, width: 480, height: 1, color: green });
    wrap(v.signatory + "   /   " + v.seal, 10, 340).forEach((s, i) =>
      draw(s, 126 - i * 13, 10, true),
    );
    draw("Verification ID", 64, 10, true, green);
    draw(v.id, 48, 10);
    const scale = 88 / qr.getModuleCount();
    for (let r = 0; r < qr.getModuleCount(); r++)
      for (let c = 0; c < qr.getModuleCount(); c++)
        if (qr.isDark(r, c))
          page.drawRectangle({
            x: 438 + c * scale,
            y: 137 - (r + 1) * scale,
            width: scale + 0.04,
            height: scale + 0.04,
          });
  }
  return { bytes: await pdf.save(), ext: "pdf" };
}
