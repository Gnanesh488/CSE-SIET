import { protectConducted } from "../attendance/service";
import { randomUUID } from "node:crypto";
import {
  addDays,
  monday,
  fresh,
  timetableAccess,
  type Timetable,
  type Version,
  type Lesson,
} from "@/shared/timetable";
import { localDay } from "../academics/catalogue";
import { plain } from "../academics/validation";
import {
  requireThat as check,
  type Actor,
  RecordError,
} from "../records/register";
import type { State } from "../auth/policy";
import { duties, cleanPlan, evaluate } from "./engine";

export function weekOf(raw: unknown, now: number) {
  const v = raw ?? localDay(now);
  check(
    typeof v === "string" &&
      /^(19|20|21)\d\d-\d\d-\d\d$/.test(v) &&
      Number.isFinite(Date.parse(v)) &&
      addDays(v, 0) === v,
    "Select a valid date.",
  );
  return monday(v);
}
const published = (history: Version[]) =>
  history.findLast((v) => v.status === "published");
function display(
  state: State,
  actor: Actor,
  week: string,
  now: number,
  summary?: typeof duties,
): Timetable {
  const mode = timetableAccess(actor.active);
  check(mode);
  const versions = state.calendar?.weeks[week] ?? [],
    live = published(versions);
  const data: Timetable = {
    week,
    mode,
    today: localDay(now),
    versions: [],
    revision: 0,
    published: live ? versions.indexOf(live) + 1 : 0,
    choices: [],
    lessons: [],
    issues: [],
    staff: [],
  };
  const manage = mode === "review" || mode === "plan";
  const me = state.register?.people.find(
    (p) =>
      !p.archived &&
      p.data.status === "active" &&
      p.owner === actor.account.id &&
      p.kind === mode,
  );
  if (!manage && !me) return data;
  if (summary && !live) return data;
  const refs = (summary ?? duties)(state, week);
  for (const slot of live?.snapshot ?? []) {
    const ref = refs.get(slot.duty);
    if (!ref) continue;
    const teacher = ref.staff.get(slot.date) ?? slot.teacher;
    if (
      manage ||
      (mode === "student"
        ? ref.students.has(me!.id)
        : teacher === me!.data.identifier)
    )
      data.lessons.push({ ...slot, teacher });
  }
  if (manage && !summary) {
    data.versions = versions;
    data.revision = versions.length;
    data.choices = [...refs.values()].map((d) => ({
      key: d.key,
      title: d.title,
      section: d.section,
      part: d.part,
      lab: d.lab,
      teacher: d.teacher,
      hours: d.hours,
      size: d.size,
      dates: d.dates,
      teachers: d.teachers,
    }));
    data.staff = [
      ...new Set(
        [...refs.values()].flatMap((d) => [d.teacher, ...d.staff.values()]),
      ),
    ];
    const prev = state.calendar?.weeks[addDays(week, -7)] ?? [];
    const defaults = published(prev)?.plan ?? fresh();
    data.plan = versions.at(-1)?.plan ?? { ...defaults, blocks: "", rows: [] };
    try {
      data.issues = evaluate(data.plan, week, refs).issues;
    } catch (e) {
      if (!(e instanceof RecordError)) throw e;
      data.issues = [e.message];
    }
  }
  return data;
}
// A dashboard only needs the visible published lessons. Skip preparing the
// editor, cloning old versions and running timetable conflict analysis.
export function publishedLessons(state:State, actor:Actor, today:string, now:number, lookup:typeof duties) {
  return display(state, actor, weekOf(today,now), now, lookup).lessons;
}
export function timetable(
  state: State,
  actor: Actor,
  raw: unknown,
  now: number,
) {
  return structuredClone(display(state, actor, weekOf(raw, now), now));
}
export function personalNotices(state: State, actor: Actor) {
  const mode = timetableAccess(actor.active);
  if (mode !== "student" && mode !== "faculty") return [];
  const me = state.register?.people.find(
    (p) =>
      p.kind === mode &&
      p.owner === actor.account.id &&
      !p.archived &&
      p.data.status === "active",
  );
  return me ? structuredClone(state.calendar?.notices?.[me.id] ?? []) : [];
}
function notifyWeek(
  state: State,
  week: string,
  version: number,
  at: number,
  old: Lesson[],
  next: Lesson[],
  refs: ReturnType<typeof duties>,
) {
  const notices = (state.calendar!.notices ??= {});
  const faculty = new Map(
    state.register?.people
      .filter((p) => p.kind === "faculty" && !p.archived)
      .map((p) => [p.data.identifier, p.id]),
  );
  const before = new Set(old.map((x) => JSON.stringify(x))),
    after = new Set(next.map((x) => JSON.stringify(x)));
  const affected = new Set<string>();
  for (const x of [...old, ...next]) {
    const key = JSON.stringify(x);
    if (before.has(key) && after.has(key)) continue;
    const teacher = faculty.get(x.teacher);
    if (teacher) affected.add(teacher);
    for (const id of refs.get(x.duty)?.students ?? []) affected.add(id);
  }
  for (const id of affected)
    notices[id] = [
      { week, version, at },
      ...(notices[id] ?? []).filter((x) => x.week !== week),
    ].slice(0, 5);
}
export function changeSchedule(
  next: State,
  actor: Actor,
  b: Record<string, unknown>,
  now: number,
) {
  const mode = timetableAccess(actor.active);
  check(mode === "plan" || mode === "review");
  const week = weekOf(b.week, now);
  check(
    week === b.week && addDays(week, 6) >= localDay(now),
    "Completed weeks are read-only.",
  );
  next.calendar ??= { weeks: {} };
  const versions = (next.calendar.weeks[week] ??= []);
  const last = versions.at(-1);
  check(
    b.revision === versions.length,
    "This week changed. Reload before editing.",
  );
  const author = actor.account.identifier;
  const id = randomUUID(),
    action = b.action;
  const refs = duties(next, week);
  let reason = "";
  if (mode === "plan") {
    check(
      last?.status !== "pending",
      "A submitted plan is waiting for the HOD.",
    );
    check(
      action === "save" ||
        action === "submit" ||
        action === "suggest" ||
        action === "validate",
    );
    const plan = cleanPlan(b.plan);
    const { issues, lessons } = evaluate(
      plan,
      week,
      refs,
      action === "suggest",
    );
    if (action === "suggest" || action === "validate") return { plan, issues };
    reason = plain(b.note ?? "", 240);
    if (action === "submit")
      check(
        plan.rows.length && reason.length >= 3,
        "Add a session and explain the proposal.",
      );
    versions.push({
      id,
      author,
      at: now,
      plan,
      note: reason,
      status: action === "save" ? "draft" : "pending",
      snapshot: lessons,
    });
  } else {
    check(
      (action === "publish" || action === "return") &&
        last?.status === "pending" &&
        last.author !== author,
      "A different HOD must review the submitted version.",
    );
    reason = plain(b.reason, 240);
    check(reason.length >= 3, "Enter the reason for the decision.");
    let snapshot = last.snapshot;
    if (action === "publish") {
      const result = evaluate(last.plan, week, refs);
      check(
        !result.issues.length || b.acceptShortfall === true,
        "Review and explicitly acknowledge unplaced hours.",
      );
      check(
        JSON.stringify(result.lessons) === JSON.stringify(last.snapshot),
        "Teaching duties changed. Return the week for revision.",
      );
      snapshot = result.lessons;
      protectConducted(next, week, last.plan, snapshot);
      notifyWeek(
        next,
        week,
        versions.length + 1,
        now,
        published(versions)?.snapshot ?? [],
        snapshot,
        refs,
      );
    }
    versions.push({
      ...last,
      id,
      status: action === "publish" ? "published" : "returned",
      snapshot,
      decision: { by: author, at: now, reason },
    });
  }
  next.audit.push({
    actor: author,
    role: actor.active.role,
    department: actor.active.department?.id,
    subject: id,
    at: now,
    action: "timetable." + action,
    reason,
  });
  return null;
}
// Recheck published, still-active weeks when another module changes teaching or rosters.
export function guardWeeks(state: State, now: number) {
  const today = localDay(now);
  for (const [week, history] of Object.entries(state.calendar?.weeks ?? {})) {
    const live = published(history);
    if (!live || addDays(week, 6) < today) continue;
    const rows = live.plan.rows.filter(
      (r) => r.date >= today && r.kind !== "Cancelled",
    );
    if (!rows.length) continue;
    try {
      evaluate({ ...live.plan, rows }, week, duties(state, week));
    } catch (e) {
      if (!(e instanceof RecordError)) throw e;
      throw new RecordError(
        "Published timetable conflict in week " + week + ". " + e.message,
      );
    }
  }
}
