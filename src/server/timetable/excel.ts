import ExcelJS from "exceljs";
import { decode } from "../records/files";
import { columns, label, type Slot, type Timetable } from "@/shared/timetable";
import { requireThat as check } from "../records/register";
export async function spreadsheet(v: Timetable, edit: boolean) {
  const book = new ExcelJS.Workbook();
  const sh = book.addWorksheet(edit ? "Planning" : "Timetable", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  if (edit) {
    check(v.mode === "plan");
    sh.columns = Object.entries(columns).map(([key, header]) => ({
      key,
      header,
      width: key === "duty" ? 48 : key === "reason" ? 35 : 18,
      style: { numFmt: "@" },
    }));
    for (const r of v.plan!.rows) sh.addRow(r);
    if (v.choices.length) {
      const ids = v.choices.map((c) => c.key);
      // Notes list the available identifiers without placing instructional data in rows.
      sh.getCell("A1").note = ids
        .map((k, i) => label(v.choices[i]) + " = " + k)
        .join("\n")
        .slice(0, 30000);
    }
  } else {
    sh.columns = [
      "Date",
      "Start",
      "End",
      "Subject",
      "Class",
      "Part",
      "Lab",
      "Faculty",
      "Room",
      "Session",
    ].map((header) => ({
      header,
      width: header === "Subject" ? 42 : 22,
      style: { numFmt: "@" },
    }));
    for (const r of [...v.lessons].sort((a, b) =>
      (a.date + a.start).localeCompare(b.date + b.start),
    ))
      sh.addRow([
        r.date,
        r.start,
        r.end,
        r.title,
        r.section,
        r.part,
        r.lab,
        r.teacher,
        r.room,
        r.kind,
      ]);
  }
  sh.getRow(1).height = 25;
  sh.getRow(1).eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF10384C" },
    };
  });
  return book.xlsx.writeBuffer();
}
export async function importSlots(bytes: Buffer) {
  const rows = await decode(
    "student",
    "xlsx",
    bytes,
    Object.entries(columns).map(([key, label]) => ({
      key,
      label,
      date: key === "date",
    })),
  );
  return rows as Slot[];
}
