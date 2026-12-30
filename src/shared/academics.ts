import type { Grant } from "@/server/auth/domain";
import type { Fields } from "./records";

export const labels = {
  year: "Academic year",
  scheme: "VTU scheme",
  batch: "Admission batch",
  handover: "First-year handover",
};
export type Kind = keyof typeof labels;
export type Edition = {
  id: string;
  kind: Kind;
  code: string;
  version: number;
  data: Fields;
  at: number;
  status: "pending" | "approved" | "rejected";
  by?: string;
  author?: string;
  decision?: { by: string; reason: string; at: number };
};
export type Catalogue = { revision: number; entries: Edition[] };
export type AcademicView = Catalogue & {
  today: string;
  mode: NonNullable<ReturnType<typeof academicAccess>>;
};
export function academicAccess(g: Grant) {
  if (
    g.role === "office" &&
    g.department?.id === "synthetic-first-year" &&
    g.scope === "handover:send"
  )
    return "send";
  if (g.role === "admin" && !g.department) return "prepare";
  if (g.department?.id !== "synthetic-cse") return null;
  if (g.role === "hod") return "review";
  if (
    ["office", "coordinator"].includes(g.role) &&
    g.scope === "academics:prepare"
  )
    return "prepare";
  return "read";
}
export const standardGpa = "Subject semester";
export const earnedGpa = "Attempt semester and earned CGPA credits";
export const categories = ["Theory", "Laboratory", "Integrated"];
export const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
type Field = {
  key: string;
  label: string;
  type?: string;
  hint?: string;
  options?: string[];
  optional?: boolean;
};
const field = (
  key: string,
  label: string,
  type = "text",
  hint?: string,
  optional = false,
): Field => ({ key, label, type, hint, optional });
const choice = (key: string, label: string, options: string[]): Field => ({
  key,
  label,
  options,
});
const date = (key: string, label: string) => field(key, label, "date");
const group = (title: string, ...fields: Field[]) => ({ title, fields });
export const groups = {
  year: [
    group(
      "Year and teaching terms",
      field("code", "Year label"),
      date("start", "Year starts"),
      date("end", "Year ends"),
      date("oddStart", "Odd term starts"),
      date("oddEnd", "Odd term ends"),
      date("evenStart", "Even term starts"),
      date("evenEnd", "Even term ends"),
    ),
    group(
      "Teaching week",
      field("week", "Working days", "week"),
      field(
        "holidays",
        "Holidays",
        "textarea",
        "One YYYY-MM-DD date per line. Add a space and a name if needed.",
        true,
      ),
      field(
        "extra",
        "Extra working days",
        "textarea",
        "Use the same format for weekend or other extra classes.",
        true,
      ),
    ),
  ],
  scheme: [
    group(
      "Regulation and source",
      field("code", "Scheme code"),
      date("effective", "Effective from"),
      field("source", "Synthetic source reference"),
      field("threshold", "Attendance threshold (%)", "decimal"),
      choice("comparison", "Threshold comparison", [
        "At least",
        "Strictly above",
      ]),
      choice("adjustment", "Attendance basis", [
        "Actual only",
        "Separately approved adjustment",
      ]),
    ),
    ...categories.map((label, i) =>
      group(
        label + " assessment",
        field("credits" + i, "Standard credits", "decimal"),
        field("ia" + i, "IA maximum", "decimal"),
        field("pass" + i, "IA minimum", "decimal"),
        field("see" + i, "SEE maximum", "decimal"),
        field("exam" + i, "SEE minimum", "decimal"),
        field("overall" + i, "Combined minimum", "decimal"),
        field("count" + i, "Number of assessments", "numeric"),
        choice("method" + i, "Combine assessments", [
          "Average",
          "Best of N",
          "Grouped best of N",
          "Weighted",
        ]),
        field(
          "pattern" + i,
          "Best count, weights or groups",
          "text",
          "Leave blank for average. Weights total 100%. For grouped best of N, enter 2/3@60,1/1@40 to use the best two of three tests at 60% and one assignment at 40%.",
          true,
        ),
      ),
    ),
    group(
      "Grades and progression",
      field(
        "bands",
        "Grade bands",
        "textarea",
        "One per line, highest first. Use minimum %, grade, points, pass or fail. End at 0%.",
      ),
      choice("gpaPolicy", "GPA calculation method", [standardGpa, earnedGpa]),
      choice("creditBasis", "SGPA and CGPA credit basis", [
        "Scheme credits",
        "Approved attempt credits",
      ]),
      choice("repeat", "Repeated attempts", [
        "Latest verified",
        "Best verified",
      ]),
      choice("incomplete", "Incomplete results", [
        "Unavailable",
        "Approved exclusion",
      ]),
      choice("round", "Rounding", [
        "Half up",
        "Half even",
        "Floor",
        "Ceiling",
        "Truncate",
      ]),
      field("scale", "Decimal places", "numeric"),
      field("minimum", "Minimum credits earned", "decimal"),
      field("backlogs", "Maximum active backlogs", "numeric"),
      field(
        "targets",
        "Allowed target semesters",
        "text",
        "Comma-separated semester numbers from 3 to 8.",
      ),
      choice("registration", "Backlog registration", [
        "Backlog only",
        "Backlog and supplementary",
        "Backlog and re-registration",
        "All three",
        "Disabled",
      ]),
    ),
  ],
  batch: [
    group(
      "Cohort and regulation",
      field("code", "Batch name"),
      field("year", "Admission year", "numeric"),
      date("effective", "Assignment starts"),
      field("scheme", "Approved scheme version", "scheme"),
      field(
        "sections",
        "Sections",
        "text",
        "Separate section codes with commas.",
      ),
    ),
  ],
  handover: [
    group(
      "Send a completed first-year record to CSE",
      field("code", "USN or interim ID"),
      field("name", "Full name"),
      field("admission", "Admission number"),
      field("batch", "Batch name"),
      field("year", "Admission year", "numeric"),
      field("scheme", "Scheme code"),
      field("section", "Semester 3 section"),
      field("source", "Handover authorization reference"),
    ),
  ],
};
export function approved(
  entries: Edition[],
  kind: Kind,
  code: string,
  on = "9999-12-31",
) {
  return entries.findLast(
    (e) =>
      e.kind === kind &&
      e.code === code.toUpperCase().trim() &&
      e.status === "approved" &&
      (!e.data.effective || e.data.effective <= on),
  );
}
export function dayType(data: Fields, day: string) {
  if (day < data.start || day > data.end) return "Outside year";
  if (data.holidays.split("\n").some((line) => line.slice(0, 10) === day))
    return "Holiday";
  if (data.extra.split("\n").some((line) => line.slice(0, 10) === day))
    return "Extra working day";
  return data.week
    .split(",")
    .includes(weekdays[(new Date(day).getUTCDay() + 6) % 7])
    ? "Working day"
    : "Weekly break";
}
export function teachingDays(data: Fields, term: "odd" | "even") {
  let count = 0;
  for (
    let t = Date.parse(data[term + "Start"]);
    t <= Date.parse(data[term + "End"]);
    t += 86400000
  ) {
    const day = dayType(data, new Date(t).toISOString().slice(0, 10));
    if (day === "Working day" || day === "Extra working day") count++;
  }
  return count;
}
export const example: Record<Kind, Fields> = {
  year: {
    code: "2026-27",
    start: "2026-08-01",
    end: "2027-07-31",
    oddStart: "2026-08-10",
    oddEnd: "2026-12-18",
    evenStart: "2027-01-18",
    evenEnd: "2027-05-21",
    week: "Mon,Tue,Wed,Thu,Fri",
    holidays: "2026-11-02 Sample holiday",
    extra: "2026-11-07 Sample makeup day",
  },
  scheme: {
    code: "TEST-24",
    effective: "2024-01-01",
    source: "Synthetic practice rules 1",
    threshold: "80",
    comparison: "At least",
    adjustment: "Actual only",
    ...Object.fromEntries(
      categories.flatMap((_, i) =>
        Object.entries({
          credits: ["3", "1", "4"][i],
          ia: "50",
          see: "50",
          pass: "20",
          exam: "20",
          overall: "45",
          count: "3",
          method: ["Best of N", "Average", "Weighted"][i],
          pattern: ["2", "", "40,30,30"][i],
        }).map(([k, v]) => [k + i, v]),
      ),
    ),
    bands: "80,A,9,pass\n50,B,6,pass\n0,F,0,fail",
    gpaPolicy: standardGpa,
    creditBasis: "Scheme credits",
    repeat: "Latest verified",
    incomplete: "Unavailable",
    round: "Half up",
    scale: "2",
    minimum: "16",
    backlogs: "2",
    targets: "3,4,5,6,7,8",
    registration: "All three",
  },
  batch: {
    code: "TEST-2024",
    year: "2024",
    effective: "2024-08-01",
    scheme: "",
    sections: "A,B",
  },
  handover: {
    code: "TEST-001",
    name: "Synthetic first year",
    admission: "TEST-A1",
    year: "2024",
    batch: "TEST-2024",
    scheme: "TEST-24",
    section: "A",
    source: "Synthetic release 1",
  },
};
