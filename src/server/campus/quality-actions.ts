import { type Context, type Event, field, pick, choice, reason, files } from "./core";
import { requireThat as check } from "../records/register";
import { staffList, user } from "./operations";
import { stamp } from "@/shared/campus";
import { locked } from "./attainment";
export function years(x: Context) {
  return (x.state.academics?.entries ?? []).filter(y => y.kind === "year" && y.status === "approved").sort((a, b) => b.data.start.localeCompare(a.data.start) || b.version - a.version);
}
export function yearField(x: Context) {
  return pick("year", "Approved academic year", years(x).map(y => [y.id, y.code + " v" + y.version]));
}
export const yearName = (x: Context, id: string) => {
  const year = years(x).find(y => y.id === id);
  return year ? year.code + " v" + year.version : "—";
};
export const resolveAction = (x: Context, e: Event) => {
  const progress = x.last("qualityUpdate", e.id),
    review = progress && x.last("qualityReview", progress.id);
  return review?.v.decision === "Approve" ? "Closed" : progress && progress.v.status === "Submitted" && !review ? "Awaiting review" : e.v.due < x.today ? "Overdue" : review ? "Returned" : progress?.v.status ?? "Assigned";
};
export function assignAction(x: Context, category: string, anchor: string, group: string, label: string, year: string) {
  const people = staffList(x, ["faculty"]);
  if (!people.length || !x.manager) return;
  x.form("qualityAction:" + anchor, "Assign corrective action · " + label, [pick("owner", "Responsible faculty", people), field("plan", "Improvement plan", "textarea"), field("due", "Due date", "date")], d => {
    check(d.due >= x.today, "Select a current or future deadline.");
    x.add("qualityAction", anchor, {
      ...d,
      category,
      label,
      year,
      group
    });
  }, group);
}
export function improvements(x: Context, category: string) {
  const {
    faculty,
    manager,
    uid,
    row,
    form,
    last,
    all,
    add
  } = x;
  if (manager && category === "outcomes") for (const k of x.catalog) {
    const source = last("attainmentLock", k.o.id);
    if (!source) continue;
    for (const r of locked(x, k.o.id)!.rows) if (r.status === "Action required") assignAction(x, category, source.id + "/" + r.co, k.label, r.co + " · " + r.gap + " pp gap", k.o.year);
  }
  for (const a of all("qualityAction").filter(e => e.v.category === category)) {
    const v = a.v,
      mine = faculty && uid === v.owner;
    if (!mine && !manager) continue;
    const group = v.group + " · " + a.id.slice(0, 8),
      status = resolveAction(x, a);
    row("Improvement register", "Year|Source|Finding|Plan|Owner|Due|Status", [yearName(x, v.year), group, v.label, v.plan, user(x, v.owner), v.due, status]);
    for (const r of all("qualityUpdate", a.id)) {
      const d = last("qualityReview", r.id);
      row("Action taken report", "Source|Time IST|Action taken|Result|Decision|Review comments", [group, stamp(r.at), r.v.body, r.v.status, d?.v.decision ?? "—", d?.v.reason ?? "—"], r);
      if (!d && r.v.status === "Submitted" && x.hod && uid !== r.by) form("qualityReview:" + r.id, "Confirm effectiveness", [choice, reason], v => add("qualityReview", r.id, v), group);
    }
    if (mine && !["Closed", "Awaiting review"].includes(status)) form("qualityUpdate:" + a.id, "Record action taken", [field("body", "Action taken and measured result", "textarea"), pick("status", "Status", ["In progress", "Submitted"]), files], (d, u) => {
      check(d.status !== "Submitted" || u.length, "Attach evidence to request closure.");
      add("qualityUpdate", a.id, d, u);
    }, group);
  }
}
