import { creditSources, validateLeave } from "./leave";
import { createHash, randomUUID } from "node:crypto";
import {
  attendanceAccess,
  DAY,
  latest,
  effective,
  type Marks,
  type Meeting,
  type AttendanceView,
  type Change,
  type Ticket,
  type Sheet,
} from "@/shared/attendance";
import { days, type Lesson, type Plan } from "@/shared/timetable";
import type { State } from "../auth/policy";
import { requireThat as check, type Actor } from "../records/register";
import { duties, settings } from "../timetable/engine";
export type Ledger = {
  records: Record<string, { meeting: Meeting; history: Change[] }>;
  tickets: Ticket[];
  receipts: Record<string, string>;
};
const digest = (input: unknown) =>
  createHash("sha256").update(JSON.stringify(input)).digest("hex");
export const idOf = (s: Lesson) => [s.duty, s.date, s.start].join("/");
function spans(plan: Plan) {
  const grid = settings(plan).periods;
  return (s: Lesson) =>
    (grid.get(days[(new Date(s.date).getUTCDay() + 6) % 7]) ?? [])
      .filter((p) => p.start >= s.start && p.end <= s.end)
      .map((p) => p.start + "–" + p.end);
}
export function protectConducted(
  state: State,
  week: string,
  plan: Plan,
  lessons: Lesson[],
) {
  const periods = spans(plan);
  for (const { meeting: m } of Object.values(state.attendance?.records ?? {})) {
    if (m.date < week || Date.parse(m.date) - Date.parse(week) >= 7 * DAY)
      continue;
    const slot = lessons.find((s) => idOf(s) === m.id);
    check(
      slot &&
        slot.kind === m.kind &&
        slot.end === m.end &&
        periods(slot).join() === m.periods.join(),
      "Keep conducted periods unchanged. Attendance has already been recorded.",
    );
  }
}
const time = (day: string, t: string) =>
  Date.parse(day + "T" + t + ":00+05:30");
