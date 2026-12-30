import ExcelJS from "exceljs";
import JSZip from "jszip";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { requireThat as check } from "../records/register";
import { type Snapshot, type Format, type Home } from "@/shared/reports";
import { hash } from "../campus/core";
const xml = (s: string) => s.replace(/[&<>]/g, c => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;"
})[c]!);
const caption = (s: Snapshot) => [s.heading, s.title, s.header, s.source + " · " + s.scope, s.generated + " IST · " + s.reference, ...s.warnings].filter(Boolean);
const notes = (s: Snapshot) => [...s.totals, s.footer, s.signature ? "Signatory field · " + s.signature + " ____________________" : "", "Synthetic review copy · SIET"].filter(Boolean);
export function csv(s: Snapshot) {
  const cell = (v: string) => '"' + (/^[\s\uFEFF]*[=+@-]|^[\r\t\n]/.test(v) ? "'" : "") + v.replaceAll('"', '""') + '"';
  return Buffer.from("\uFEFF" + [s.columns, ...s.rows].map(row => row.map(cell).join(",")).join("\r\n") + "\r\n");
}
async function workbook(s: Snapshot) {
  const book = new ExcelJS.Workbook();
  const page = book.addWorksheet("Report", {
    views: [{
      state: "frozen",
      ySplit: 1
    }]
  });
  page.addRow(s.columns);
  for (const row of s.rows) page.addRow(row);
  page.autoFilter = {
    from: {
      row: 1,
      column: 1
    },
    to: {
      row: 1,
      column: s.columns.length
    }
  };
  const info = book.addWorksheet("Source and checks");
  info.addRow(["SIET · Report details"]);
  for (const t of [...caption(s), ...notes(s)]) info.addRow([t]);
  for (const tab of [page, info]) {
    tab.columns.forEach(c => {
      c.width = tab === page ? 26 : 92;
      c.alignment = {
        wrapText: true,
        vertical: "top"
      };
    });
    const row = tab.getRow(1);
    row.font = {
      bold: true,
      color: {
        argb: "FFFFFFFF"
      }
    };
    row.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: {
        argb: "FF12324B"
      }
    };
    row.height = 24;
    tab.pageSetup = {
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0
    };
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}
// Give wide documents a common key even when the first data column repeats.
function numbered(s: Snapshot): Snapshot {
  if (s.columns.length <= 6) return s;
  return {
    ...s,
    columns: ["Row", ...s.columns],
    rows: s.rows.map((row, i) => [String(i + 1), ...row]),
  };
}
function bands(s: Snapshot) {
  const groups: number[][] = [];
  for (let i = 0; i < s.columns.length; i += 6) {
    const indexes = s.columns.slice(i, i + 6).map((_, j) => i + j);
    if (i) indexes.unshift(0);
    groups.push(indexes);
  }
  return groups;
}
async function word(s: Snapshot) {
  const z = new JSZip();
  const schema = "http://schemas.openxmlformats.org/";
  z.file("[Content_Types].xml", '<Types xmlns="' + schema + 'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  z.file("_rels/.rels", '<Relationships xmlns="' + schema + 'package/2006/relationships"><Relationship Id="rId1" Type="' + schema + 'officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  function para(v: string, bold = false, size = 20, color = "15354A") {
    return '<w:p><w:r><w:rPr>' + (bold ? '<w:b/>' : '') + '<w:color w:val="' + color + '"/><w:sz w:val="' + size + '"/></w:rPr>' + v.split(/\r?\n/).map(line => '<w:t xml:space="preserve">' + xml(line) + '</w:t>').join('<w:br/>') + '</w:r></w:p>';
  }
  const body = bands(s).map((group, i) => {
    const width = Math.floor(15000 / group.length);
    const grid = group.map(() => '<w:gridCol w:w="' + width + '"/>').join("");
    const rows = [s.columns, ...s.rows].map((r, j) => '<w:tr>' + (j === 0 ? '<w:trPr><w:tblHeader/></w:trPr>' : '') + group.map(k => '<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="' + width + '"/><w:shd w:fill="' + (j === 0 ? "12324B" : j % 2 ? "EEF4F6" : "FFFFFF") + '"/></w:tcPr>' + para(r[k], !j, 18, j ? "15354A" : "FFFFFF") + '</w:tc>').join("") + '</w:tr>').join("");
    return (i ? '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' : '') + '<w:tbl><w:tblPr><w:tblW w:type="dxa" w:w="15000"/></w:tblPr><w:tblGrid>' + grid + '</w:tblGrid>' + rows + '</w:tbl>';
  }).join("");
  z.file("word/document.xml", '<w:document xmlns:w="' + schema + 'wordprocessingml/2006/main"><w:body>' + caption(s).map((t, i) => para(t, i < 2, i === 1 ? 32 : 20, i === 0 ? "08756C" : "15354A")).join("") + body + notes(s).map(t => para(t)).join("") + '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="720" w:right="850" w:bottom="720" w:left="850"/></w:sectPr></w:body></w:document>');
  return z.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE"
  });
}
async function pdf(s: Snapshot) {
  const doc = await PDFDocument.create(),
    font = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  doc.setTitle(s.title);
  const ink = rgb(.07, .19, .29),
    teal = rgb(.03, .45, .43),
    soft = rgb(.94, .97, .98),
    white = rgb(1, 1, 1);
  let page: ReturnType<typeof doc.addPage>,
    y = 0;
  const fold = (value: string, width: number, size = 9, strong = false) => {
    const lines: string[] = [];
    for (const paragraph of value.replaceAll("\t", " ").split(/\r?\n/)) {
      let line = "",
        w = 0;
      const face = strong ? bold : font;
      const measure = (text: string) => face.widthOfTextAtSize(text, size);
      for (const part of paragraph.match(/\s+|\S+/gu) ?? []) {
        const length = measure(part);
        if (line && w + length > width) {
          lines.push(line.trimEnd());
          line = "";
          w = 0;
        }
        if (!part.trim() && !line) continue;
        if (length <= width) {
          line += part;
          w += length;
          continue;
        }
        // Long identifiers and URLs can be wider than an entire column.
        for (const c of part) {
          const size = measure(c);
          if (w + size > width) {
            lines.push(line);
            line = "";
            w = 0;
          }
          line += c;
          w += size;
        }
      }
      lines.push(line.trimEnd());
    }
    return lines;
  };
  const write = (v: string, x: number, top: number, size = 9, strong = false, color = ink) => page.drawText(v, {
    x,
    y: top,
    size,
    font: strong ? bold : font,
    color
  });
  function start() {
    check(doc.getPageCount() < 500, "Limit this PDF to 500 pages using filters.");
    page = doc.addPage([842, 595]);
    page.drawRectangle({
      x: 30,
      y: 538,
      width: 50,
      height: 30,
      color: teal
    });
    write("SIET", 39, 547, 13, true, white);
    y = 554;
    for (const t of fold(s.heading, 700, 12, true)) {
      write(t, 92, y, 12, true);
      y -= 14;
    }
    y -= 16;
    for (const t of fold(s.title, 780, 16, true)) {
      write(t, 30, y, 16, true);
      y -= 19;
    }
    for (const v of caption(s).slice(2)) for (const t of fold(v, 780)) {
      write(t, 30, y);
      y -= 12;
    }
    y -= 4;
    write("Synthetic review copy    /    " + s.reference, 30, 19, 8, false, teal);
    write("Page " + doc.getPageCount(), 754, 19, 8);
  }
  for (const group of bands(s)) {
    const width = 782 / group.length;
    function draw(cells: string[][], header: boolean, odd = false, key = "") {
      while (cells.some(c => c.length)) {
        const height = Math.max(...cells.map(c => c.length)) * 12 + 9;
        if (y < 58 || y - height < 35 && height < 280 && y < 360) {
          start();
          if (!header) {
            labels();
            if (key && !cells[0].length) cells[0].push(key + " (cont.)");
          }
        }
        const take = Math.max(1, Math.min(Math.floor((y - 44) / 12), Math.max(...cells.map(c => c.length))));
        const used = take * 12 + 9;
        if (header || odd) page.drawRectangle({
          x: 30,
          y: y - used,
          width: 782,
          height: used,
          color: header ? ink : soft
        });
        cells.forEach((lines, k) => lines.splice(0, take).forEach((line, j) => write(line, 35 + k * width, y - 13 - j * 12, 9, header, header ? white : ink)));
        y -= used;
      }
    }
    function labels() {
      draw(group.map(k => fold(s.columns[k], width - 11, 9, true)), true);
    }
    start();
    labels();
    s.rows.forEach((row, i) => draw(group.map(k => fold(row[k], width - 11)), false, i % 2 === 0, s.columns[0] === "Row" ? row[0] : ""));
  }
  y -= 17;
  for (const v of notes(s).slice(0, -1)) for (const line of fold(v, 775)) {
    if (y < 40) start();
    write(line, 30, y, 9, false, teal);
    y -= 13;
  }
  return Buffer.from(await doc.save());
}
export async function render(s: Snapshot, format: Format): Promise<Buffer> {
  if (format === "csv") return csv(s);
  if (format === "xlsx") return workbook(s);
  if (format === "docx") return word(numbered(s));
  if (format === "pdf") {
    try {
      return await pdf(numbered(s));
    } catch (e) {
      if (e instanceof Error && e.message.includes("WinAnsi")) check(false, "For these characters use Word, Excel or browser Print to PDF.");
      throw e;
    }
  }
  const z = new JSZip();
  for (const kind of ["csv", "xlsx", "docx", "pdf"] as const) z.file("report." + kind, await render(s, kind));
  z.file("source.json", JSON.stringify({
    source: s.source,
    reference: s.reference,
    generated: s.generated,
    rows: s.rows.length,
    warnings: s.warnings
  }, null, 2));
  return z.generateAsync({
    type: "nodebuffer"
  });
}
export function calendarFile(entries: Home["dates"], now: number) {
  const clean = (v: string) => v.replaceAll("\\", "\\\\").replace(/\r?\n/g, "\\n").replace(/[,;]/g, m => "\\" + m).replaceAll("\r", "");
  const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SIET//Department Calendar//EN", "CALSCALE:GREGORIAN"];
  for (const d of entries) {
    const start = d.when.length === 10 ? "DTSTART;VALUE=DATE:" + d.when.replaceAll("-", "") : "DTSTART:" + stamp(Date.parse(d.when + "+05:30"));
    lines.push("BEGIN:VEVENT", "UID:" + hash(d) + "@siet.invalid", "DTSTAMP:" + stamp(now), start, "SUMMARY:" + clean(d.title), "CATEGORIES:" + clean(d.kind), "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return Buffer.from(lines.map(v => {
    let out = "",
      bytes = 0;
    for (const c of v) {
      const len = Buffer.byteLength(c);
      if (bytes + len > 74) {
        out += "\r\n ";
        bytes = 1;
      }
      out += c;
      bytes += len;
    }
    return out;
  }).join("\r\n") + "\r\n");
}
