import ExcelJS from "exceljs";
import { parse } from "csv-parse/sync";
import { fromBuffer } from "yauzl";
import { fields, type Kind, type Fields, type Field } from "@/shared/records";
import { RecordError, requireThat } from "./register";

export const MAX_FILE = 512 * 1024;
export async function template(kind: Kind) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet(kind === "student" ? "Students" : "Faculty", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  sheet.columns = fields[kind].map((c) => ({
    header: c.label,
    key: c.key,
    width: Math.max(20, c.label.length + 5),
    style: { numFmt: "@" },
  }));
  const header = sheet.getRow(1);
  header.height = 30;
  header.eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF12384D" },
    };
    c.alignment = { vertical: "middle", indent: 1 };
  });
  for (const [index, column] of fields[kind].entries()) {
    if (column.options)
      for (let r = 2; r <= 251; r++)
        sheet.getCell(r, index + 1).dataValidation = {
          type: "list",
          allowBlank: false,
          formulae: ['"' + column.options.join(",") + '"'],
          showErrorMessage: true,
          error: "Choose a listed value.",
        };
  }
  return book.xlsx.writeBuffer();
}
// Bound the actual expanded input before passing the workbook to ExcelJS.
export async function inspectZip(bytes: Buffer) {
  return new Promise<void>((resolve, reject) => {
    fromBuffer(
      bytes,
      { lazyEntries: true, strictFileNames: true },
      (err, zip) => {
        if (err || !zip) return reject(new Error("Unreadable ZIP"));
        let total = 0,
          count = 0;
        const fail = () => {
          zip.close();
          reject(new Error("Unsupported XLSX content"));
        };
        zip.on("error", fail);
        zip.on("entry", (entry) => {
          if (
            ++count > 100 ||
            entry.isEncrypted() ||
            /vbaProject|externalLinks|embeddings/i.test(entry.fileName) ||
            entry.uncompressedSize + total > 4194304
          )
            return fail();
          zip.openReadStream(entry, (error, stream) => {
            if (error || !stream) return fail();
            stream.on("error", fail);
            stream.on("data", (chunk: Buffer) => {
              total += chunk.length;
              if (total > 4194304) {
                stream.destroy();
                fail();
              }
            });
            stream.on("end", () => zip.readEntry());
          });
        });
        zip.on("end", () => {
          zip.close();
          resolve();
        });
        zip.readEntry();
      },
    );
  });
}
export async function decode(
  kind: Kind,
  format: string,
  bytes: Buffer,
  custom?: Field[],
): Promise<Fields[]> {
  requireThat(
    bytes.length > 0 && bytes.length <= MAX_FILE,
    "Choose a non-empty file up to 512 KiB.",
  );
  const cols = custom ?? fields[kind];
  const rows: string[][] = [];
  try {
    if (format === "csv") {
      const data: string[][] = parse(
        new TextDecoder("utf-8", { fatal: true }).decode(bytes),
        { bom: true, skip_empty_lines: true, max_record_size: 4096, to: 252 },
      );
      for (const row of data) rows.push(row);
    } else {
      requireThat(format === "xlsx", "Choose an .xlsx or .csv file.");
      await inspectZip(bytes);
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(
        bytes as unknown as Parameters<typeof book.xlsx.load>[0],
      );
      const sheet = book.worksheets[0];
      requireThat(
        book.worksheets.length === 1 && sheet.state === "visible",
        "Use one visible worksheet.",
      );
      requireThat(
        sheet.rowCount <= 251 && sheet.columnCount <= cols.length,
        "Use the template with up to 250 rows.",
      );
      sheet.eachRow((row, rowIndex) => {
        requireThat(
          !row.hidden && rowIndex === rows.length + 1,
          "Remove hidden rows and gaps.",
        );
        rows.push(
          cols.map((c, i) => {
            const cell = row.getCell(i + 1),
              v = cell.value;
            requireThat(
              !cell.isMerged && !sheet.getColumn(i + 1).hidden,
              "Remove merged or hidden cells.",
            );
            if (v == null) return "";
            if (c.date && v instanceof Date)
              return v.toISOString().slice(0, 10);
            requireThat(
              typeof v === "string" || typeof v === "number",
              "Use literal values without formulas, links or rich text.",
            );
            return String(v);
          }),
        );
      });
    }
  } catch (e) {
    if (e instanceof RecordError) throw e;
    throw new RecordError(
      "Unable to read file. Check the format, encoding and template structure.",
    );
  }
  const header = rows.shift();
  // Continue accepting the original eight-column faculty template.
  if (
    !custom &&
    kind === "faculty" &&
    header &&
    (header.length === cols.length - 1 ||
      (header.length === cols.length &&
        !header.at(-1) &&
        rows.every((r) => !r.at(-1))))
  ) {
    header[cols.length - 1] = cols[cols.length - 1].label;
    for (const row of rows) row[cols.length - 1] = "";
  }
  requireThat(
    header &&
      header.length === cols.length &&
      cols.every((c, i) => header[i].trim() === c.label),
    "Headers must match the downloaded template in order.",
  );
  requireThat(rows.length > 0 && rows.length <= 250, "Supply 1–250 rows.");
  return rows.map((row) =>
    Object.fromEntries(cols.map((c, i) => [c.key, row[i]])),
  );
}
