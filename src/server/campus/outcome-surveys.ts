import { type Context, type Event, field, files, hash, pick, reason } from "./core";
import { requireThat as check } from "../records/register";
import { pct } from "./attainment";
import { user } from "./operations";
export function surveyResults(x: Context, plan: Event, cos: string[], group: string, frozen: boolean) {
  const {
    form,
    row,
    all,
    last,
    add,
    today,
    student,
    manager,
    hod
  } = x;
  const questions = all("outcomeSurvey", plan.id);
  if (manager && !frozen) form("outcomeSurvey:" + plan.id, "Map survey question", [pick("kind", "Survey", ["Course end", "Program exit", "Alumni", "Employer"]), pick("co", "Course outcome", cos), field("question", "Question"), pick("scale", "Highest rating", ["3", "4", "5", "7", "10"]), pick("privacy", "Response privacy", ["Anonymous", "Identified"]), field("until", "Closing date IST", "date")], v => {
    check(v.until >= today, "Choose today or later.");
    check(!questions.some(q => q.v.question === v.question && q.v.kind === v.kind && q.v.co === v.co), "Question already mapped.");
    if (["Alumni", "Employer"].includes(v.kind)) check(v.privacy === "Anonymous", "External surveys accept anonymous aggregate totals only.");
    add("outcomeSurvey", plan.id, v);
  }, group);
  const results = new Map<string, number[]>();
  const awaiting = new Set<string>();
  for (const q of questions) {
    const excluded = last("excludeSurvey", q.id);
    if (excluded) {
      if (manager) row("Excluded questions", "Course|Question|Reason", [group, q.v.question, excluded.v.reason]);
      continue;
    }
    const v = q.v,
      external = ["Alumni", "Employer"].includes(v.kind),
      key = hash([q.id, x.uid]);
    const closed = today > v.until,
      aggregate = last("externalRatings", q.id);
    if (student && !external && !closed && !frozen && !x.state.campus?.participation?.[q.id]?.includes(key)) {
      const anon = v.privacy === "Anonymous";
      form((anon ? "privateRating:" : "namedRating:") + q.id, v.question, [pick("rating", "Rating · " + v.privacy, Array.from({
        length: +v.scale
      }, (_, i) => String(i + 1)))], d => {
        const store = x.state.campus!;
        const votes = (store.participation ??= {})[q.id] ??= [];
        votes.push(key);
        votes.sort();
        const summary = (store.ratings ??= {})[q.id] ??= {
          count: 0,
          sum: 0
        };
        summary.count++;
        summary.sum += +d.rating;
        const receipt = add("outcomeRating", q.id, anon ? {} : d);
        if (anon) {
          receipt.by = "";
          receipt.person = "";
        }
      }, group + " · " + v.kind + " · " + v.privacy);
    }
    if (!manager) continue;
    if (external && !aggregate && !frozen) form("externalRatings:" + q.id, "Record aggregate · " + v.question, [field("histogram", "Counts for ratings 1 through " + v.scale + " separated by commas"), reason, {
      ...files,
      optional: false,
      label: "De-identified survey summary"
    }], (d, u) => {
      const counts = d.histogram.split(",").map(t => t.trim());
      check(counts.length === +v.scale && counts.every(n => /^\d{1,5}$/.test(n)), "Check the number and order of rating counts.");
      const count = counts.reduce((n, t) => n + Number(t), 0);
      check(count >= 5, "At least five external responses are required.");
      add("externalRatings", q.id, {
        ...d,
        count: String(count),
        sum: String(counts.reduce((n, t, i) => n + Number(t) * (i + 1), 0))
      }, u);
    }, group);
    const data = external ? aggregate && {
      count: +aggregate.v.count,
      sum: +aggregate.v.sum
    } : x.state.campus?.ratings?.[q.id];
    const threshold = v.privacy === "Anonymous" ? 5 : 1;
    const value = closed && data && data.count >= threshold ? data.sum * 100 / (data.count * Number(v.scale)) : null;
    if (hod && value === null && closed && !frozen) form("excludeSurvey:" + q.id, "Exclude incomplete survey · " + v.question, [reason], v => add("excludeSurvey", q.id, v), group);
    if (value === null) awaiting.add(v.co);else results.set(v.co, [...(results.get(v.co) ?? []), value]);
    row("Mapped survey analysis", "Course|Type|CO|Question|Scale|Privacy|Closes|Responses|Normalized mean", [group, v.kind, v.co, v.question, "1–" + v.scale, v.privacy, v.until, value === null ? "—" : data!.count, closed ? value === null ? "Insufficient responses" : pct(value) : "Open"], hod && closed ? aggregate : undefined);
    if (hod && closed && v.privacy === "Identified") for (const r of all("outcomeRating", q.id)) row("Identified survey responses", "Course|Question|Respondent|Rating", [group, v.question, user(x, r.by), r.v.rating]);
  }
  return (co: string) => {
    const vals = results.get(co);
    return !vals?.length || awaiting.has(co) ? null : vals.reduce((n, t) => n + t, 0) / vals.length;
  };
}
