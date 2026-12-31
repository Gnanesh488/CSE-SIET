import { isScore, ticks } from "@/shared/assessments";
import { time, type Context, type Course, type Event } from "./core";

// Use the same team boundary for the register, reminders and calendar.
export function assignmentTeams(x: Context, k: Course, e: Event): string[][] {
  if (!k.c || !(x.faculty || x.hod || x.student)) return [];
  if (x.student && e.v.release && time(e.v.release) > x.now) return [];
  if (x.student && e.v.lab &&
      !k.o.seats.some((p) => p.student === x.self && p.lab === e.v.lab)) return [];
  if (x.faculty && !k.duties.some((d) => !d.lab || d.lab === e.v.lab)) return [];
  const teams: string[][] = JSON.parse(e.v.teams);
  return teams.filter((team) => x.student ? team.includes(x.self)
    : x.hod || team.every((id) => k.roster.some((p) => p.id === id)));
}

export function coursework(x: Context, k: Course, e: Event) {
  const teams = assignmentTeams(x, k, e);
  const subs = x.all("submission", e.id);
  const grades = x.all("evaluation", e.id);
  const linked = !!e.v.component;
  const component = linked ? k.c?.components.find((t) => String(t.index) === e.v.component) : undefined;
  const book = linked ? x.state.assessments?.[k.o.id]?.components.find(
    (t) => String(t.index) === e.v.component) : undefined;
  const open = !k.o.closed && x.now < time(e.v.due);
  const rows = teams.flatMap((team) => {
    const receipt = subs.findLast((s) => s.v.team === team[0]);
    return team.filter((id) => !x.student || id === x.self).map((id) => {
      const evaluation = grades.findLast((g) => g.v.student === id);
      const cell = component?.rows[id];
      const mark = cell?.history.at(-1);
      const revision = String(cell?.history.length ?? 0);
      const matches = !!evaluation && (!linked || (!!mark && isScore(mark.value) &&
        ticks(mark.value) === ticks(evaluation.v.score) &&
        (!evaluation.v.revision || evaluation.v.revision === revision)));
      // Never pass drafts or another person's correction request into the response.
      const blocked = linked && !x.student && (!cell || !!book?.rows[id]?.draft ||
        book?.requests.some((r) => r.student === id && r.status === "Pending"));
      const canGrade = !!receipt && (!linked || (!blocked && cell?.editable === true &&
        (!mark || (matches && mark.attempt === "Regular" && !evaluation?.v.feedbackOnly))));
      const canReview = !!receipt && linked && !blocked && !!mark && isScore(mark.value) && !matches;
      const current = receipt ? (linked ? mark?.value : evaluation?.v.score) : undefined;
      const score = current && isScore(current) ? current : undefined;
      const status = !receipt ? (open ? "Not submitted" : "Missing")
        : blocked ? "IA review needed"
        : matches ? "Evaluated"
        : score ? (evaluation ? "IA updated" : "Feedback due")
        : linked && (mark || (!x.student && !canGrade)) ? "IA review needed"
        : "Awaiting evaluation";
      return { id, receipt, revision, status, canGrade, canReview, current, score, evaluation };
    });
  });
  return { teams, subs, grades, rows, open, component };
}
