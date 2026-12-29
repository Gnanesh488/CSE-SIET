import ExcelJS from "exceljs";
import {
  reports,
  latest,
  type AttendanceView,
  type Filters,
  type Sheet,
  type Marks,
} from "@/shared/attendance";
import { decode } from "../records/files";
import { requireThat as check } from "../records/register";
function columns(s: Sheet) {
  return [
    { key: "usn", label: "USN" },
    { key: "version", label: "Session version" },
    ...s.periods.map((label, i) => ({ label, key: String(i) })),
  ];
}
function tab(
  book: ExcelJS.Workbook,
  name: string,
  header: string[],
  rows: (string | number)[][],
) {
  const sh = book.addWorksheet(name, {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  sh.columns = header.map((h) => ({
    header: h,
    width: Math.max(20, h.length + 4),
  }));
  sh.addRows(rows);
  sh.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sh.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF10384C" },
  };
}
export async function template(s: Sheet) {
  const book = new ExcelJS.Workbook();
  tab(
    book,
    "Attendance",
    columns(s).map((c) => c.label),
    s.roster.map((p) => [p.usn, s.base, ...(latest(s)[p.id] ?? "")]),
  );
  return book.xlsx.writeBuffer();
}
export async function parseMarks(s: Sheet, bytes: Buffer) {
  const rows = await decode("student", "xlsx", bytes, columns(s));
  check(
    rows.length === s.roster.length,
    "Supply every assigned student exactly once.",
  );
  const marks: Marks = {};
  for (const row of rows) {
    const p = s.roster.find((p) => p.usn === row.usn.trim());
    check(
      p && !marks[p.id] && row.version === s.base,
      "Use this session’s latest template with unique assigned USNs.",
    );
    marks[p.id] = s.periods
      .map((_, i) => {
        const mark = row[i].trim().toUpperCase();
        check(mark === "P" || mark === "A", "Enter P or A for every period.");
        return mark;
      })
      .join("");
  }
  return marks;
}
export async function workbook(v: AttendanceView, f: Filters) {
  const book = new ExcelJS.Workbook(),
    r = reports(v, f);
  tab(
    book,
    "Attendance",
    [
      "Course",
      "Class",
      "USN",
      "Student",
      "Conducted",
      "Present",
      "Absent",
      "Actual %",
      "Credited periods",
      "Adjusted %",
      "Rule",
      "Eligibility estimate",
      "Unmarked periods",
      "Upcoming",
      "Minimum consecutive",
      "Allowable absences",
      "Projection",
    ],
    r.summary.map((x) => [
      x.sheet.title,
      x.sheet.section,
      x.student.usn,
      x.student.name,
      x.total,
      x.present,
      x.total - x.present,
      x.actual,
      x.credited,
      x.sheet.adjustment === "Actual only" ? "—" : x.percent,
      x.sheet.comparison + " " + x.sheet.threshold + "%",
      x.status,
      x.missing,
      x.future,
      x.needed ?? "Unattainable",
      x.allowable ?? "—",
      x.projection,
    ]),
  );
  tab(
    book,
    "Absences",
    ["Date", "Period", "Subject", "Section", "Lab", "USN", "Student"],
    r.absences,
  );
  return book.xlsx.writeBuffer();
}
