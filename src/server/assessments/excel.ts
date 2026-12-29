import ExcelJS from "exceljs";
import { decode } from "../records/files";
import { requireThat as check } from "../records/register";
import { entry } from "./service";
import {
  current,
  statistics,
  type Entry,
  type Component,
  type Course,
  type View,
} from "@/shared/assessments";
const fields = ["USN", "Version", "Mark or status", "Attempt"].map(
  (label, i) => ({ key: ["usn", "version", "value", "attempt"][i], label }),
);
const key = (course: Course, c: Component) => course.base + "." + c.index;
function tab(
  book: ExcelJS.Workbook,
  title: string,
  header: string[],
  rows: (string | number)[][],
) {
  const s = book.addWorksheet(title, {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  s.columns = header.map((h) => ({
    header: h,
    width: Math.min(46, Math.max(20, h.length + 3)),
  }));
  s.addRows(rows);
  s.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  s.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF183A51" },
  };
}
export async function template(course: Course, c: Component) {
  const b = new ExcelJS.Workbook();
  tab(
    b,
    "Marks",
    fields.map((x) => x.label),
    course.students
      .filter((p) => c.rows[p.id]?.editable)
      .map((p) => {
        const e = c.rows[p.id].draft ?? current(c, p.id);
        return [p.usn, key(course, c), e?.value ?? "", e?.attempt ?? "Regular"];
      }),
  );
  return b.xlsx.writeBuffer();
}
export async function parseMarks(course: Course, c: Component, bytes: Buffer) {
  const rows = await decode("student", "xlsx", bytes, fields);
  const entries: Record<string, Entry> = {};
  for (const r of rows) {
    const p = course.students.find((x) => x.usn === r.usn.trim());
    check(
      p &&
        c.rows[p.id]?.editable &&
        r.version === key(course, c) &&
        !entries[p.id],
      "Use a current template with unique assigned, unlocked USNs.",
    );
    entries[p.id] = entry(
      { value: r.value.trim(), attempt: r.attempt.trim() },
      c,
      true,
    );
  }
  return entries;
}
export async function workbook(v: View, selected?: Course) {
  const book = new ExcelJS.Workbook(),
    courses = selected ? [selected] : v.courses.filter((c) => c.configured);
  const lines = courses.flatMap((c) =>
    statistics(c).rows.map((r) => [
      c.title,
      c.rules.scheme,
      r.usn,
      r.name,
      r.result?.score ?? "Incomplete",
      c.rules.maximum,
      c.rules.minimum,
      r.result
        ? r.result.eligible
          ? "Meets IA minimum"
          : "Below IA minimum"
        : "Pending",
      r.stage,
    ]),
  );
  tab(
    book,
    "Internal marks",
    [
      "Subject and class",
      "Scheme",
      "USN",
      "Student",
      "IA",
      "Maximum",
      "Minimum",
      "IA status",
      "Stage",
    ],
    lines,
  );
  tab(
    book,
    "Components",
    [
      "Subject and class",
      "Component",
      "Weight or rule",
      "Maximum",
      "USN",
      "Student",
      "Score or status",
      "Attempt",
      "Stage",
      "Due",
    ],
    courses.flatMap((c) =>
      c.components.flatMap((x) =>
        c.students
          .filter((p) => x.rows[p.id])
          .map((p) => {
            const e = current(x, p.id);
            return [
              c.title,
              x.name,
              c.rules.method === "Weighted"
                ? c.rules.pattern.split(",")[x.index] + "%"
                : c.rules.method + " " + c.rules.pattern,
              x.max,
              p.usn,
              p.name,
              e?.value ?? "Missing",
              e?.attempt ?? "",
              x.stage,
              x.due,
            ];
          }),
      ),
    ),
  );
  if (v.mode !== "student")
    tab(
      book,
      "Performance",
      [
        "Subject and class",
        "Complete",
        "Incomplete",
        "Average",
        "Highest",
        "Meets minimum",
        "Below minimum",
      ],
      courses.map((c) => {
        const s = statistics(c);
        return [
          c.title,
          s.count,
          s.rows.length - s.count,
          s.average,
          s.highest,
          s.pass,
          s.fail,
        ];
      }),
    );
  return book.xlsx.writeBuffer();
}
