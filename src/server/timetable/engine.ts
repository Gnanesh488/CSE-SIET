import {
  days,
  kinds,
  minutes,
  addDays,
  columns,
  type Choice,
  type Plan,
  type Slot,
  type Lesson,
} from "@/shared/timetable";
import { dayType } from "@/shared/academics";
import { assigned } from "@/shared/courses";
import { fits } from "../courses/validation";
import type { State } from "../auth/policy";
import { plain } from "../academics/validation";
import { requireThat as check, RecordError } from "../records/register";
export type Duty = Choice & {
  offer: string;
  elective: boolean;
  students: Set<string>;
  staff: Map<string, string>;
  available: boolean;
};
export function duties(state: State, week: string) {
  const result = new Map<string, Duty>(),
    c = state.courses;
  if (!c) return result;
  const people = new Map(state.register?.people.filter(p=>!p.archived).map(p=>[p.id,p]));
  const endOfWeek = addDays(week,6);
  for (const o of c.offers) {
    if (o.closed || o.start > endOfWeek || o.end < week) continue;
    const calendar = state.academics?.entries.find((e) => e.id === o.year);
    const s = c.subjects.find((x) => x.id === o.subject);
    if (!s || !calendar) continue;
    const dates = days
      .map((_, i) => addDays(week, i))
      .filter(
        (day) =>
          day >= o.start &&
          day <= o.end &&
          ["Working day", "Extra working day"].includes(
            dayType(calendar.data, day),
          ),
      );
    const roster = o.seats.filter((x) =>
      fits(state, c, o, x.student, x.backlog, o.start > week ? o.start : week, people),
    );
    o.duties.forEach((d, index) => {
      const teacher = people.get(d.faculty)?.data;
      const staff = new Map<string, string>();
      for (const day of dates) {
        const f = people.get(assigned(o, index, c.covers, day))?.data;
        if (f && f.status === "active" && f.joined <= day)
          staff.set(day, f.identifier);
      }
      const students = new Set(
        roster.filter((x) => !d.lab || x.lab === d.lab).map((x) => x.student),
      );
      const key = o.id + "." + index;
      result.set(key, {
        key,
        offer: o.id,
        title: s.data.code + " · " + s.data.name,
        section: o.batchLabel + " / S" + s.data.semester + " / " + o.section,
        part: d.part,
        lab: d.lab,
        teacher: teacher?.identifier ?? "Unavailable",
        dates,
        teachers: Object.fromEntries(staff),
        hours: d.hours,
        size: students.size,
        students,
        staff,
        elective: !!s.data.group,
        available: !!staff.size,
      });
    });
  }
  return result;
}
export const validTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const tokens = (line: string) => line.trim().split(/\s+/);
const lines = (s: string) =>
  s
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);
function range(s: string) {
  const [a, b, ...more] = s.split("-");
  check(
    !more.length && validTime(a) && validTime(b) && a < b,
    "Use increasing time ranges such as 09:00-10:00.",
  );
  return { start: a, end: b };
}
export function settings(plan: Plan) {
  const rooms = new Map<string, { type: string; capacity: number }>();
  for (const line of lines(plan.rooms)) {
    const [id, type, capacity, ...extra] = tokens(line);
    check(
      !extra.length &&
        /^[A-Z0-9_-]{1,24}$/.test(id) &&
        !rooms.has(id) &&
        ["classroom", "lab", "hall"].includes(type) &&
        /^[1-9]\d{0,3}$/.test(capacity),
      "Use unique rooms such as LAB1 lab 30.",
    );
    rooms.set(id, { type, capacity: +capacity });
  }
  check(rooms.size > 0 && rooms.size <= 100, "Define 1–100 rooms.");
  const periods = new Map<string, ReturnType<typeof range>[]>();
  for (const line of lines(plan.periods)) {
    const [names, ...times] = tokens(line),
      ranges = times.map(range);
    check(
      ranges.length &&
        ranges.length <= 20 &&
        ranges.every((t, i) => !i || ranges[i - 1].end <= t.start),
      "Use 1–20 ordered periods without overlap per day.",
    );
    for (const name of names.split(",")) {
      check(
        days.includes(name) && !periods.has(name),
        "Each weekday can appear only once in the period settings.",
      );
      periods.set(name, ranges);
    }
  }
  check(periods.size, "Define teaching periods.");
  check(
    Number.isInteger(plan.limit * 4) && plan.limit > 0 && plan.limit <= 24,
    "Use a daily hour limit in quarter-hour units.",
  );
  const blocks = lines(plan.blocks).map((line) => {
    const [day, span, type, id, ...more] = tokens(line);
    check(
      !more.length &&
        days.includes(day) &&
        ["room", "faculty"].includes(type) &&
        id &&
        (type !== "room" || rooms.has(id)),
      "Use blocks such as Mon 09:00-10:00 room C101.",
    );
    return { day, type, id, ...range(span) };
  });
  return { rooms, periods, blocks };
}
export function cleanPlan(input: unknown): Plan {
  check(input && typeof input === "object", "Supply a timetable.");
  const p = input as Plan;
  check(
    Array.isArray(p.rows) &&
      p.rows.length <= 250 &&
      typeof p.limit === "number",
    "A week can have up to 250 entries.",
  );
  const rows = p.rows.map((row) => {
    check(row && typeof row === "object", "Invalid session.");
    const slot = {} as Slot;
    for (const key of Object.keys(columns) as (keyof Slot)[])
      slot[key] = plain(row[key], key === "reason" ? 200 : 64);
    check(
      kinds.includes(slot.kind) &&
        validTime(slot.start) &&
        validTime(slot.end) &&
        slot.start < slot.end,
      "Check session type and start/end times.",
    );
    check(
      slot.kind === "Regular" || slot.reason.length >= 3,
      "Describe each changed, cancelled or extra session.",
    );
    return slot;
  });
  return {
    rooms: plain(p.rooms, 5000, true),
    periods: plain(p.periods, 4000, true),
    blocks: plain(p.blocks, 8000, true),
    limit: p.limit,
    rows,
  };
}
function overlap(
  a: { start: string; end: string },
  b: { start: string; end: string },
) {
  return a.start < b.end && b.start < a.end;
}
const duration = (r: Slot) => minutes(r.end) - minutes(r.start);
const normal = (r: Slot) => r.kind === "Regular" || r.kind === "Rescheduled";
function conflict(a: Duty, b: Duty) {
  if (
    a.section === b.section &&
    !(a.lab && b.lab && a.lab !== b.lab) &&
    !(a.elective && b.elective && a.offer !== b.offer && a.size && b.size)
  )
    return true;
  for (const id of a.students) if (b.students.has(id)) return true;
  return false;
}
function checkSlot(
  plan: Plan,
  week: string,
  refs: Map<string, Duty>,
  config: ReturnType<typeof settings>,
  prior: Lesson[],
  r: Slot,
) {
  const duty = refs.get(r.duty),
    i = days.findIndex((_, i) => addDays(week, i) === r.date),
    day = days[i];
  check(duty && day, "Choose an active duty and date in this week.");
  const room = config.rooms.get(r.room);
  check(room, "Unknown room.");
  const periods = config.periods.get(day) ?? [];
  let end = r.start;
  for (const p of periods) if (p.start === end && p.end <= r.end) end = p.end;
  check(end === r.end, "Choose consecutive periods without crossing a break.");
  check(
    !prior.some(
      (x) => x.duty === r.duty && x.date === r.date && x.start === r.start,
    ),
    "Duplicate duty at this time.",
  );
  const teacher = duty.staff.get(r.date);
  if (r.kind !== "Cancelled") {
    check(
      duty.dates.includes(r.date),
      "Outside term, weekly break or holiday.",
    );
    check(teacher, "Faculty member unavailable.");
    check(
      !duty.lab || room.type === "lab",
      "Practical sessions require a laboratory.",
    );
    check(
      room.capacity >= duty.size,
      "Room capacity is below the enrolled group size.",
    );
    check(
      !config.blocks.some(
        (x) =>
          x.day === day &&
          overlap(x, r) &&
          (x.type === "room" ? x.id === r.room : x.id === teacher),
      ),
      "Room or faculty unavailable in this period.",
    );
    let load = duration(r);
    for (const x of prior) {
      if (x.kind === "Cancelled" || x.date !== r.date) continue;
      if (x.teacher === teacher) load += duration({ ...x, reason: "" });
      if (!overlap(x, r)) continue;
      check(x.teacher !== teacher, "Faculty conflict.");
      check(x.room !== r.room, "Room conflict.");
      check(
        !conflict(duty, refs.get(x.duty)!),
        "Section, lab batch or enrolled student conflict.",
      );
    }
    check(load <= plan.limit * 60, "Daily faculty hour limit exceeded.");
  }
  return {
    duty: r.duty,
    date: r.date,
    start: r.start,
    end: r.end,
    room: r.room,
    kind: r.kind,
    teacher: teacher ?? duty.teacher,
    title: duty.title,
    section: duty.section,
    part: duty.part,
    lab: duty.lab,
  };
}
export function evaluate(
  plan: Plan,
  week: string,
  refs: Map<string, Duty>,
  generate = false,
) {
  const config = settings(plan),
    lessons: Lesson[] = [],
    issues: string[] = [];
  const totals = new Map<string, number>();
  function place(row: Slot) {
    const item = checkSlot(plan, week, refs, config, lessons, row);
    const next =
      (totals.get(row.duty) ?? 0) + (normal(row) ? duration(row) : 0);
    check(
      next <= refs.get(row.duty)!.hours * 60,
      "Allocated weekly hours exceeded. Use Extra or Remedial for additional sessions.",
    );
    totals.set(row.duty, next);
    lessons.push(item);
  }
  plan.rows.forEach((r, i) => {
    try {
      place(r);
    } catch (e) {
      if (e instanceof RecordError)
        throw new RecordError("Session " + (i + 1) + " · " + e.message);
      throw e;
    }
  });
  const ordered = [...refs.values()].sort(
    (a, b) =>
      Number(!!b.lab) - Number(!!a.lab) || a.dates.length - b.dates.length,
  );
  let attempts = 0;
  for (const d of ordered) {
    const remaining = () => d.hours * 60 - (totals.get(d.key) ?? 0);
    if (
      generate &&
      remaining() &&
      !plan.rows.some((r) => r.duty === d.key && r.kind === "Cancelled")
    ) {
      // Bounded greedy suggestions. Never overwrite manually placed sessions.
      outer: for (const date of d.dates) {
        const day = days.find((_, i) => addDays(week, i) === date)!;
        const periods = config.periods.get(day) ?? [];
        for (const [i, p] of periods.entries()) {
          if (!remaining() || plan.rows.length >= 250 || attempts >= 10000)
            break outer;
          let end = p.end;
          if (d.lab)
            for (const q of periods.slice(i + 1)) {
              if (
                q.start !== end ||
                minutes(q.end) - minutes(p.start) > remaining()
              )
                break;
              end = q.end;
            }
          const length = minutes(end) - minutes(p.start);
          if (length > remaining() || (d.lab && length !== remaining()))
            continue;
          for (const [room, info] of config.rooms) {
            if (++attempts > 10000) break outer;
            if (d.lab && info.type !== "lab") continue;
            const row = {
              duty: d.key,
              date,
              start: p.start,
              end,
              room,
              kind: "Regular",
              reason: "",
            };
            try {
              place(row);
              plan.rows.push(row);
              break;
            } catch (e) {
              if (!(e instanceof RecordError)) throw e;
            }
          }
        }
      }
    }
    if (remaining())
      issues.push(
        d.title +
          " · " +
          d.section +
          " " +
          d.part +
          " " +
          d.lab +
          " · " +
          remaining() +
          " min unplaced",
      );
  }
  return { lessons, issues };
}
