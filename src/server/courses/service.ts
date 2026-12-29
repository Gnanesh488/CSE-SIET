import { randomUUID } from "node:crypto";
import { approved } from "@/shared/academics";
import {
  assigned,
  courseAccess,
  labNames,
  type CourseState,
  type CourseView,
  type RequestData,
} from "@/shared/courses";
import { localDay } from "../academics/catalogue";
import { plain } from "../academics/validation";
import type { State } from "../auth/policy";
import { type Actor, requireThat as check } from "../records/register";
import { apply, eligible, fits, proposed } from "./validation";
export function emptyCourses(): CourseState {
  return { revision: 0, subjects: [], offers: [], covers: [], requests: [] };
}
function own(state: State, actor: Actor) {
  return state.register?.people.find(
    (p) =>
      !p.archived &&
      p.owner === actor.account.id &&
      p.kind === actor.active.role &&
      p.data.status === "active" &&
      (p.kind === "faculty" || +p.data.semester >= 3),
  );
}
export function courseView(
  state: State,
  actor: Actor,
  now: number,
): CourseView {
  const mode = courseAccess(actor.active);
  check(mode);
  const today = localDay(now),
    c = state.courses ?? emptyCourses(),
    entries = state.academics?.entries ?? [];
  const view: CourseView = {
    ...emptyCourses(),
    mode,
    today,
    subjects: c.subjects,
    revision: c.revision,
    staff: [],
    students: [],
    schemes: [],
    years: [],
    batches: [],
    choices: [],
  };
  const manage = mode === "review" || mode === "plan";
  const people = state.register?.people ?? [];
  const me = own(state, actor);
  if (manage) {
    view.requests = c.requests;
    view.offers = c.offers;
    view.covers = c.covers;
    for (const e of entries) {
      if (e.status !== "approved") continue;
      const ref = { id: e.id, label: e.code + " v" + e.version };
      if (e.kind === "scheme") view.schemes.push(ref);
      if (e.kind === "batch")
        view.batches.push({
          ...ref,
          scheme: e.data.scheme,
          sections: e.data.sections.split(","),
        });
      if (e.kind === "year" && approved(entries, "year", e.code)?.id === e.id)
        view.years.push(ref);
    }
  } else if (me) {
    for (const o of c.offers) {
      if (o.closed) continue;
      const s = c.subjects.find((x) => x.id === o.subject)!;
      const duties = o.duties.map((d, i) => ({
        ...d,
        faculty: assigned(o, i, c.covers, today),
      }));
      if (mode === "faculty") {
        const mine = duties.filter((d) => d.faculty === me.id);
        if (!mine.length) continue;
        const seats =
          today >= o.start && today <= o.end
            ? o.seats
                .filter(
                  (seat) =>
                    fits(state, c, o, seat.student, seat.backlog, today) &&
                    mine.some((d) => !d.lab || d.lab === seat.lab),
                )
                .map((seat) => ({ ...seat, backlog: false }))
            : [];
        view.offers.push({ ...o, duties: mine, seats });
      } else if (mode === "student") {
        const seat = o.seats.find((x) => x.student === me.id);
        if (
          seat &&
          (today > o.end || fits(state, c, o, me.id, seat.backlog, today))
        )
          view.offers.push({
            ...o,
            seats: [seat],
            duties: duties.filter((d) => !d.lab || d.lab === seat.lab),
          });
        else if (s.data.group && eligible(state, c, o, me.id, false, today)) {
          const pending = c.requests.some(
            (r) =>
              !r.decision &&
              r.payload.kind === "enrolment" &&
              r.payload.offer === o.id &&
              r.payload.seats.some((x) => x.student === me.id),
          );
          view.choices.push({
            offer: o.id,
            subject: s.id,
            label: o.yearLabel + " · " + o.section,
            labs: labNames(o),
            pending,
          });
        }
      }
    }
  }
  const staff = new Set(
    view.offers.flatMap((o) => o.duties.map((d) => d.faculty)),
  );
  const students = new Set(
    view.offers.flatMap((o) => o.seats.map((s) => s.student)),
  );
  for (const p of people) {
    if (p.archived) continue;
    const d = p.data,
      ref = { id: p.id, label: d.identifier + " · " + d.name };
    if (p.kind === "faculty" && (manage || staff.has(p.id)))
      view.staff.push(ref);
    if (
      p.kind === "student" &&
      +d.semester >= 3 &&
      (manage || students.has(p.id))
    ) {
      if (manage)
        view.students.push({
          ...ref,
          semester: d.semester,
          section: d.section,
          batch: d.batch,
          scheme: d.scheme,
        });
      else
        view.students.push({
          ...ref,
          batch: "",
          scheme: "",
          section: "",
          semester: "",
        });
    }
  }
  return structuredClone(view);
}
export function changeCourses(
  state: State,
  actor: Actor,
  b: Record<string, unknown>,
  now: number,
) {
  const mode = courseAccess(actor.active);
  check(mode && mode !== "catalogue" && mode !== "faculty");
  const c = (state.courses ??= emptyCourses());
  check(
    c.revision === b.revision,
    "Courses changed. Refresh and review the current list.",
  );
  const by = actor.account.identifier,
    today = localDay(now);
  let id: string, reason: string;
  if (b.action === "submit") {
    let payload: RequestData;
    if (mode === "student") {
      const me = own(state, actor),
        o = c.offers.find((x) => x.id === b.offer);
      check(
        me &&
          o &&
          b.kind === "elective" &&
          c.subjects.find((s) => s.id === o.subject)?.data.group,
        "Choose an available elective.",
      );
      payload = {
        kind: "enrolment",
        offer: o.id,
        seats: [
          { student: me.id, backlog: false, lab: plain(b.lab ?? "", 32) },
        ],
      };
      reason = "Student elective request";
    } else {
      reason = plain(b.note, 240);
      check(reason.length >= 3, "Provide a reason or verification reference.");
      payload = proposed(state, c, b);
    }
    apply(state, structuredClone(c), payload, today);
    for (const r of c.requests) {
      if (r.decision) continue;
      const p = r.payload;
      if (p.kind === "enrolment" && payload.kind === "enrolment") {
        check(
          p.offer !== payload.offer ||
            !p.seats.some((x) =>
              payload.seats.some((y) => x.student === y.student),
            ),
          "An enrolment request is already pending.",
        );
      } else if (p.kind === payload.kind) {
        // Reuse the publication constraints to catch collisions with pending proposals.
        const staged = structuredClone(c);
        try {
          apply(state, staged, p, today);
        } catch {
          continue;
        }
        apply(state, staged, payload, today);
      }
    }
    id = randomUUID();
    c.requests.push({ id, at: now, by, note: reason, payload });
  } else {
    check(
      mode === "review" && (b.action === "approve" || b.action === "reject"),
    );
    const r = c.requests.find((x) => x.id === b.id && !x.decision);
    check(
      r && r.by !== by,
      "An independent HOD must review a pending request.",
    );
    id = r.id;
    reason = plain(b.reason, 240);
    check(reason.length >= 3, "Enter the decision reason.");
    if (b.action === "approve") {
      if (r.payload.kind === "enrolment")
        check(
          !state.assessments?.[r.payload.offer]?.components.some(
            (x) => x.stage !== "Open",
          ),
          "Enrolment closed after assessment locking.",
        );
      apply(state, c, r.payload, today);
    }
    r.decision = { by, reason, at: now, approved: b.action === "approve" };
  }
  c.revision++;
  state.audit.push({
    actor: by,
    at: now,
    action: "courses." + b.action,
    subject: id,
    department: actor.active.department?.id,
    role: actor.active.role,
    reason: "Course review log",
  });
}
export function protectReferences(before: State, after: State) {
  const c = before.courses;
  if (!c || !after.register) return;
  const removed = after.register.people.filter(
    (p) =>
      p.archived &&
      !before.register?.people.find((x) => x.id === p.id)?.archived,
  );
  for (const p of removed) {
    check(
      !c.offers.some(
        (o) =>
          o.seats.some((x) => x.student === p.id) ||
          o.duties.some((d) => d.faculty === p.id),
      ) && !c.covers.some((x) => x.faculty === p.id),
      "Course history uses this record. Rollback is unavailable.",
    );
  }
}
