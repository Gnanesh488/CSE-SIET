import { createHash, randomUUID } from "node:crypto";
import {
  assessmentAccess,
  attempts,
  kinds,
  isScore,
  statuses,
  ticks,
  type Cell,
  type Component,
  type Course,
  type Definition,
  type Entry,
  type View,
} from "@/shared/assessments";
import { assigned } from "@/shared/courses";
import { categories } from "@/shared/academics";
import { localDay } from "../academics/catalogue";
import { fits } from "../courses/validation";
import { requireThat as check, type Actor } from "../records/register";
import type { State } from "../auth/policy";
export type Gradebook = Record<
  string,
  { revision: number; components: Component[] }
>;
const windowMs = 48 * 3600000;
const missing = (): Cell => ({ history: [], editable: false });
const clean = (v: unknown, max = 300) => {
  check(
    typeof v === "string" &&
      v.trim().length >= 3 &&
      v.length <= max &&
      !/[\u0000-\u001f]/.test(v),
    "Use a descriptive name or reason of at least 3 characters.",
  );
  return v.trim();
};
export function assessments(state: State, a: Actor, now: number): View {
  const mode = assessmentAccess(a.active);
  check(mode);
  const today = localDay(now),
    courses: Course[] = [],
    people = state.register?.people ?? [],
    catalogue = state.courses;
  const me = people.find(
    (p) =>
      p.kind === mode &&
      p.owner === a.account.id &&
      !p.archived &&
      p.data.status === "active",
  );
  if (!catalogue || (mode !== "review" && !me)) return { mode, today, courses };
  const map = new Map(people.map((p) => [p.id, p]));
  for (const offer of catalogue.offers) {
    const subject = catalogue.subjects.find((s) => s.id === offer.subject);
    if (!subject) continue;
    const edition = state.academics?.entries.find(
      (e) => e.id === subject.scheme,
    );
    if (!edition) continue;
    const d = edition.data,
      index = categories.indexOf(subject.data.category),
      id = offer.id,
      book = state.assessments?.[id];
    const rules = {
      scheme: edition.code + " v" + edition.version,
      method: d["method" + index],
      pattern: d["pattern" + index],
      count: +d["count" + index],
      maximum: subject.data.ia,
      minimum: subject.data.iaMin,
      round: d.round,
      scale: +d.scale,
    };
    const mine = offer.duties.filter(
      (_, i) => assigned(offer, i, catalogue.covers, today) === me?.id,
    );
    if (
      mode === "faculty" &&
      (!mine.length || offer.closed || today < offer.start || today > offer.end)
    )
      continue;
    if (mode === "student" && !offer.seats.some((x) => x.student === me!.id))
      continue;
    const seats = offer.seats.filter((x) =>
      mode === "student"
        ? x.student === me!.id
        : mode === "review" ||
          (mine.some((m) => !m.lab || m.lab === x.lab) &&
            fits(state, catalogue, offer, x.student, x.backlog, today)),
    );
    const students = seats
      .map((x) => {
        const p = map.get(x.student)!;
        return {
          id: p.id,
          name: p.data.name,
          usn: p.data.identifier,
          lab: x.lab,
        };
      })
      .sort((p, q) => p.usn.localeCompare(q.usn));
    const components: Component[] = [];
    for (const c of book?.components ?? []) {
      const duties = mine.filter((m) => m.part === c.part);
      if (mode === "faculty" && !duties.length) continue;
      const rows: Component["rows"] = {};
      for (const person of students) {
        if (
          mode === "faculty" &&
          !duties.some((m) => !m.lab || m.lab === person.lab)
        )
          continue;
        const row = c.rows[person.id] ?? missing();
        const editable =
          c.stage === "Open" &&
          (row.history.length
            ? !row.history[0].source && now < row.history[0].at + windowMs
            : today <= c.due);
        rows[person.id] = {
          editable,
          history:
            mode === "student"
              ? row.history.map((h) => ({
                  ...h,
                  by: "",
                  reason: "",
                  source: undefined,
                }))
              : row.history,
          draft: mode === "faculty" ? row.draft : undefined,
        };
      }
      components.push({
        ...c,
        rows,
        events: mode === "review" ? c.events : [],
        requests: c.requests.filter(
          (t) =>
            mode === "review" || (t.by === a.account.id && rows[t.student]),
        ),
      });
    }
    const base = createHash("sha256")
      .update(
        JSON.stringify([
          id,
          book?.revision ?? 0,
          offer.closed,
          students,
          mine,
          mode,
          a.active.id,
        ]),
      )
      .digest("hex");
    courses.push({
      id,
      base,
      rules,
      students,
      components,
      title: [
        subject.data.code + " · " + subject.data.name,
        offer.yearLabel,
        offer.batchLabel,
        "S" + subject.data.semester,
        offer.section,
      ].join(" / "),
      parts: [...new Set(offer.duties.map((d) => d.part))],
      start: offer.start,
      end: offer.end,
      closed: !!offer.closed,
      configured: !!book,
    });
  }
  return { mode, today, courses };
}
function definition(course: Course, raw: unknown, index: number): Component {
  check(raw && typeof raw === "object");
  const { name, kind, part, max, due } = raw as Definition;
  check(
    kinds.includes(kind) && course.parts.includes(part),
    "Select a valid component and teaching duty.",
  );
  check(
    typeof max === "string" && isScore(max) && ticks(max) > 0n,
    "Use a positive maximum with up to four decimal places.",
  );
  check(
    typeof due === "string" &&
      /^\d{4}-\d\d-\d\d$/.test(due) &&
      Number.isFinite(Date.parse(due)) &&
      new Date(due).toISOString().slice(0, 10) === due &&
      due >= course.start &&
      due <= course.end,
    "Deadline must be within the teaching term.",
  );
  return {
    name: clean(name, 80),
    kind,
    part,
    max,
    due,
    index,
    stage: "Open",
    events: [],
    rows: {},
    requests: [],
  };
}
export function entry(raw: unknown, c: Definition, allowBlank = false): Entry {
  check(raw && typeof raw === "object" && !Array.isArray(raw));
  const { value, attempt } = raw as Entry;
  check(
    typeof value === "string" &&
      attempts.includes(attempt) &&
      ((allowBlank && value === "") ||
        statuses.includes(value) ||
        (isScore(value) && ticks(value) <= ticks(c.max))),
    "Use a valid mark up to " + c.max + ", Absent, Pending or Exempted.",
  );
  check(
    attempt === "Regular" || isScore(value),
    "Makeup and improvement attempts need numeric marks.",
  );
  return { value, attempt };
}
function changed(e: Entry, row: Cell) {
  const old = row.history.at(-1);
  if (e.attempt === "Improvement")
    check(
      old && isScore(old.value) && ticks(e.value) > ticks(old.value),
      "An improvement must exceed the existing score.",
    );
  if (e.attempt === "Makeup")
    check(old?.value === "Absent", "Makeup replaces an absence.");
  check(
    !old || old.value !== e.value || old.attempt !== e.attempt,
    "Choose a changed mark.",
  );
}
export function changeAssessment(
  state: State,
  a: Actor,
  b: Record<string, unknown>,
  now: number,
) {
  const v = assessments(state, a, now),
    course = v.courses.find((s) => s.id === b.course);
  check(course && !course.closed, "Course unavailable or archived.");
  check(course.base === b.base, "The register changed. Reload before editing.");
  const by = a.account.id,
    action = b.action,
    store = (state.assessments ??= {});
  if (action === "configure") {
    check(v.mode === "review" && !course.configured);
    check(
      Array.isArray(b.components) && b.components.length === course.rules.count,
      "Match the approved assessment count.",
    );
    const components = b.components.map((x, i) => definition(course, x, i));
    check(
      new Set(components.map((c) => c.name.toLowerCase())).size ===
        components.length,
      "Use different component names.",
    );
    store[course.id] = { revision: 1, components };
  } else {
    const scope = course.components.find((c) => c.index === b.index),
      book = store[course.id];
    check(scope && book);
    const c = book.components[scope.index];
    const reason =
      action === "draft" || action === "discard" ? "Draft" : clean(b.reason);
    function append(id: string, row: Cell, e: Entry, source?: string) {
      row.history.push({ ...e, by, at: now, reason, source });
      delete row.draft;
      for (const r of c.requests)
        if (r.student === id && r.status === "Pending") r.status = "Superseded";
    }
    if (action === "discard") {
      const id = b.student;
      check(
        v.mode === "faculty" &&
          c.stage === "Open" &&
          typeof id === "string" &&
          Object.hasOwn(scope.rows, id) &&
          scope.rows[id].draft,
      );
      delete c.rows[id].draft;
    } else if (action === "draft" || action === "submit") {
      check(v.mode === "faculty" && c.stage === "Open");
      check(
        b.entries && typeof b.entries === "object" && !Array.isArray(b.entries),
      );
      const entries = Object.entries(b.entries);
      check(entries.length, "Choose at least one student.");
      check(
        action === "draft" || b.verified === true,
        "Verify entries before submission.",
      );
      for (const [id, raw] of entries) {
        check(
          Object.hasOwn(scope.rows, id) && scope.rows[id].editable,
          "Entry locked, overdue or outside your assignment. Use a correction request.",
        );
        const e = entry(raw, c, action === "draft"),
          row = (c.rows[id] ??= missing());
        if (action === "draft") {
          if (
            e.value &&
            (row.history.at(-1)?.value !== e.value ||
              row.history.at(-1)?.attempt !== e.attempt)
          )
            row.draft = e;
          else delete row.draft;
        } else {
          changed(e, row);
          append(id, row, e);
        }
      }
    } else if (action === "request") {
      const student = b.student;
      check(typeof student === "string" && Object.hasOwn(scope.rows, student));
      const row = (c.rows[student] ??= missing());
      check(
        v.mode === "faculty" ||
          (v.mode === "student" && row.history.length > 0),
      );
      const proposed = entry(b.proposed, c);
      check(
        proposed.value !== "Pending" &&
          !(v.mode === "student" && proposed.value === "Exempted"),
      );
      changed(proposed, row);
      check(
        !c.requests.some(
          (t) => t.student === student && t.status === "Pending",
        ),
        "This entry is already under review.",
      );
      c.requests.push({
        id: randomUUID(),
        student,
        at: now,
        by,
        reason,
        proposed,
        status: "Pending",
      });
    } else {
      check(v.mode === "review");
      if (action === "approve" || action === "reject") {
        const t = c.requests.find(
          (t) => t.id === b.request && t.status === "Pending",
        );
        check(t && t.by !== by, "An independent reviewer is required.");
        if (action === "approve") {
          const row = c.rows[t.student];
          changed(t.proposed, row);
          append(t.student, row, t.proposed, t.id);
        }
        t.decision = reason;
        t.status = action === "approve" ? "Approved" : "Rejected";
      } else {
        check(
          (action === "lock" && c.stage === "Open") ||
            (action === "publish" && c.stage === "Locked"),
          "Check the current review stage.",
        );
        check(
          !c.requests.some((t) => t.status === "Pending"),
          "Resolve open requests first.",
        );
        check(
          course.students.length &&
            course.students.every((p) => {
              const row = c.rows[p.id];
              return (
                row?.history.length &&
                !row.draft &&
                row.history.at(-1)!.value !== "Pending"
              );
            }),
          "Resolve drafts, missing and pending marks before locking.",
        );
        check(
          !Object.values(c.rows).some((row) =>
            row.history.some((h) => h.by === by && !h.source),
          ),
          "A different reviewer must finalize your entries.",
        );
        c.stage = action === "lock" ? "Locked" : "Published";
      }
      c.events.push({ by, action, at: now, reason });
    }
    book.revision++;
  }
  state.audit.push({
    at: now,
    actor: a.account.identifier,
    role: a.active.role,
    department: a.active.department!.id,
    subject: course.id,
    action: "assessments." + action,
    reason: "Assessment register revision " + store[course.id].revision,
  });
}
