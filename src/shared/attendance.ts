import type { Grant } from "@/server/auth/domain";
import type { Lesson } from "./timetable";

export function attendanceAccess(g: Grant) {
  return g.department?.id === "synthetic-cse" &&
    (g.role === "hod" || g.role === "faculty" || g.role === "student")
    ? g.role
    : null;
}
export const DAY = 86_400_000;
export type Basis = {
  threshold: string;
  comparison: string;
  adjustment: string;
};
export type Pupil = { id: string; name: string; usn: string; backlog: boolean };
export type Marks = Record<string, string>; // one P or A per timetable period
export type Meeting = Lesson &
  Basis & {
    id: string;
    offer: string;
    periods: string[];
    roster: Pupil[];
    substitute: boolean;
  };
export type Change = {
  adjusted?: Marks;
  leaveCredits?: Record<string, string[]>;
  marks: Marks;
  at: number;
  by: string;
  reason: string;
};
export type Ticket = {
  id: string;
  session: string;
  base: string;
  by: string;
  actor: string;
  role: string;
  reason: string;
  adjustment: boolean;
  changes: Marks;
  before?: Marks;
  leaveId?: string;
  at: number;
  status: "Pending" | "Approved" | "Rejected" | "Superseded";
  decision?: string;
  reviewer?: string;
  decided?: number;
};
export type Sheet = Meeting & {
  base: string;
  history: Change[];
  due: number;
  opens: number;
  locked: boolean;
  available: boolean;
};
export type AttendanceView = {
  mode: "student" | "faculty" | "hod";
  now: number;
  sheets: Sheet[];
  tickets: Ticket[];
};
export type Operation = {
  session: string;
  base: string;
  key: string;
  action: "submit" | "request";
  adjustment?: boolean;
  marks: Marks;
  reason: string;
};
export const latest = (s: Sheet) => s.history.at(-1)?.marks ?? {};
export const effective = (s: Sheet): Marks => ({
  ...latest(s),
  ...s.history.at(-1)?.adjusted,
});
export function forecast(
  rule: Basis,
  present: number,
  total: number,
  future: number,
) {
  if (
    ![present, total, future].every(
      (x) => Number.isSafeInteger(x) && x >= 0 && x <= 1_000_000,
    ) ||
    present > total
  )
    throw Error("Invalid attendance counts");
  const threshold = Math.round(Number(rule.threshold) * 10000),
    strict = rule.comparison === "Strictly above",
    scale = 1000000;
  if (
    !Number.isFinite(threshold) ||
    threshold < 0 ||
    threshold > scale ||
    (strict && threshold === scale)
  )
    throw Error("Invalid threshold");
  const target = (n: number) =>
    Math.ceil((n * threshold + Number(strict)) / scale);
  const needed =
    total === 0
      ? 1
      : present >= target(total)
        ? 0
        : threshold === scale
          ? null
          : Math.ceil(
              (total * threshold + Number(strict) - present * scale) /
                (scale - threshold),
            );
  const margin = present + future - target(total + future);
  return {
    percent: total ? ((100 * present) / total).toFixed(2) + "%" : "—",
    status: !total
      ? "No classes"
      : present >= target(total)
        ? "Meets threshold"
        : "Shortage",
    needed,
    allowable:
      margin < 0 || (!total && !future) ? null : Math.min(future, margin),
    projection:
      !total && !future
        ? "No classes"
        : margin < 0
          ? "Short even if all attended"
          : "Within reach",
  };
}
export type Filters = {
  from: string;
  to: string;
  offer: string;
  student: string;
};
export const all: Filters = { from: "", to: "", offer: "", student: "" };
export function reports(v: AttendanceView, f = all, includeAbsences = true) {
  const groups = new Map<
    string,
    {
      student: Pupil;
      sheet: Sheet;
      total: number;
      present: number;
      credited: number;
      future: number;
      missing: number;
    }
  >();
  const absences: string[][] = [];
  for (const s of v.sheets) {
    if (
      s.kind === "Cancelled" ||
      (f.from && s.date < f.from) ||
      (f.to && s.date > f.to) ||
      (f.offer && s.offer !== f.offer)
    )
      continue;
    for (const child of s.roster) {
      if (f.student && f.student !== child.id) continue;
      const key = s.offer + "/" + child.id;
      const row = groups.get(key) ?? {
        student: child,
        sheet: s,
        total: 0,
        present: 0,
        credited: 0,
        future: 0,
        missing: 0,
      };
      groups.set(key, row);
      const value = latest(s)[child.id];
      if (value) {
        row.total += value.length;
        row.credited +=
          (s.history.at(-1)?.adjusted?.[child.id] ?? value).split("P").length -
          1;
        row.present += value.split("P").length - 1;
        if (includeAbsences) s.periods.forEach((period, i) => {
          if (value[i] === "A")
            absences.push([
              s.date,
              period,
              s.title,
              s.section,
              s.lab,
              child.usn,
              child.name,
            ]);
        });
      } else if (v.now < s.opens) row.future += s.periods.length;
      else row.missing += s.periods.length;
    }
  }
  return {
    absences,
    summary: Array.from(groups.values(), (r) => {
      const adjusted = forecast(r.sheet, r.credited, r.total, r.future);
      const actual = r.present === r.credited ? adjusted.percent :
        forecast(r.sheet, r.present, r.total, r.future).percent;
      return { ...r, ...adjusted, actual };
    }),
  };
}
