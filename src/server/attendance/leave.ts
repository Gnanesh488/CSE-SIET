import type { Change, Marks, Sheet } from "@/shared/attendance";
import { effective } from "@/shared/attendance";
import type { State } from "../auth/policy";
import { requireThat as check, type Actor } from "../records/register";

// A source belongs to one period of one student's credit, never the entire sheet.
export function validateLeave(
  state: State,
  sheet: Sheet,
  leaveId: string,
  changes: Marks,
) {
  const events = state.campus?.events ?? [];
  const application = events.find((e) => e.kind === "leave" && e.id === leaveId);
  const current = effective(sheet);
  check(
    application && application.v.staff === "no" &&
    application.v.start <= sheet.date && sheet.date <= application.v.end &&
    events.findLast((e) => e.kind === "leaveDecision" && e.ref === leaveId)?.v.decision === "Approve" &&
    !events.some((e) => e.kind === "cancelled" && e.ref === leaveId) &&
    sheet.adjustment === "Separately approved adjustment" &&
    Object.keys(changes).length === 1 &&
    Object.hasOwn(changes, application.ref) &&
    Array.from(changes[application.ref]).every((ch, i) =>
      ch === current[application.ref][i] || (ch === "P" && current[application.ref][i] === "A")),
    "The approved application must cover this student, class and absence.",
  );
}

export function creditSources(
  previous: Change | undefined,
  adjusted: Marks,
  leaveId?: string,
) {
  const sources: Record<string, string[]> = {};
  for (const [id, value] of Object.entries(adjusted)) {
    const periods = Array.from(value, (ch, i) => {
      if (ch !== "P") return "";
      if (previous?.adjusted?.[id]?.[i] === "P" && previous.marks[id][i] === "A")
        return previous.leaveCredits?.[id]?.[i] ?? "";
      return leaveId ?? "";
    });
    if (periods.some(Boolean)) sources[id] = periods;
  }
  return Object.keys(sources).length ? { leaveCredits: sources } : {};
}

export function cancellationImpact(state: State, leaveId: string) {
  const pending = (state.attendance?.tickets ?? []).filter(
    (t) => t.leaveId === leaveId && t.status === "Pending",
  );
  const affected = Object.values(state.attendance?.records ?? {}).flatMap((record) => {
    const last = record.history.at(-1);
    if (!last?.leaveCredits) return [];
    const periods = Object.values(last.leaveCredits).flat().filter((id) => id === leaveId).length;
    return periods ? [{ record, last, periods }] : [];
  });
  return { pending, affected, count: affected.reduce((n, item) => n + item.periods, 0) };
}

// Called inside the HOD cancellation transaction. Do not infer a link from prose or dates.
export function withdrawCredits(state: State, a: Actor, now: number, leaveId: string) {
  check(a.active.role === "hod" && a.active.department?.id === "synthetic-cse");
  const { pending, affected } = cancellationImpact(state, leaveId);
  const by = a.account.identifier;
  const reason = "Leave or OD cancellation approved";
  const sessions = new Set<string>();
  for (const t of pending) {
    Object.assign(t, { status: "Superseded", reviewer: by, decided: now, decision: reason });
    sessions.add(t.session);
  }
  for (const { record, last } of affected) {
    const adjusted: Marks = { ...last.adjusted };
    for (const [id, refs] of Object.entries(last.leaveCredits!)) {
      const value = Array.from(adjusted[id], (ch, i) =>
        refs[i] === leaveId ? last.marks[id][i] : ch,
      ).join("");
      if (value === last.marks[id]) delete adjusted[id];
      else adjusted[id] = value;
    }
    record.history.push({
      marks: last.marks, adjusted, at: now, by, reason,
      ...creditSources(last, adjusted),
    });
    sessions.add(record.meeting.id);
    for (const t of state.attendance!.tickets)
      if (t.session === record.meeting.id && t.status === "Pending")
        Object.assign(t, { status: "Superseded", reviewer: by, decided: now,
          decision: "Register changed. Review the latest revision and resubmit." });
  }
  for (const subject of sessions)
    state.audit.push({
      at: now, actor: by, role: "hod", department: a.active.department.id,
      action: "attendance-leave-cancellation", subject, reason,
    });
}
