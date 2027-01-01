import { context as campusContext } from "../campus/core";
import { labStaff, physical } from "../campus/inventory";
import { alerts } from "../campus/alerts";
import { workload } from "@/shared/courses";
import { current, CSE, type State } from "../auth/policy";
import {
  requireThat as check,
  type Actor,
  type Stored,
} from "../records/register";
import { localDay } from "../academics/catalogue";
import { publishedLessons } from "../timetable/service";
import { duties } from "../timetable/engine";
import { monday, timetableAccess } from "@/shared/timetable";
import { attendance, idOf } from "../attendance/service";
import { reports, attendanceAccess, forecast } from "@/shared/attendance";
import { assessments } from "../assessments/service";
import { assessmentAccess, calculate, statistics } from "@/shared/assessments";
import { categories, academicAccess } from "@/shared/academics";
import { courseAccess } from "@/shared/courses";
import { access } from "@/shared/records";

export type MentorEvent = {
  student: string;
  grant: string | null;
  by: string;
  at: number;
  reason: string;
};
const valid = (p: Stored) =>
  !p.archived &&
  p.data.status === "active" &&
  (p.kind === "faculty" || Number(p.data.semester) >= 3);
export function directory(state: State, now: number) {
  const people = (state.register?.people ?? []).filter(valid);
  const byId = new Map(state.accounts.map((a) => [a.id, a]));
  const mentors = new Map<string, { label: string; person: Stored }>();
  for (const p of people) {
    if (p.kind !== "faculty" || !p.owner) continue;
    const account = byId.get(p.owner);
    if (!account) continue;
    const roles = current(account, now).filter(
      (g) => g.department?.id === CSE.id,
    );
    if (!roles.some((g) => g.role === "faculty")) continue;
    for (const g of roles)
      if (g.role === "mentor")
        mentors.set(g.id, {
          label: p.data.identifier + " · " + p.data.name,
          person: p,
        });
  }
  const links = new Map(
    (state.register?.mentoring ?? []).map((e) => [e.student, e.grant]),
  );
  return { mentors, links, people };
}
export function assignMentor(
  state: State,
  a: Actor,
  b: Record<string, unknown>,
  now: number,
) {
  check(access(a.active) === "review" && state.register);
  const { people, mentors } = directory(state, now);
  const grant = b.grant,
    reason = b.reason;
  check(
    grant === null || (typeof grant === "string" && mentors.has(grant)),
    "Select an active, linked mentor.",
  );
  check(
    typeof reason === "string" &&
      reason.trim().length >= 3 &&
      reason.length <= 200,
    "Give a verification reason.",
  );
  check(
    Array.isArray(b.students) && b.students.length && b.students.length <= 250,
  );
  const seen = new Set();
  const rows = b.students.map((item) => {
    check(item && typeof item === "object");
    const p = people.find((p) => p.kind === "student" && p.id === item.id);
    check(
      p && !p.pending && p.revision === item.revision && !seen.has(p.id),
      "Roster changed. Refresh and review the selection.",
    );
    seen.add(p.id);
    return p;
  });
  for (const p of rows) {
    const selected = grant ? mentors.get(grant)?.person : undefined;
    p.data = { ...p.data, mentor: selected?.data.identifier ?? "" };
    p.revision++;
    p.history.unshift({
      at: now,
      by: a.account.identifier,
      action: "mentor-assignment",
      reason,
      data: p.data,
    });
    (state.register.mentoring ??= []).push({
      student: p.id,
      grant,
      reason,
      at: now,
      by: a.account.id,
    });
    state.audit.push({
      actor: a.account.identifier,
      at: now,
      department: CSE.id,
      role: "hod",
      action: "mentor-assignment",
      subject: p.id,
      reason: "Mentor assignment reviewed",
    });
  }
}
type Progress = {
  student: string;
  subject: string;
  attendance: string;
  marks: string;
  alert: string;
};
export function mentorProgress(state: State, p: Stored) {
  const rows: Progress[] = [];
  for (const o of state.courses?.offers ?? []) {
    if (!o.seats.some((s) => s.student === p.id)) continue;
    const sub = state.courses!.subjects.find((s) => s.id === o.subject);
    if (!sub) continue;
    const rules = state.academics?.entries.find(
      (e) => e.id === sub.scheme,
    )?.data;
    if (!rules) continue;
    const index = categories.indexOf(sub.data.category);
    const sheets = Object.values(state.attendance?.records ?? {}).filter(
      (r) => r.meeting.offer === o.id,
    );
    let total = 0,
      present = 0,
      credited = 0;
    for (const s of sheets) {
      const last = s.history.at(-1),
        value = last?.marks[p.id];
      if (!value) continue;
      total += value.length;
      present += value.split("P").length - 1;
      credited += (last?.adjusted?.[p.id] ?? value).split("P").length - 1;
    }
    const basis = {
      threshold: rules.threshold,
      comparison: rules.comparison,
      adjustment: rules.adjustment,
    };
    const att = forecast(basis, credited, total, 0);
    const components = state.assessments?.[o.id]?.components ?? [];
    const result = calculate(
      {
        scheme: sub.scheme,
        method: rules["method" + index],
        pattern: rules["pattern" + index],
        count: +rules["count" + index],
        scale: +rules.scale,
        round: rules.round,
        maximum: sub.data.ia,
        minimum: sub.data.iaMin,
      },
      components.map((c) => ({
        max: c.max,
        value: c.rows[p.id]?.history.at(-1)?.value ?? "",
      })),
    );
    rows.push({
      student: p.data.identifier + " · " + p.data.name,
      subject: sub.data.code + " · " + o.yearLabel + " / " + o.section,
      attendance: total
        ? present +
          "/" +
          total +
          " · " +
          att.percent +
          (credited === present ? "" : " adjusted")
        : "No classes",
      marks: result
        ? result.score +
          "/" +
          sub.data.ia +
          (components.every((c) => c.stage === "Published")
            ? " published"
            : " provisional")
        : "Incomplete",
      alert: [
        att.status === "Shortage" ? "Attendance shortage" : "",
        result && !result.eligible ? "Below IA minimum" : "",
      ]
        .filter(Boolean)
        .join(" · "),
    });
  }
  return rows;
}
// One reader per store. Only share source indexes for the current committed
// state. Never cache a user's response, credentials, or authorization result.
export function dashboardReader() {
  let source: State | undefined;
  let index: ReturnType<typeof directory> | undefined;
  let since = 0, until = 0;
  const weeks = new Map<string,ReturnType<typeof duties>>();
  const lookup: typeof duties = (state,week) => {
    const prior = weeks.get(week);
    if (prior) return prior;
    const refs = duties(state,week);
    if (weeks.size < 64) weeks.set(week,refs);
    return refs;
  };
  return (state:State, actor:Actor, now:number) => {
    if (source !== state) {
      source = state;
      weeks.clear();
      index = undefined;
    }
    if (actor.active.department?.id !== CSE.id) return overview(state,actor,now);
    if (!index || now < since || now >= until) {
      since = now;
      until = Infinity;
      for (const account of state.accounts)
        for (const grant of account.grants)
          if (grant.expires && grant.expires > now) until = Math.min(until,grant.expires);
      index = directory(state,now);
    }
    return overview(state,actor,now,index,lookup);
  };
}
export function overview(state: State, a: Actor, now: number,
  shared?: ReturnType<typeof directory>, lookup: typeof duties = duties) {
  const g = a.active,
    role = g.role,
    today = localDay(now);
  const metrics: { label: string; value: string | number }[] = [],
    tasks: { label: string; count: number; path: string }[] = [],
    schedule: { time: string; title: string; room: string; subject?: string; section?: string; id?: string; markable?: boolean }[] = [],
    progress: Progress[] = [];
  const metric = (label: string, value: string | number) =>
    metrics.push({ label, value });
  const task = (label: string, count: number, path: string) => {
    if (count) tasks.push({ label, count, path: "/app/" + path });
  };
  const result = {
    today,
    circulars: [] as {id:string;title:string;date:string}[],
    metrics,
    tasks,
    schedule,
    progress,
    mentor: "",
    mentees: [] as string[],
    mentors: [] as { id: string; label: string }[],
    students: [] as {
      id: string;
      revision: number;
      label: string;
      mentor: string;
    }[],
    unlinked: [] as { id: string; revision: number; label: string }[],
  };
  if (role === "admin" && !g.department) {
    metric("Active accounts", state.accounts.filter((x) => !x.disabled).length);
    metric(
      "Awaiting first login",
      state.accounts.filter((x) => x.temporary && !x.disabled).length,
    );
    metric(
      "Disabled accounts",
      state.accounts.filter((x) => x.disabled).length,
    );
    return result;
  }
  if (g.department?.id !== CSE.id) {
    if (academicAccess(g) === "send")
      metric(
        "Pending handovers",
        state.academics?.entries.filter(
          (e) =>
            e.kind === "handover" &&
            e.status === "pending" &&
            e.author === a.account.id,
        ).length ?? 0,
      );
    return result;
  }
  const { people, mentors, links } = shared ?? directory(state, now);
  alerts(state, a, now, task, result.circulars);
  const learners = people.filter((p) => p.kind === "student");
  if (role === "mentor") {
    const known = mentors.get(g.id);
    const mine =
      known?.person.owner === a.account.id
        ? learners.filter(
            (p) =>
              links.get(p.id) === g.id &&
              p.data.mentor === known.person.data.identifier,
          )
        : [];
    for (const p of mine) {
      result.mentees.push(p.data.identifier + " · " + p.data.name);
      progress.push(...mentorProgress(state, p));
    }
    metric("Assigned mentees", mine.length);
    metric("Subjects needing review", progress.filter((p) => p.alert).length);
    return result;
  }
  if (role === "student") {
    const p = learners.find((p) => p.owner === a.account.id);
    const assigned = p && mentors.get(links.get(p.id) ?? "");
    if (assigned && assigned.person.data.identifier === p?.data.mentor)
      result.mentor = assigned.label;
  }
  if (role === "hod" || access(g) === "prepare") {
    metric("Active students", learners.length);
    metric("Active faculty", people.length - learners.length);
    task("Profile changes", people.filter((p) => p.pending).length, "records");
  }
  if (role === "hod") {
    result.mentors = Array.from(mentors, ([id, m]) => ({ id, label: m.label }));
    result.students = learners
      .filter((p) => !p.pending)
      .map((p) => ({
        id: p.id,
        revision: p.revision,
        label:
          p.data.identifier +
          " · " +
          p.data.name +
          " / S" +
          p.data.semester +
          " " +
          p.data.section,
        mentor: mentors.get(links.get(p.id) ?? "")?.label ?? "Unassigned",
      }));
    const identifiers = new Set(state.accounts.map((a) => a.identifier));
    result.unlinked = people
      .filter(
        (p) =>
          !p.pending &&
          !p.owner &&
          !identifiers.has(p.data.identifier),
      )
      .map((p) => ({
        id: p.id,
        revision: p.revision,
        label: p.kind + " · " + p.data.identifier + " · " + p.data.name,
      }));
  }
  if (role === "hod" || academicAccess(g) === "prepare") {
    const entries = state.academics?.entries ?? [];
    task(
      "Academic proposals",
      entries.filter((x) => x.status === "pending").length,
      "academics",
    );
    if (role !== "hod")
      metric(
        "Approved academic versions",
        entries.filter((x) => x.status === "approved").length,
      );
  }
  if (role === "hod" || courseAccess(g) === "plan") {
    const courses = state.courses;
    metric(
      "Open classes",
      courses?.offers.filter((c) => !c.closed).length ?? 0,
    );
    task(
      "Course requests",
      courses?.requests.filter((x) => !x.decision).length ?? 0,
      "courses",
    );
  }
  if (timetableAccess(g)) {
    const lessons = publishedLessons(state, a, today, now, lookup);
    for (const l of lessons
      .filter((l) => l.date === today && l.kind !== "Cancelled")
      .sort((x, y) => x.start.localeCompare(y.start)))
      schedule.push({
        time: l.start + "–" + l.end,
        title: [l.title, l.section, l.lab].filter(Boolean).join(" · "),
        room: l.room,
        subject: l.title.replace(/^.*? · /,"") + (l.part==="P" ? " Lab" : ""),
        section: [l.section, l.lab].filter(Boolean).join(" · "),
        ...(role==="faculty" ? {id:idOf(l)} : {}),
      });
    if (role === "hod" || timetableAccess(g) === "plan")
      task(
        "Weeks awaiting review",
        Object.values(state.calendar?.weeks ?? {}).filter(
          (xs) => xs.at(-1)?.status === "pending",
        ).length,
        "timetable",
      );
    metric("Today's sessions", schedule.length);
  }
  if (role === "lab") {
    const ctx = campusContext(state, a, now, "inventory", today);
    const labs = ctx.all("lab").filter((l) => labStaff(ctx, l));
    const assets = ctx
      .all("asset")
      .map((e) => physical(ctx, e))
      .filter(
        (p) => labs.some((l) => l.id === p.lab) && p.status !== "Disposed",
      );
    metric("Registered equipment", assets.length);
    metric(
      "Available equipment",
      assets.filter((p) => p.status === "Available").length,
    );

    const live = state.calendar?.weeks[monday(today)]?.findLast(
      (v) => v.status === "published",
    );
    for (const l of live?.snapshot ?? [])
      if (
        l.date === today &&
        l.part === "P" &&
        l.kind !== "Cancelled" &&
        labs.some((t) => t.v.code === l.room.toUpperCase())
      )
        schedule.push({
          time: l.start + "–" + l.end,
          title: l.title + " · " + l.lab,
          room: l.room,
        });
    metric("Today's practical sessions", schedule.length);
  }
  if (role === "faculty" && state.courses) {
    const person = people.find(
      (p) => p.kind === "faculty" && p.owner === a.account.id,
    );
    const load =
      person && workload(state.courses, today).find((x) => x.id === person.id);
    metric("Weekly teaching hours", load?.total ?? 0);
    if (person && Array.from(mentors.values()).some(m=>m.person.id===person.id))
      metric("My mentees", learners.filter(p=>
        mentors.get(links.get(p.id) ?? "")?.person.id===person.id &&
        p.data.mentor===person.data.identifier).length);
  }
  const personal = new Map<string, Progress>();
  if (attendanceAccess(g)) {
    const v = attendance(state, a, now, lookup),
      summary = reports(v,undefined,false).summary;
    if (role==="faculty") {
      const sheets=new Map(v.sheets.map(s=>[s.id,s]));
      for (const lesson of schedule) {
        const sheet=lesson.id && sheets.get(lesson.id);
        if (!sheet) delete lesson.id;
        else lesson.markable=sheet.available && !sheet.locked && sheet.opens<=now && !sheet.history.length;
      }
    }
    if (role !== "student")
      task(
        "Missing registers",
        v.sheets.filter(
          (s) => s.kind !== "Cancelled" && s.opens <= now && !s.history.length,
        ).length,
        "attendance",
      );
    task(
      "Attendance requests",
      v.tickets.filter((t) => t.status === "Pending").length,
      "attendance?tab=requests",
    );
    metric(
      "Attendance shortages",
      summary.filter((r) => r.status === "Shortage").length,
    );
    if (role === "student")
      for (const row of summary)
        personal.set(row.sheet.offer, {
          student: "",
          subject: row.sheet.title + " · " + row.sheet.section,
          attendance:
            row.actual +
            (row.percent === row.actual
              ? ""
              : " / " + row.percent + " adjusted"),
          marks: "",
          alert: row.status,
        });
  }
  if (assessmentAccess(g)) {
    const v = assessments(state, a, now),
      components = v.courses
        .filter((c) => !c.closed)
        .flatMap((c) => c.components);
    if (role !== "student")
      task(
        "Missing or pending marks",
        components
          .flatMap((c) => Object.values(c.rows))
          .filter(
            (r) => !r.history.length || r.history.at(-1)?.value === "Pending",
          ).length,
        "assessments",
      );
    task(
      "Marks requests",
      components
        .flatMap((c) => c.requests)
        .filter((r) => r.status === "Pending").length,
      "assessments",
    );
    let below = 0;
    for (const c of v.courses) {
      const stats = statistics(c);
      below += stats.count - stats.passed;
      if (role === "student" && c.configured)
        for (const row of stats.rows) {
          const earlier = personal.get(c.id);
          const stage =
            row.result && !row.result.eligible ? "Below IA minimum" : row.stage;
          personal.set(c.id, {
            student: "",
            subject: c.title,
            attendance: earlier?.attendance ?? "",
            marks: row.result
              ? row.result.score + "/" + c.rules.maximum
              : "Incomplete",
            alert: [earlier?.alert, stage].filter(Boolean).join(" · "),
          });
        }
    }
    progress.push(...personal.values());
    metric("Below IA minimum", below);
  }
  return result;
}
export type Overview = ReturnType<typeof overview>;
