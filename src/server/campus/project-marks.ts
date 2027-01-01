import { isScore, ticks } from "@/shared/assessments";
import { requireThat as check } from "../records/register";
import type { Context, Event } from "./core";

type Review = { score: string; max: string };
function gcd(a: bigint, b: bigint) {
  while (b) [a, b] = [b, a % b];
  return a;
}

// Average equally weighted review ratios. Round only the final scaled mark.
export function projectScore(reviews: Review[], maximum: string) {
  check(reviews.length && isScore(maximum) && ticks(maximum) > 0n);
  let sum = 0n, denominator = 1n;
  for (const { score, max } of reviews) {
    check(isScore(score) && isScore(max) && ticks(max) > 0n && ticks(score) <= ticks(max));
    sum = sum * ticks(max) + ticks(score) * denominator;
    denominator *= ticks(max);
    const factor = gcd(sum, denominator);
    sum /= factor;
    denominator /= factor;
  }
  const divisor = denominator * BigInt(reviews.length) * 100n;
  const cents = (2n * sum * ticks(maximum) + divisor) / (2n * divisor);
  if (cents * 100n > ticks(maximum)) return maximum;
  return String(cents / 100n) + "." + String(cents % 100n).padStart(2, "0");
}

export function reviewScores(x: Context, project: Event) {
  const reviews = x.all("review", project.id);
  if (!reviews.length || !x.all("progress", project.id).some(t => t.v.kind === "Report")) return;
  const scores: Review[] = [];
  for (const review of reviews) {
    const mark = x.last("reviewMark", review.id);
    if (!mark) return;
    scores.push({score: mark.v.score, max: review.v.max});
  }
  return scores;
}

// Only the HOD and a guide with the full teaching scope can inspect team IA
// details. Students see their own submitted value, never a teammate's status.
export function projectMarks(x: Context, project: Event, approval: Event) {
  const guide = x.faculty && x.last("guide", project.id)?.v.guide === x.self;
  const team = project.v.members.split(",");
  const student = x.student && team.includes(x.self);
  if (!approval.v.index || !(guide || x.hod || student)) return;
  const course = x.catalog.find(k => k.o.id === project.ref)?.c;
  const component = course?.components.find(t =>
    String(t.index) === approval.v.index && t.kind === "Project");
  const synced = !!x.last("projectSync", project.id);
  const ids = student ? [x.self] : team;
  if (!course || !component || !ids.every(id => Object.hasOwn(component.rows, id))) return;
  const book = x.state.assessments?.[course.id]?.components.find(t => t.index === component.index);
  const matches = component.max === approval.v.max && isScore(approval.v.score) &&
    ticks(approval.v.score) <= ticks(component.max);
  const rows = ids.map(id => {
    const cell = component.rows[id];
    const current = cell.history.at(-1)?.value;
    const pending = (student ? component : book)?.requests.some(t => t.student === id && t.status === "Pending");
    const status = pending ? "Correction pending"
      : !matches ? "Component changed"
      : !student && book?.rows[id]?.draft ? "Draft in IA"
      : current !== undefined ? !synced ? "Existing IA entry"
        : isScore(current) && ticks(current) === ticks(approval.v.score) ? "Matches approval" : "IA differs"
      : synced ? "Missing IA entry"
      : student ? "Awaiting faculty"
      : course.closed || !cell.editable ? "Entry closed" : "Ready to submit";
    return { id, current: current ?? "—", status };
  });
  const ready = !synced && rows.every(r => r.status === "Ready to submit");
  const status = ready ? "Ready to submit" :
    rows.every(r => r.status === "Matches approval") ? "Matches approval" :
    student ? rows[0].status : "Check IA";
  return {course, component, rows, ready, status};
}