export function attendance(
  state: State,
  a: Actor,
  now: number,
  summary?: typeof duties,
): AttendanceView {
  const mode = attendanceAccess(a.active);
  check(mode);
  const people = state.register?.people ?? [],
    me = people.find(
      (p) =>
        p.owner === a.account.id &&
        !p.archived &&
        p.kind === mode &&
        p.data.status === "active",
    );
  const sheets: Sheet[] = [],
    ledger = state.attendance;
  if (mode !== "hod" && !me) return { mode, now, sheets, tickets: [] };
  let byId: Map<string, (typeof people)[number]> | undefined;
  for (const [week, versions] of Object.entries(state.calendar?.weeks ?? {})) {
    const version = versions.findLast((x) => x.status === "published");
    if (!version) continue;
    const refs = (summary ?? duties)(state, week),
      periods = spans(version.plan);
    for (const l of version.snapshot ?? []) {
      const id = idOf(l),
        saved = ledger?.records[id],
        ref = refs.get(l.duty),
        teacher = ref?.staff.get(l.date);
      if (mode === "faculty" && (!teacher || teacher !== me!.data.identifier))
        continue;
      if (mode === "student" && (saved
        ? !saved.meeting.roster.some(p=>p.id===me!.id)
        : !ref?.students.has(me!.id))) continue;
      let meeting = saved?.meeting;
      if (!meeting) {
        const offer = state.courses?.offers.find((o) => o.id === ref?.offer);
        const subject = state.courses?.subjects.find(
          (s) => s.id === offer?.subject,
        );
        const rule = state.academics?.entries.find(
          (e) => e.id === subject?.scheme,
        )?.data;
        if (!offer || !ref || !rule) continue;
        const directory = byId ??= new Map(people.map(p=>[p.id,p]));
        const roster = offer.seats
          .filter((x) => ref.students.has(x.student))
          .map((x) => {
            const p = directory.get(x.student)!;
            return {
              id: p.id,
              name: p.data.name,
              usn: p.data.identifier,
              backlog: x.backlog,
            };
          })
          .sort((p, q) => p.usn.localeCompare(q.usn));
        meeting = {
          ...l,
          id,
          teacher: teacher ?? l.teacher,
          substitute: !!teacher && teacher !== ref.teacher,
          periods: periods(l),
          offer: offer.id,
          threshold: rule.threshold,
          comparison: rule.comparison,
          adjustment: rule.adjustment,
          roster,
        };
      }
      const roster =
        mode === "student"
          ? meeting.roster.filter((p) => p.id === me!.id)
          : meeting.roster;
      if (mode === "student" && !roster.length) continue;
      const history = saved?.history ?? [],
        opens = time(l.date, l.start),
        deadline = time(l.date, l.end) + DAY,
        due =
          history.length && history[0].at < deadline
            ? history[0].at + DAY
            : deadline;
      const available =
        !!teacher &&
        !!ref?.dates.includes(l.date) &&
        l.kind !== "Cancelled" &&
        !!roster.length &&
        meeting.periods.length > 0 &&
        meeting.roster.every((p) => ref.students.has(p.id));
      // Read-only dashboard projections never leave this process as editable registers.
      const base = summary ? "" : digest([
        version.id,
        meeting,
        history.length,
        teacher,
        Array.from(ref?.students ?? []).sort(),
      ]);
      sheets.push({
        ...meeting,
        roster,
        base,
        opens,
        due,
        available,
        locked: now >= due,
        history:
          mode === "student"
            ? history.map((h) => ({
                at: h.at,
                by: "",
                reason: "",
                marks: { [me!.id]: h.marks[me!.id] },
                adjusted: h.adjusted?.[me!.id]
                  ? { [me!.id]: h.adjusted[me!.id] }
                  : undefined,
              }))
            : history,
      });
    }
  }
  sheets.sort((a, b) => b.opens - a.opens);
  const visible = new Set(sheets.map((s) => s.id));
  const tickets = (ledger?.tickets ?? []).filter(
    (t) =>
      visible.has(t.session) &&
      (mode === "hod" || (t.actor === a.account.id && t.role === mode)),
  );
  return { mode, now, sheets, tickets };
}
function note(value: unknown) {
  check(
    typeof value === "string" &&
      value.trim().length >= 3 &&
      value.length <= 400 &&
      !/[\u0000-\u001f]/.test(value),
    "Give a reason of 3–400 characters.",
  );
  return value.trim();
}
function validate(
  s: Sheet,
  marks: unknown,
  partial = false,
): asserts marks is Marks {
  check(marks && typeof marks === "object" && !Array.isArray(marks));
  const rows = Object.entries(marks);
  check(
    rows.length === (partial ? 1 : s.roster.length) &&
      rows.every(
        ([id, v]) =>
          s.roster.some((p) => p.id === id) &&
          typeof v === "string" &&
          v.length === s.periods.length &&
          /^[PA]+$/.test(v),
      ),
    "Mark each period for the entire assigned roster.",
  );
}
export function record(
  state: State,
  a: Actor,
  b: Record<string, unknown>,
  now: number,
  sourceLeave?: string,
) {
  const v = attendance(state, a, now),
    s = v.sheets.find((x) => x.id === b.session),
    role = v.mode;
  check(s, "Session unavailable. Reload your timetable.");
  const ledger: Ledger = (state.attendance ??= {
    records: {},
    tickets: [],
    receipts: {},
  });
  check(typeof b.key === "string" && /^[a-zA-Z0-9_-]{16,80}$/.test(b.key));
  const operation = digest([a.account.id, a.active.id, b.key]),
    hash = sourceLeave ? digest([b, sourceLeave]) : digest(b);
  if (ledger.receipts[operation]) {
    check(
      ledger.receipts[operation] === hash,
      "This operation ID was already used for another change.",
    );
    return "duplicate";
  }
  check(
    s.available && now >= s.opens,
    "This session is unavailable, cancelled or has not started.",
  );
  check(
    s.base === b.base,
    "Conflict. Timetable, roster or marks changed. Review the current record.",
  );
  const by = a.account.identifier,
    prior = latest(s);
  function apply(marks: Marks, reason: string, adjustment = false, leaveId?: string) {
    const sheet = s!;
    validate(sheet, marks);
    check(
      sheet.roster.some(
        (p) => marks[p.id] !== (adjustment ? effective(sheet) : prior)[p.id],
      ),
      "No marks changed.",
    );
    if (!ledger.records[sheet.id]) {
      const meeting: Meeting = { ...sheet };
      for (const key of [
        "history",
        "base",
        "opens",
        "due",
        "available",
        "locked",
      ])
        Reflect.deleteProperty(meeting, key);
      ledger.records[sheet.id] = { meeting, history: [] };
    }
    // A correction cancels credits only on periods whose actual mark changed.
    const adjusted: Marks = {};
    for (const [id, value] of Object.entries(marks)) {
      const previous = sheet.history.at(-1)?.adjusted?.[id];
      if (adjustment) {
        if (value !== prior[id]) adjusted[id] = value;
      } else if (previous) {
        const retained = Array.from(value, (ch, i) =>
          ch === prior[id][i] ? previous[i] : ch,
        ).join("");
        if (retained !== value) adjusted[id] = retained;
      }
    }
    ledger.records[sheet.id].history.push({
      by,
      reason,
      at: now,
      marks: adjustment ? prior : marks,
      adjusted,
      ...creditSources(sheet.history.at(-1), adjusted, leaveId),
    });
    for (const t of ledger.tickets)
      if (t.session === sheet.id && t.status === "Pending")
        t.status = "Superseded";
  }
  if (b.action === "submit") {
    check(role === "faculty" && !b.adjustment);
    check(
      !s.locked,
      "Locked. Review the saved draft and request HOD approval.",
    );
    validate(s, b.marks);
    apply(b.marks, s.history.length ? note(b.reason) : "First submission");
  } else if (b.action === "request") {
    const adjustment = b.adjustment === true;
    check(
      adjustment
        ? role === "faculty" &&
            s.history.length > 0 &&
            s.adjustment === "Separately approved adjustment"
        : role === "faculty"
          ? s.locked
          : role === "student" && s.history.length > 0,
    );
    validate(s, b.marks, role === "student");
    if (adjustment)
      for (const [id, value] of Object.entries(b.marks)) {
        check(
          Array.from(value).every(
            (ch, i) => ch === "P" || prior[id][i] === "A",
          ),
          "An adjustment cannot remove actual presence.",
        );
      }
    const baseline = adjustment ? effective(s) : prior;
    const changes = Object.fromEntries(
      Object.entries(b.marks).filter(([id, val]) => baseline[id] !== val),
    );
    check(Object.keys(changes).length, "Propose at least one change.");
    check(
      !v.tickets.some(
        (t) =>
          t.session === s.id && t.base === s.base && t.status === "Pending",
      ),
      "A request is already pending.",
    );
    if (sourceLeave) {
      check(adjustment);
      validateLeave(state, s, sourceLeave, changes);
      check(!ledger.tickets.some((t) =>
        t.session === s.id && t.leaveId === sourceLeave && t.status === "Pending"),
        "A credit request already exists for this application and session.");
    }
    ledger.tickets.push({
      ...(sourceLeave ? { leaveId: sourceLeave } : {}),
      before: Object.fromEntries(Object.keys(changes).map((id) => [id, baseline[id] ?? ""])),
      id: randomUUID(),
      session: s.id,
      base: s.base,
      changes,
      adjustment,
      at: now,
      role,
      by,
      actor: a.account.id,
      reason: note(b.reason),
      status: "Pending",
    });
  } else {
    check(role === "hod" && (b.action === "approve" || b.action === "reject"));
    const t = v.tickets.find(
      (t) => t.id === b.ticket && t.session === s.id && t.status === "Pending",
    );
    check(
      t && t.actor !== a.account.id,
      "An independent HOD must review an open request.",
    );
    const reason = note(b.reason);
    if (b.action === "approve") {
      check(
        t.base === s.base,
        "Request is stale. Reject it and ask for a fresh request.",
      );
      if (t.leaveId) {
        check(t.adjustment);
        validateLeave(state, s, t.leaveId, t.changes);
      }
      apply(
        { ...(t.adjustment ? effective(s) : prior), ...t.changes },
        reason,
        t.adjustment,
        t.leaveId,
      );
    }
    Object.assign(t, {
      reviewer: by,
      decision: reason,
      decided: now,
      status: b.action === "approve" ? "Approved" : "Rejected",
    });
  }
  ledger.receipts[operation] = hash;
  state.audit.push({
    at: now,
    actor: by,
    role,
    department: a.active.department!.id,
    subject: s.id,
    action: "attendance-" + b.action,
    reason:
      "Attendance register revision " +
      (ledger.records[s.id]?.history.length ?? 0),
  });
  return "applied";
}
