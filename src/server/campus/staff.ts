import {
  type Context,
  type Event,
  field,
  pick,
  multi,
  pair,
  amount,
  files,
  reason,
  choice,
  overlap,
  time,
} from "./core";
import { requireThat as check } from "../records/register";
import { addDays, monday, minutes, days } from "@/shared/timetable";
import { guardWeeks } from "../timetable/service";
import { settings } from "../timetable/engine";
import { stamp } from "@/shared/campus";
import { attendance, record } from "../attendance/service";
import { cancellationImpact, withdrawCredits } from "../attendance/leave";
import { effective, latest } from "@/shared/attendance";
import { randomUUID } from "node:crypto";
import type { State } from "../auth/policy";
import { assigned } from "@/shared/courses";

const duration = (v: Record<string, string>) =>
  1 + (Date.parse(v.end) - Date.parse(v.start)) / 86400000;
const decision = (x: Context, e: Event) =>
  x.last("cancelled", e.id)
    ? "Cancelled"
    : (x.last("leaveDecision", e.id)?.v.decision ?? "Pending");
function balance(x: Context, id: string, category: string, year: string) {
  const quota = x
    .all("allowance", id)
    .findLast((e) => e.v.category === category && e.v.year === year)?.v.days;
  const used = x
    .all("leave", id)
    .filter(
      (e) =>
        e.v.type === category &&
        e.v.start.startsWith(year) &&
        decision(x, e) === "Approve",
    )
    .reduce((s, e) => s + duration(e.v), 0);
  return { used, remaining: quota === undefined ? null : +quota - used };
}
export function validateCalendar(state: State) {
  const events = state.campus?.events;
  if (!events?.length) return;
  const approved = (kind: string, id: string) =>
    events.findLast((e) => e.kind === kind && e.ref === id);
  const leave = events.filter(
    (e) =>
      e.kind === "leave" &&
      e.v.staff === "yes" &&
      approved("leaveDecision", e.id)?.v.decision === "Approve" &&
      !approved("cancelled", e.id),
  );
  const exams = events.filter(
    (e) =>
      e.kind === "exam" &&
      approved("publishExam", e.id) &&
      !approved("cancelExam", e.id),
  );
  for (const history of Object.values(state.calendar?.weeks ?? {})) {
    for (const l of history.findLast((v) => v.status === "published")
      ?.snapshot ?? []) {
      if (l.kind === "Cancelled") continue;
      const [key, i] = l.duty.split("."),
        o = state.courses?.offers.find((r) => r.id === key);
      if (!o?.duties[+i]) continue;
      const teacher = assigned(o, +i, state.courses!.covers, l.date);
      check(
        !leave.some(
          (e) => e.ref === teacher && e.v.start <= l.date && l.date <= e.v.end,
        ),
        "An assigned teacher has approved leave. Arrange cover or reschedule.",
      );
      for (const e of exams)
        if (
          e.v.start < l.date + "T" + l.end &&
          e.v.end > l.date + "T" + l.start
        )
          check(
            e.v.staff !== teacher &&
              e.v.room.toLowerCase() !== l.room.toLowerCase() &&
              !o.seats.some(
                (s) =>
                  e.v.seats.split(",").includes(s.student) &&
                  (!l.lab || l.lab === s.lab),
              ),
            "A published examination conflicts with this class.",
          );
    }
  }
  for (const e of exams)
    check(
      !leave.some(
        (l) =>
          l.ref === e.v.staff &&
          l.v.start <= e.v.start.slice(0, 10) &&
          l.v.end >= e.v.start.slice(0, 10),
      ),
      "Reassign the examination duty before approving leave.",
    );
}
export function leave(x: Context) {
  const {
    name,
    form,
    add,
    all,
    last,
    row,
    hod,
    student,
    faculty,
    self,
    uid,
    staff,
    today,
    state,
    screen,
    anchor,
  } = x;
  const year = anchor.slice(0, 4),
    month = anchor.slice(0, 7);
  screen.tips.push(
    "Balances use inclusive calendar days in this preview. Arrange cover before approving faculty leave. Leave or OD approval alone never changes attendance.",
  );
  if (hod && staff.length) {
    form(
      "allowance",
      "Set faculty leave allowance",
      [
        pick("person", "Faculty", staff.map(pair)),
        field("category", "Leave category"),
        field("days", "Days for " + year, "number"),
        reason,
      ],
      (v) => {
        check(
          Number.isInteger(+v.days) &&
            +v.days <= 366 &&
            +v.days >= balance(x, v.person, v.category, year).used,
          "Check the allowance against days already used.",
        );
        add("allowance", v.person, { ...v, year });
      },
    );
    form(
      "delegation",
      "Set mentor approval limit",
      [
        field("days", "Maximum days per application · 0 to disable", "number"),
        reason,
      ],
      (v) => {
        check(Number.isInteger(+v.days) && +v.days <= 30);
        add("delegation", "students", v);
      },
    );
  }
  for (const k of x.catalog) {
    if (k.o.closed) continue;
    const existing = last("classDelegate", k.o.id);
    const eligible = staff.filter(
      (p) => p.owner && k.o.duties.some((d) => d.faculty === p.id),
    );
    if (hod && eligible.length)
      form(
        "classDelegate:" + k.o.id,
        "Delegate student leave · " + k.label,
        [
          pick("teacher", "Assigned class teacher", eligible.map(pair)),
          field(
            "days",
            "Maximum days per request · 0 revokes access",
            "number",
          ),
          field("until", "Authority through", "date", k.o.end),
          reason,
        ],
        (v) => {
          check(
            Number.isInteger(+v.days) &&
              +v.days <= 30 &&
              (!+v.days || (v.until >= today && v.until <= k.o.end)),
            "Check approval limit and active teaching dates.",
          );
          add("classDelegate", k.o.id, {
            ...v,
            account: eligible.find((p) => p.id === v.teacher)!.owner!,
          });
        },
      );
    if (existing && (hod || (faculty && self === existing.v.teacher)))
      row("Class leave authority", "Class|Faculty|Day limit|Through", [
        k.label,
        name(existing.v.teacher),
        existing.v.days,
        existing.v.until,
      ]);
  }
  const allowance = all("allowance").filter(
    (e) => e.v.year === year && (hod || (faculty && e.ref === self)),
  );
  const categories = [...new Set(allowance.map((e) => e.v.category))];
  for (const p of staff.filter((p) => hod || (faculty && p.id === self)))
    for (const category of categories) {
      const b = balance(x, p.id, category, year);
      if (b.remaining !== null)
        row("Faculty balances", "Employee|Year|Category|Used|Available", [
          name(p.id),
          year,
          category,
          b.used,
          b.remaining,
        ]);
    }
  if (faculty && !categories.length)
    screen.tips.push(
      "Ask the HOD to configure an allowance for the selected year.",
    );
  if (student || (faculty && categories.length))
    form(
      "apply",
      "Apply for leave or OD",
      [
        pick(
          "type",
          "Category",
          student ? ["Leave", "Medical", "On duty", "Emergency"] : categories,
        ),
        field("start", "From", "date", today),
        field("end", "Through", "date", today),
        reason,
        files,
      ],
      (v, u) => {
        check(
          v.start <= v.end &&
            v.start.startsWith(year) &&
            v.end.startsWith(year),
          "Choose dates within the selected year.",
        );
        check(
          !all("leave", self).some(
            (e) =>
              ["Pending", "Approve"].includes(decision(x, e)) &&
              overlap(e.v.start, e.v.end, v.start, v.end),
          ),
          "Overlapping application.",
        );
        if (faculty)
          check(
            (balance(x, self, v.type, year).remaining ?? 0) >= duration(v),
            "Insufficient leave balance.",
          );
        add("leave", self, { ...v, staff: faculty ? "yes" : "no" }, u);
      },
    );
  const max = +(last("delegation", "students")?.v.days ?? 0);
  if (hod || x.role === "mentor")
    screen.tips.push(
      "Assigned mentor decision limit · " +
        max +
        " days. Longer requests need HOD review.",
    );
  if (hod || student || faculty)
    screen.tips.push(
      "Approved cancellations withdraw linked credits only. Review older or separate credits manually. A new register revision supersedes other open requests for that session.",
    );
  const register = hod || faculty || student ? attendance(state, x.a, x.now) : undefined;
  const lessons = x.lessons();
  for (const e of all("leave")) {
    const v = e.v,
      owner = e.by === uid && self === e.ref,
      p = x.students.find((p) => p.id === e.ref);
    const mentor =
      p && x.role === "mentor" && x.mentor(p)?.grant === x.a.active.id;
    const affected = lessons
      .filter(
        (l) => l.teacher === e.ref && l.date >= v.start && l.date <= v.end,
      );
    const status = decision(x, e),
      group = name(e.ref) + " / " + v.type + " · " + v.start;
    // A class delegate receives only verified, pending requests in the current roster.
    if (
      faculty &&
      p &&
      status === "Pending" &&
      !owner &&
      last("verify", e.id) &&
      x.catalog.some((k) => {
        const d = last("classDelegate", k.o.id)?.v;
        return (
          d &&
          d.account === uid &&
          d.teacher === self &&
          today <= d.until &&
          +d.days >= duration(v) &&
          k.roster.some((r) => r.id === p.id)
        );
      })
    ) {
      row("Verified applications", "Student|Category|Start|End|Days", [
        name(p.id),
        v.type,
        v.start,
        v.end,
        duration(v),
      ]);
      form(
        "decide:" + e.id,
        "Decide verified application",
        [choice, reason],
        (d) => add("leaveDecision", e.id, d),
        group,
      );
    }
    if (hod || owner || mentor) {
      const verify = last("verify", e.id),
        request = last("cancel", e.id),
        reply = last("leaveDecision", e.id);
      row(
        "Applications",
        "Applicant|Category|Start|Through|Days|Reason|Verification|Decision|Response|Cancellation",
        [
          name(e.ref),
          v.type,
          v.start,
          v.end,
          duration(v),
          v.reason,
          verify?.v.reason ?? "—",
          status,
          reply?.v.reason ?? "—",
          request
            ? (last("cancelDecision", request.id)?.v.decision ?? "Pending")
            : "—",
        ],
        e,
      );
      if (v.staff === "yes" && ["Approve", "Pending"].includes(status))
        for (const l of affected)
          row("Classes needing cover", "Faculty|Course|Date|Start|Room", [
            name(e.ref),
            l.title,
            l.date,
            l.start,
            l.room,
          ]);
      if (
        hod &&
        v.staff === "yes" &&
        status === "Approve" &&
        v.start.slice(0, 7) <= month &&
        v.end.slice(0, 7) >= month
      )
        row("Monthly faculty absences", "Month|Faculty|Category|Start|End", [
          month,
          name(e.ref),
          v.type,
          v.start,
          v.end,
        ]);
      if (status === "Pending" && !owner) {
        if (mentor && !verify)
          form(
            "verify:" + e.id,
            "Verify application",
            [reason],
            (d) => add("verify", e.id, d),
            group,
          );
        if (hod || (mentor && duration(v) <= max && verify))
          form(
            "decide:" + e.id,
            "Decide application",
            [choice, reason],
            (d) => {
              if (v.staff === "yes" && d.decision === "Approve")
                check(
                  (balance(x, e.ref, v.type, v.start.slice(0, 4)).remaining ??
                    0) >= duration(v),
                  "Balance changed.",
                );
              add("leaveDecision", e.id, d);
            },
            group,
          );
      }
      if (
        owner &&
        ["Approve", "Pending"].includes(status) &&
        (!request ||
          last("cancelDecision", request.id)?.v.decision === "Reject")
      )
        form(
          "cancel:" + e.id,
          "Request cancellation",
          [reason],
          (d) => add("cancel", e.id, d),
          group,
        );
      if (
        hod &&
        !owner &&
        request &&
        !last("cancelDecision", request.id) &&
        ["Approve", "Pending"].includes(status)
      ) {
        const impact = cancellationImpact(state, e.id);
        const warning = v.staff === "no"
          ? " · Withdraw " + impact.count + " linked " + (impact.count === 1 ? "period" : "periods") +
            " and close " + impact.pending.length + " pending credit " +
            (impact.pending.length === 1 ? "request" : "requests")
          : "";
        if (v.staff === "no")
          row("Cancellation review", "Student|Start|Through|Linked periods to withdraw|Pending credits to close", [
            name(e.ref), v.start, v.end, impact.count, impact.pending.length,
          ]);
        form(
          "cancelDecision:" + e.id,
          "Review cancellation · " + request.v.reason + warning,
          [choice, reason],
          (d) => {
            add("cancelDecision", request.id, d);
            if (d.decision === "Approve") {
              if (v.staff === "no") withdrawCredits(state, x.a, x.now, e.id);
              add("cancelled", e.id, d);
            }
          },
          group,
        );
      }
    }
    if (!register || v.staff !== "no" || status !== "Approve" ||
        !(hod || owner || (faculty && p))) continue;
    for (const s of register.sheets) {
      if (s.date < v.start || s.date > v.end || s.kind === "Cancelled" ||
          !s.roster.some((t) => t.id === e.ref)) continue;
      const actual = latest(s)[e.ref];
      const mark = effective(s)[e.ref];
      const linked = state.attendance?.records[s.id]?.history.at(-1)?.leaveCredits?.[e.ref];
      const pending = state.attendance?.tickets.find((t) =>
        t.leaveId === e.id && t.session === s.id && t.status === "Pending");
      const allowed = s.adjustment === "Separately approved adjustment";
      const options: [string, string][] = [];
      for (const [i, period] of s.periods.entries()) {
        const awaiting = pending?.changes[e.ref]?.[i] === "P" && mark?.[i] === "A";
        const label = !actual ? "Awaiting entry"
          : actual[i] === "P" ? "Present"
          : linked?.[i] === e.id ? "Linked credit"
          : mark[i] === "P" ? "Separate credit"
          : awaiting ? "Awaiting HOD"
          : !allowed ? "Actual only"
          : !s.available ? "Unavailable" : "Eligible for review";
        row("Attendance by period", "Student|Session|Date|Period|Actual|Adjusted|Credit status", [
          name(e.ref), s.title, s.date, period,
          !actual ? "—" : actual[i] === "P" ? "Present" : "Absent",
          !mark ? "—" : mark[i] === "P" ? "Present" : "Absent", label,
        ]);
        if (mark?.[i] === "A") options.push([String(i), period]);
      }
      if (!faculty || !allowed || !s.available || !options.length || pending ||
          register.tickets.some((t) => t.session === s.id && t.status === "Pending" && t.base === s.base))
        continue;
      form(
        "credit:" + e.id + ":" + s.id,
        "Request attendance credit · " + s.title + " · " + s.date + " " + s.start,
        [multi("periods", "Absent periods to credit", options),
         field("reason", "Verification reference without personal details")],
        (d) => {
          const selected = new Set(d.periods.split(","));
          const value = Array.from(mark, (ch, i) => selected.has(String(i)) ? "P" : ch).join("");
          record(state, x.a, {
            key: randomUUID(),
            action: "request",
            session: s.id,
            base: s.base,
            adjustment: true,
            marks: { ...effective(s), [e.ref]: value },
            reason: d.reason,
          }, x.now, e.id);
        },
        name(e.ref) + " · " + v.start,
      );
    }
  }
}
export function workload(x: Context) {
  const {
    row,
    hod,
    manager,
    staff,
    all,
    last,
    self,
    form,
    add,
    name,
    anchor,
    state,
    now,
    screen,
  } = x;
  const start = monday(anchor),
    end = addDays(start, 6),
    slots = x.lessons();
  const week = slots.filter((l) => l.date >= start && l.date <= end);
  const exams = all("exam").filter(
    (e) => last("publishExam", e.id) && !last("cancelExam", e.id),
  );
  const away = (id: string, date: string) =>
    all("leave", id).some(
      (e) =>
        decision(x, e) === "Approve" && e.v.start <= date && date <= e.v.end,
    );
  const plan = state.calendar?.weeks[start]?.findLast(
    (v) => v.status === "published",
  )?.plan;
  const grid = plan ? settings(plan) : null;
  const conflict = (id: string, date: string, a: string, b: string) =>
    away(id, date) ||
    slots.some(
      (l) => l.date === date && l.teacher === id && l.start < b && l.end > a,
    ) ||
    exams.some(
      (e) =>
        e.v.staff === id &&
        e.v.start < date + "T" + b &&
        e.v.end > date + "T" + a,
    ) ||
    grid?.blocks.some(
      (r) =>
        r.type === "faculty" &&
        r.id === staff.find((p) => p.id === id)?.data.identifier &&
        r.day === days[(new Date(date).getUTCDay() + 6) % 7] &&
        r.start < b &&
        r.end > a,
    );
  screen.tips.push(
    "Week of " +
      start +
      ". Hours use published class times and submitted registers. Cover applies to the selected duty for one day, including its consecutive periods.",
  );
  if (hod && staff.length) {
    form(
      "limit",
      "Set weekly designation range",
      [
        pick("designation", "Designation", [
          ...new Set(staff.map((p) => p.data.designation).filter(Boolean)),
        ]),
        field("min", "Minimum hours", "number"),
        field("max", "Maximum hours", "number"),
        reason,
      ],
      (v) => {
        check(+v.min <= +v.max && +v.max <= 168);
        add("limit", v.designation, { ...v, start });
      },
    );
    form(
      "extra",
      "Record additional workload",
      [
        pick("faculty", "Faculty", staff.map(pair)),
        pick("type", "Duty", [
          "Administration",
          "Mentoring",
          "Project guidance",
          "Exam duty",
        ]),
        field("hours", "Hours", "number"),
        reason,
      ],
      (v) => {
        amount(v.hours, 168, 0.01);
        add("extra", v.faculty, { ...v, start });
      },
    );
  }
  const loads = new Map<string, number>();
  for (const p of staff.filter((p) => manager || p.id === self)) {
    const mine = week.filter((l) => l.teacher === p.id);
    const hours = (arr: typeof mine) =>
      arr.reduce((n, l) => n + (minutes(l.end) - minutes(l.start)) / 60, 0);
    const exam = exams.filter(
      (e) =>
        e.v.staff === p.id &&
        e.v.start.slice(0, 10) >= start &&
        e.v.start.slice(0, 10) <= end,
    );
    const extras = all("extra", p.id).filter((e) => e.v.start === start);
    const work =
      extras.reduce((n, e) => n + +e.v.hours, 0) +
      exam.reduce((n, e) => n + (time(e.v.end) - time(e.v.start)) / 3600000, 0);
    const total = hours(mine) + work;
    loads.set(p.id, total);
    const limit = all("limit", p.data.designation)
      .filter((e) => e.v.start <= start)
      .sort((a, b) => b.v.start.localeCompare(a.v.start) || b.at - a.at)[0]?.v;
    const status = !limit
      ? "No range"
      : total > +limit.max
        ? "Overload"
        : total < +limit.min
          ? "Underload"
          : "In range";
    row(
      "Weekly workload",
      "Faculty|Lecture h|Tutorial h|Practical h|Cover h included|Other h|Total h|Taught h|Range|Status",
      [
        name(p.id),
        ...["L", "T", "P"].map((part) =>
          hours(mine.filter((l) => l.part === part)).toFixed(2),
        ),
        hours(
          mine.filter((l) =>
            state.courses?.covers.some(
              (c) =>
                c.offer === l.offer &&
                c.index === l.index &&
                c.start <= l.date &&
                c.end >= l.date,
            ),
          ),
        ).toFixed(2),
        work.toFixed(2),
        total.toFixed(2),
        hours(
          mine.filter((l) => state.attendance?.records[l.slot]?.history.length),
        ).toFixed(2),
        limit ? limit.min + "–" + limit.max : "—",
        status,
      ],
    );
    for (const e of extras)
      row("Additional duties", "Faculty|Duty|Hours|Details", [
        name(p.id),
        e.v.type,
        e.v.hours,
        e.v.reason,
      ]);
    for (const e of exam)
      row("Invigilation", "Faculty|Exam|Start|End|Room", [
        name(p.id),
        e.v.type,
        e.v.start,
        e.v.end,
        e.v.room,
      ]);
    if (grid)
      days.forEach((d, i) => {
        const date = addDays(start, i),
          free = (grid.periods.get(d) ?? []).filter(
            (t) => !conflict(p.id, date, t.start, t.end),
          );
        if (free.length)
          row("Free periods", "Faculty|Day|Available", [
            name(p.id),
            date,
            free.map((t) => t.start + "–" + t.end).join(", "),
          ]);
      });
  }
  const seen = new Set<string>();
  for (const l of week) {
    const key = l.duty + "/" + l.date;
    if (!manager || seen.has(key) || time(l.date + "T" + l.start) <= now)
      continue;
    seen.add(key);
    const matches = week.filter((t) => t.duty === l.duty && t.date === l.date);
    if (
      matches.some((t) => time(t.date + "T" + t.start) <= now) ||
      state.courses?.covers.some(
        (c) =>
          c.offer === l.offer &&
          c.index === l.index &&
          c.start <= l.date &&
          c.end >= l.date,
      )
    )
      continue;
    const candidates = staff
      .filter(
        (p) =>
          p.id !== l.teacher &&
          p.data.joined <= l.date &&
          !matches.some((t) => conflict(p.id, t.date, t.start, t.end)),
      )
      .map((p) => ({
        p,
        score:
          x.offers.some(
            (o) =>
              o.subject === x.offers.find((o) => o.id === l.offer)?.subject &&
              o.duties.some((d) => d.faculty === p.id),
          ) ||
          p.data.specialization
            ?.toLowerCase()
            .split(/[,;]/)
            .some(
              (s) =>
                s.trim().length >= 3 &&
                l.title.toLowerCase().includes(s.trim()),
            ),
        hours: loads.get(p.id) ?? 0,
      }))
      .sort(
        (a, b) => Number(!!b.score) - Number(!!a.score) || a.hours - b.hours,
      );
    const group =
      l.title + " · " + l.date + " " + l.start + " · " + name(l.teacher);
    const options = candidates.map(({ p, score, hours }): [string, string] => [
      p.id,
      name(p.id) +
        " · " +
        hours.toFixed(1) +
        " h" +
        (score ? " · subject match" : ""),
    ]);
    row(
      "Cover recommendations",
      "Class|Periods|Available, ranked by expertise and load",
      [group, matches.length, options.map((v) => v[1]).join("\n") || "None"],
    );
    if (options.length)
      form(
        "cover:" + key,
        "Request cover",
        [
          pick("sub", "Substitute", options),
          pick("type", "Mode", hod ? ["Standard", "Emergency"] : ["Standard"]),
          reason,
        ],
        (v) => {
          check(
            !all("cover", key).some(
              (e) =>
                !last("coverDecision", e.id) &&
                last("accept", e.id)?.v.decision !== "Reject",
            ),
            "Pending request exists.",
          );
          add("cover", key, {
            ...v,
            offer: l.offer,
            index: String(l.index),
            date: l.date,
            original: l.teacher,
            title: l.title,
          });
        },
        group,
      );
  }
  for (const e of all("cover")) {
    const v = e.v,
      response = last("accept", e.id),
      review = last("coverDecision", e.id);
    if (!manager && v.sub !== self && v.original !== self) continue;
    const group = v.title + " · " + v.date + " · " + name(v.sub);
    row(
      "Substitution requests",
      "Class|Date|Original|Substitute|Mode|Response|Decision|When",
      [
        v.title,
        v.date,
        name(v.original),
        name(v.sub),
        v.type,
        response?.v.decision ?? "Pending",
        review?.v.decision ?? "Pending",
        stamp(e.at),
      ],
    );
    if (review || response?.v.decision === "Reject") continue;
    if (x.faculty && v.sub === self && !response)
      form(
        "accept:" + e.id,
        "Accept or decline cover",
        [pick("decision", "Response", ["Accept", "Reject"]), reason],
        (d) => add("accept", e.id, d),
        group,
      );
    if (hod)
      form(
        "coverDecision:" + e.id,
        "Decide cover",
        [choice, reason],
        (d) => {
          if (d.decision === "Approve") {
            check(
              response?.v.decision === "Accept" || v.type === "Emergency",
              "Await substitute acceptance.",
            );
            const c = state.courses,
              matched = slots.filter(
                (l) =>
                  l.offer === v.offer &&
                  l.index === +v.index &&
                  l.date === v.date,
              );
            check(
              c &&
                matched.length &&
                matched.every(
                  (l) =>
                    l.teacher === v.original &&
                    time(l.date + "T" + l.start) > now,
                ) &&
                staff.some((p) => p.id === v.sub && p.data.joined <= v.date) &&
                !c.covers.some(
                  (t) =>
                    t.offer === v.offer &&
                    t.index === +v.index &&
                    t.start <= v.date &&
                    v.date <= t.end,
                ),
              "Cover is obsolete or conflicts with another assignment.",
            );
            c.covers.push({
              offer: v.offer,
              index: +v.index,
              start: v.date,
              end: v.date,
              faculty: v.sub,
            });
            c.revision++;
            guardWeeks(state, now);
          }
          add("coverDecision", e.id, d);
        },
        group,
      );
  }
}
