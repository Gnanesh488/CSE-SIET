import { randomUUID } from "node:crypto";
import {
  academicAccess,
  approved,
  labels,
  type Edition,
  type AcademicView,
  type Kind,
  type Catalogue,
} from "@/shared/academics";
import type { Fields, View, Report } from "@/shared/records";
import {
  empty,
  mutate,
  requireThat as check,
  type Actor,
} from "../records/register";
import type { State } from "../auth/policy";
import { validate, plain } from "./validation";
export function localDay(now: number) {
  return new Date(now + 330 * 60000).toISOString().slice(0, 10);
}
export function showCatalogue(
  state: State,
  actor: Actor,
  now: number,
): AcademicView {
  const mode = academicAccess(actor.active);
  check(mode);
  const catalogue = state.academics ?? { revision: 0, entries: [] };
  const entries = catalogue.entries
    .filter((e) =>
      e.kind === "handover"
        ? mode === "review" ||
          (mode === "send" && e.author === actor.account.id)
        : mode !== "send" && (mode !== "read" || e.status === "approved"),
    )
    .map((e) => {
      const visible = { ...e };
      delete visible.author;
      if (mode === "read") {
        delete visible.by;
        delete visible.decision;
      }
      return visible;
    });
  return structuredClone({
    mode,
    today: localDay(now),
    revision: catalogue.revision,
    entries,
  });
}
export function assignment(entries: Edition[], d: Fields, day: string) {
  const batch = approved(entries, "batch", d.batch, day);
  if (!batch) return;
  const scheme = entries.find(
    (e) =>
      e.id === batch.data.scheme &&
      e.status === "approved" &&
      e.kind === "scheme",
  );
  if (
    !scheme ||
    scheme.code !== d.scheme.toUpperCase() ||
    batch.data.year !== d.year ||
    !batch.data.sections.split(",").includes(d.section)
  )
    return {
      error: "Check the assigned batch, scheme, admission year and section.",
    };
  return { scheme, batch };
}
function issue(entries: Edition[], d: Fields, day: string, previous?: Fields) {
  if (+d.semester < 3)
    return "Semesters 1 and 2 are managed separately by the first-year department.";
  const match = assignment(entries, d, day);
  if (match?.error) return match.error;
  if (previous && !match && approved(entries, "batch", previous.batch, day))
    return "Select an assigned batch before moving this student.";
  if (
    match &&
    ["active", "detained"].includes(d.status) &&
    entries.some(
      (e) =>
        e.status === "approved" &&
        e.kind === "batch" &&
        e.code === d.batch.toUpperCase() &&
        e.data.effective > day &&
        !e.data.sections.split(",").includes(d.section),
    )
  )
    return "Section conflicts with a scheduled batch assignment.";
  if (!match && approved(entries, "batch", d.batch))
    return "The batch assignment is not effective yet.";
  if (
    previous &&
    +d.semester > +previous.semester &&
    match?.scheme &&
    !match.scheme.data.targets.split(",").includes(d.semester)
  )
    return "Semester is outside the assigned scheme’s progression targets.";
}
export function annotate(view: View, state: State, now: number) {
  for (const p of view.people) {
    if (p.kind !== "student") continue;
    const match = assignment(
      state.academics?.entries ?? [],
      p.data,
      localDay(now),
    );
    p.assignment = match?.scheme
      ? match.scheme.code +
        " v" +
        match.scheme.version +
        " · " +
        match.batch.code +
        " v" +
        match.batch.version
      : "No matching active assignment";
  }
  return view;
}
export function checkPreview(report: Report, state: State, now: number) {
  if (!report.errors.length)
    report.rows.forEach((d, i) => {
      const message = issue(state.academics?.entries ?? [], d, localDay(now));
      if (message) report.errors.push({ row: i + 2, message });
    });
}
export function checkRecordWrites(before: State, after: State, now: number) {
  const old = new Map(before.register?.people.map((p) => [p.id, p]));
  for (const p of after.register?.people ?? []) {
    const prior = old.get(p.id);
    if (p.kind !== "student" || p.archived || prior?.revision === p.revision)
      continue;
    const d =
      p.pending?.id !== prior?.pending?.id && p.pending
        ? p.pending.data
        : p.data;
    if (prior && JSON.stringify(prior.data) === JSON.stringify(d)) continue;
    const message = issue(
      after.academics?.entries ?? [],
      d,
      localDay(now),
      prior?.data,
    );
    check(!message, message);
  }
}
function checkEdition(c: Catalogue, d: Fields, kind: Kind) {
  const prev = approved(c.entries, kind, d.code);
  if (!prev) return;
  check(kind !== "handover", "This handover has already been accepted.");
  check(JSON.stringify(prev.data) !== JSON.stringify(d), "No changes found.");
  if (d.effective)
    check(
      d.effective > prev.data.effective,
      "A new version must take effect after the last approved version.",
    );
  if (kind === "batch")
    check(
      prev.data.year === d.year,
      "Admission year cannot change for an existing batch.",
    );
}
export function changeCatalogue(
  next: State,
  actor: Actor,
  body: Record<string, unknown>,
  now: number,
) {
  const mode = academicAccess(actor.active);
  check(mode && mode !== "read");
  const c: Catalogue = (next.academics ??= { entries: [], revision: 0 });
  check(
    c.revision === body.revision,
    "The catalogue changed. Refresh and review the latest version.",
  );
  const by = actor.account.identifier,
    day = localDay(now);
  let entry: Edition,
    reason = "Submitted for review";
  if (body.action === "submit") {
    check(typeof body.kind === "string" && Object.hasOwn(labels, body.kind));
    const kind = body.kind as Kind;
    check((mode === "send") === (kind === "handover"));
    const data = validate(kind, body.data, c.entries);
    const history = c.entries.filter(
      (e) => e.kind === kind && e.code === data.code,
    );
    check(
      !history.some((e) => e.status === "pending"),
      "A proposal for this code is already awaiting review.",
    );
    checkEdition(c, data, kind);
    entry = {
      kind,
      code: data.code,
      id: randomUUID(),
      version: history.length + 1,
      data,
      at: now,
      by,
      author: actor.account.id,
      status: "pending",
    };
    c.entries.push(entry);
  } else {
    check(
      mode === "review" &&
        (body.action === "approve" || body.action === "reject"),
    );
    const proposal = c.entries.find(
      (e) => e.id === body.id && e.status === "pending",
    );
    check(
      proposal && proposal.author && proposal.author !== actor.account.id,
      "A different HOD must decide a pending proposal.",
    );
    entry = proposal;
    reason = plain(body.reason, 240);
    check(reason.length >= 3, "Enter the reason for this decision.");
    if (body.action === "approve") {
      const d = validate(entry.kind, entry.data, c.entries);
      checkEdition(c, d, entry.kind);
      if (entry.kind === "batch") {
        const pinned = c.entries.find((e) => e.id === d.scheme)!;
        for (const p of next.register?.people ?? []) {
          if (
            p.kind !== "student" ||
            p.archived ||
            p.data.batch.toUpperCase() !== entry.code ||
            !["active", "detained"].includes(p.data.status)
          )
            continue;
          check(
            p.data.year === d.year &&
              p.data.scheme.toUpperCase() === pinned.code &&
              d.sections.split(",").includes(p.data.section),
            "Existing student records conflict with this assignment. Reconcile the batch before approval.",
          );
        }
      }
      if (entry.kind === "handover") {
        const student = {
          identifier: d.code,
          name: d.name,
          admission: d.admission,
          year: d.year,
          batch: d.batch,
          section: d.section,
          scheme: d.scheme,
          semester: "3",
          status: "active",
          entry: "transfer",
          mentor: "",
        };
        const assigned = assignment(c.entries, student, day);
        check(
          !issue(c.entries, student, day),
          "Check the batch and section against current and scheduled assignments.",
        );
        check(
          assigned?.scheme &&
            assigned.scheme.data.targets.split(",").includes("3"),
          "An active matching batch and semester 3 eligibility are required.",
        );
        next.register ??= empty();
        mutate(
          next.register,
          next.accounts,
          actor,
          { action: "create", kind: "student", data: student },
          now,
        );
        const person = next.register.people.at(-1)!;
        person.history[0].action = "First-year handover";
        person.history[0].reason = "Accepted proposal " + entry.id;
      }
    }
    entry.status = body.action === "approve" ? "approved" : "rejected";
    entry.decision = { by, reason, at: now };
  }
  c.revision++;
  next.audit.push({
    action: "academic." + entry.kind + "." + body.action,
    actor: by,
    role: actor.active.role,
    department: actor.active.department?.id,
    subject: entry.id,
    at: now,
    reason: entry.kind === "handover" ? "Restricted handover decision" : reason,
  });
}
