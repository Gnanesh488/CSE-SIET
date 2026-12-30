import { deliveryIndex } from "./parents";
import { type Context, field, pick, choice, reason, time } from "./core";
import { stamp } from "@/shared/campus";
import { requireThat as check } from "../records/register";
import {
  assignMentor,
  directory,
  mentorProgress,
} from "../integration/overview";
import { currentResult, gpa } from "./exams";
import type { Fields } from "@/shared/records";

export function transcript(x: Context, id: string) {
  const schemes = new Map<
    string,
    { rules: Fields; marks: Map<string, Fields | undefined> }
  >();
  for (const o of x.offers) {
    if (!o.seats.some((t) => t.student === id)) continue;
    const s = x.state.courses!.subjects.find((s) => s.id === o.subject);
    const rules = x.state.academics?.entries.find(
      (e) => e.id === s?.scheme,
    )?.data;
    if (!s || !rules) continue;
    const group = schemes.get(s.scheme) ?? {
      rules,
      marks: new Map<string, Fields | undefined>(),
    };
    const key = s.data.semester + " / " + s.data.code;
    const result = currentResult(
      x
        .all("result", o.id)
        .filter((r) => r.v.student === id && x.last("publishResult", r.id)),
      rules.repeat,
    );
    const prior = group.marks.get(key);
    if (
      !prior ||
      (result &&
        (rules.repeat !== "Best verified" || +result.v.points >= +prior.points))
    )
      group.marks.set(key, result?.v);
    schemes.set(s.scheme, group);
  }
  const rows = [...schemes.values()];
  const pending =
    !rows.length || rows.some((g) => [...g.marks.values()].some((v) => !v));
  const failures = rows.flatMap((g) =>
    [...g.marks].filter(([, v]) => v?.outcome === "Fail").map(([key]) => key),
  );
  const cgpa =
    rows.length === 1
      ? gpa([...rows[0].marks.values()], rows[0].rules)
      : "Unavailable";
  return { pending, failures, cgpa };
}
export function mentoring(x: Context) {
  const {
    state,
    a,
    hod,
    student,
    now,
    form,
    add,
    all,
    last,
    row,
    name,
    today,
  } = x;
  const { mentors } = directory(state, now);
  const delivery = deliveryIndex(state);
  const counts = new Map([...mentors.keys()].map((id) => [id, 0]));
  for (const p of x.students) {
    const g = x.mentor(p)?.grant;
    if (g) counts.set(g, (counts.get(g) ?? 0) + 1);
  }
  if (hod) {
    x.screen.tips.push(
      "Use Workspace for manual assignment and reassignment. Balanced allocation fills up to 250 unassigned places after confirmation.",
    );
    for (const [id, m] of mentors)
      row("Mentor groups", "Mentor|Assigned", [m.label, counts.get(id)!]);
    const plan = x.students
      .filter((p) => !p.pending && !x.mentor(p))
      .slice(0, 250)
      .flatMap((p) => {
        const g = [...counts].sort((a, b) => a[1] - b[1])[0]?.[0];
        if (!g) return [];
        counts.set(g, counts.get(g)! + 1);
        row("Suggested assignments", "Student|Mentor", [
          name(p.id),
          mentors.get(g)!.label,
        ]);
        return [{ id: p.id, revision: p.revision, grant: g }];
      });
    if (plan.length)
      form("balance", "Confirm balanced allocation", [reason], (v) => {
        for (const [grant, students] of Map.groupBy(plan, (p) => p.grant))
          assignMentor(state, a, { grant, students, reason: v.reason }, now);
        add("allocation", "CSE", { count: String(plan.length) });
      });
    for (const e of state.register?.mentoring ?? [])
      row("Assignment history", "Student|Mentor|Changed|Reason", [
        name(e.student),
        e.grant
          ? (mentors.get(e.grant)?.label ?? "Inactive mentor")
          : "Removed",
        stamp(e.at),
        e.reason,
      ]);
  }
  for (const p of x.students) {
    const g = x.mentor(p),
      mine =
        g &&
        g.grant === a.active.id &&
        a.active.role === "mentor" &&
        g.m?.owner === x.uid;
    if (!hod && !mine && !(student && p.id === x.self)) continue;
    const id = p.id,
      label = name(id);
    if (!g?.m) continue;
    const progress = mentorProgress(state, p),
      { failures, cgpa, pending } = transcript(x, id);
    const flags = progress.filter((t) => t.alert).length;
    row(
      "Mentorship overview",
      "Student|Mentor|CGPA|Active backlogs|Academic alerts|Review",
      [
        label,
        name(g.m.id),
        cgpa,
        failures.join(", ") || (pending ? "Incomplete" : "None"),
        flags,
        flags || failures.length ? "Follow up" : "No current flags",
      ],
    );
    for (const t of progress)
      row("Academic summary", "Student|Subject|Attendance|IA|Alert", [
        label,
        t.subject,
        t.attendance,
        t.marks,
        t.alert,
      ]);
    if (mine)
      for (const t of all("message", id))
        row(
          "Parent communication history",
          "Student|Topic|Channel|Time|Delivery",
          [
            label,
            t.v.topic,
            t.v.channel,
            stamp(t.at),
            delivery(t).status,
          ],
        );
    const date = field("date", "Appointment in IST", "datetime-local");
    const upcoming = (v: Fields) =>
      check(time(v.date) > now, "Choose a future time.");
    if (student)
      form(
        "requestMeeting",
        "Request appointment",
        [date, field("topic", "General topic")],
        (v) => {
          upcoming(v);
          add("appointment", id, { ...v, grant: g.grant! });
        },
        label,
      );
    if (mine) {
      form(
        "book:" + id,
        "Schedule meeting",
        [date, pick("kind", "Meeting", ["Student", "Parent", "Follow-up"])],
        (v) => {
          upcoming(v);
          add("meeting", id, { ...v, grant: g.grant! });
        },
        label,
      );
      form(
        "plan:" + id,
        "Share improvement plan",
        [
          field("goal", "Goal and actions", "textarea"),
          field("due", "Follow-up date", "date"),
        ],
        (v) => {
          check(v.due >= today);
          add("improvement", id, v);
        },
        label,
      );
      form(
        "counsel:" + id,
        "Save confidential note",
        [field("note", "Private counselling note", "textarea")],
        (v) => add("counsel", id, { ...v, grant: g.grant! }),
        label,
      );
      for (const e of all("counsel", id).filter(
        (e) => e.by === x.uid && e.v.grant === g.grant,
      ))
        row("Private counselling notes", "Student|When|Note", [
          label,
          stamp(e.at),
          e.v.note,
        ]);
    }
    for (const e of all("appointment", id)) {
      const reply = last("appointmentDecision", e.id);
      row("Appointments", "Student|Requested IST|Topic|Status", [
        label,
        e.v.date,
        hod ? "Private" : e.v.topic,
        reply?.v.decision ?? (g.grant === e.v.grant ? "Pending" : "Reassigned"),
      ]);
      if (mine && !reply && g.grant === e.v.grant)
        form(
          "appointment:" + e.id,
          "Review appointment · " + e.v.date,
          [choice],
          (v) => {
            if (v.decision === "Approve") {
              upcoming(e.v);
              add("meeting", id, {
                date: e.v.date,
                kind: "Student",
                grant: g.grant!,
              });
            }
            add("appointmentDecision", e.id, v);
          },
          label,
        );
    }
    for (const e of all("meeting", id)) {
      const summary = last("summary", e.id);
      row("Meetings", "Student|Kind|Time IST|Status|Shared outcome", [
        label,
        e.v.kind,
        e.v.date,
        summary
          ? "Recorded"
          : e.v.grant !== g.grant
            ? "Reassigned"
            : time(e.v.date) <= now
              ? "Record due"
              : "Scheduled",
        summary?.v.outcome ?? "—",
      ]);
      if (mine && !summary && e.v.grant === g.grant && time(e.v.date) <= now)
        form(
          "summary:" + e.id,
          "Record meeting · " + e.v.date,
          [field("outcome", "Outcome shared with student and HOD", "textarea")],
          (v) => add("summary", e.id, v),
          label,
        );
    }
    for (const e of all("improvement", id)) {
      const done = last("followup", e.id);
      row("Improvement plans", "Student|Goal|Follow-up|Status", [
        label,
        e.v.goal,
        e.v.due,
        done?.v.outcome ?? (e.v.due <= today ? "Follow-up due" : "Open"),
      ]);
      if (mine && !done)
        form(
          "followup:" + e.id,
          "Close follow-up · " + e.v.goal.slice(0, 45),
          [field("outcome", "Shared outcome", "textarea")],
          (v) => add("followup", e.id, v),
          label,
        );
    }
  }
}
