import { type Context, field, files, pick, choice, reason, lines } from "./core";
import { stamp } from "@/shared/campus";
import { requireThat as check } from "../records/register";
import { user } from "./operations";
import { assignAction, improvements, resolveAction, yearField, years, yearName } from "./quality-actions";
import { lessonPlan } from "./learning";
import { yearly } from "./evidence";
import { locked, pct } from "./attainment";
import { evidenceStatus } from "./accreditation";
const proof = {
  ...files,
  optional: false
};
const workTypes = ["Publication", "Journal", "Conference", "Patent", "Research project", "Research grant", "FDP", "Workshop", "Training", "Certification", "Professional membership", "Award", "Consultancy", "Industry interaction", "Guest lecture"];
export function development(x: Context) {
  const {
    hod,
    faculty,
    form,
    row,
    add,
    uid,
    all,
    last,
    today
  } = x;
  if (faculty && years(x).length) form("facultyWork", "Submit professional contribution", [yearField(x), pick("type", "Contribution", workTypes), field("title", "Title"), field("organization", "Journal, institution or organization"), field("date", "Date", "date"), field("doi", "DOI", "text", "", true), field("url", "Publication or verification link", "url", "", true), field("amount", "Funding in INR for research grants", "text", "", true), field("details", "Role, reference and details", "textarea"), proof], (v, u) => {
    const y = years(x).find(t => t.id === v.year)!;
    check(y.data.start <= v.date && v.date <= y.data.end && v.date <= today, "Use a date within the approved year and no later than today.");
    check(!v.doi || /^10\.\d{4,9}\/\S+$/i.test(v.doi), "Enter the DOI without a URL prefix.");
    check(v.type === "Research grant" ? /^[1-9]\d{0,10}(\.\d{1,2})?$/.test(v.amount) : !v.amount, "Only research grants require a positive amount in INR.");
    check(!all("facultyWork").some(t => t.by === uid && last("facultyDecision", t.id)?.v.decision !== "Reject" && (v.doi && v.doi.toLowerCase() === t.v.doi.toLowerCase() || t.v.type === v.type && t.v.title.toLowerCase() === v.title.toLowerCase() && t.v.date === v.date)), "This contribution is already recorded.");
    add("facultyWork", v.year, v, u);
  });
  if (!years(x).length) x.screen.tips.push("Approve an academic year before recording a contribution.");
  let verified = 0,
    pending = 0;
  for (const y of years(x)) {
    const work = all("facultyWork", y.id).filter(t => hod || t.by === uid);
    for (const t of work) {
      const v = t.v,
        d = last("facultyDecision", t.id);
      if (d?.v.decision === "Approve") verified++;
      if (!d) pending++;
      row("Professional development", "Year|Faculty|Category|Title|Organization|Date|DOI|Link|Grant INR|Details|Status|Reason", [yearName(x, y.id), user(x, t.by), v.type, v.title, v.organization, v.date, v.doi, v.url, v.amount, v.details, d?.v.decision ?? "Pending", d?.v.reason ?? "—"], t);
      if (hod && !d && uid !== t.by) form("facultyDecision:" + t.id, "Verify " + v.title, [choice, reason], d => add("facultyDecision", t.id, d), user(x, t.by) + " · " + yearName(x, y.id));
    }
    for (const [id, records] of Map.groupBy(work, t => t.by)) {
      const valid = records.filter(t => last("facultyDecision", t.id)?.v.decision === "Approve");
      const groups = Array.from(Map.groupBy(valid, t => t.v.type), ([key, items]) => key + " × " + items.length);
      const grant = valid.reduce((sum, t) => sum + Math.round(Number(t.v.amount || 0) * 100), 0);
      row("Annual faculty performance", "Academic year|Faculty|Submitted|Verified|Breakdown|Grant INR", [yearName(x, y.id), user(x, id), records.length, valid.length, groups.join(", ") || "—", (grant / 100).toFixed(2)]);
    }
  }
  x.screen.metrics = [{
    label: "Verified contributions",
    value: verified
  }, {
    label: "Awaiting review",
    value: pending
  }];
  x.screen.tips.push("Only approved contributions count in annual summaries. Use dummy evidence. A rejected record remains visible for reference.");
}
export function audits(x: Context) {
  const {
    manager,
    faculty,
    all,
    last,
    add,
    form,
    row,
    hod,
    uid
  } = x;
  const sections = ["Syllabus", "Approved lesson plan", "Teaching diary", "Attendance register", "Published internal assessment", "Assignments", "Materials", "Attainment"];
  let incomplete = 0,
    findings = 0;
  for (const {
    o,
    s,
    label,
    c
  } of x.catalog) {
    const topics = all("topic", o.id).filter(e => last("planReview", e.id)?.v.decision === "Approve");
    const diary = topics.flatMap(t => all("diary", t.id));
    const attended = Object.values(x.state.attendance?.records ?? {}).filter(r => r.meeting.offer === o.id && r.history.length);
    const components = x.state.assessments?.[o.id]?.components ?? [];
    const published = components.filter(t => t.stage === "Published");
    const snapshot = locked(x, o.id);
    const counts = [Number(!!s.data.syllabus), topics.length, diary.length, attended.length, published.length, all("assignment", o.id).length, all("material", o.id).length, Number(!!snapshot)];
    const requirements = last("courseChecklist", o.id)?.v;
    const mandatory = requirements ? lines(requirements.required) : sections;
    const custom = mandatory.filter(t => !sections.includes(t));
    if (manager) form("courseChecklist:" + o.id, "Customize course checklist", [field("required", "One required section or additional item per line", "textarea", mandatory.join("\n")), reason], v => {
      const required = lines(v.required);
      check(required.length > 0 && required.length <= 40 && new Set(required).size === required.length, "Use up to 40 distinct sections.");
      add("courseChecklist", o.id, v);
    }, label);
    const entries = all("courseAttachment", o.id);
    if (faculty && custom.length) form("courseAttachment:" + o.id, "Supply additional course evidence", [pick("item", "Checklist item", custom), reason, proof], (d, u) => add("courseAttachment", o.id, d, u), label);
    for (const t of entries) {
      const review = last("courseEvidenceReview", t.id);
      if (manager || t.by === uid) row("Course attachments", "Course|Item|Faculty|Evidence reference|Decision|Reason", [label, t.v.item, user(x, t.by), t.v.reason, review?.v.decision ?? "Pending", review?.v.reason ?? "—"], t);
      if (hod && !review && t.by !== uid) form("courseEvidenceReview:" + t.id, "Review " + t.v.item, [choice, reason], d => add("courseEvidenceReview", t.id, d), label);
    }
    const missing = mandatory.filter(t => sections.includes(t) ? !counts[sections.indexOf(t)] : !entries.some(e => e.v.item === t && last("courseEvidenceReview", e.id)?.v.decision === "Approve"));
    if (missing.length) incomplete++;
    row("Course file checklist", "Course|Batch|Required sections|Present|Missing", [label, o.batchLabel, mandatory.length, mandatory.length - missing.length, missing.join(" · ") || "None"]);
    row("Compiled course files", "Course|Syllabus|Outcomes|Topics|Diary entries|Attendance registers|Published IA|Assignments|Resources|Attainment", [label, s.data.syllabus, s.data.outcomes, topics.length, diary.length, attended.length, published.length + "/" + components.length, counts[5], counts[6], snapshot ? "Published" : "Pending"]);
    for (const t of topics) {
      const { plan } = lessonPlan(x, t);
      const logged = all("diary", t.id).reduce((sum, entry) => sum + Number(entry.v.hours), 0);
      row("Lesson coverage", "Course|Module|Topic|CO|Planned hours|Logged hours", [
        label, plan.module, plan.title, plan.co, plan.hours, logged.toFixed(2)
      ]);
    }
    if (snapshot) {
      for (const item of snapshot.items) row("Question to CO report", "Course|Assessment|Item|CO|Max", [label, item.kind, item.label, item.co, item.max]);
      for (const m of snapshot.matrix) row("Outcome mapping report", "Course|CO|Destination|Strength", [label, m.from, m.to, m.strength]);
      for (const r of snapshot.rows) {
        row("Course attainment report", "Course|CO|Direct|Indirect|Combined|Gap pp|Status", [label, r.co, pct(r.direct), pct(r.indirect), pct(r.actual), r.gap, r.status]);
        if (c) for (const s of r.students.filter(s => c.students.some(t => t.id === s.id))) row("Individual performance", "Course|Student|CO|Score", [label, x.name(s.id), r.co, pct(s.value)]);
      }
    }
  }
  if (manager) {
    for (const y of years(x)) {
      const stats = yearly(x, y.id);
      for (const [key, value] of Object.entries(stats)) row("Annual department comparison", "Year|Measure|Value", [yearName(x, y.id), key, value]);
      const contributions = all("facultyWork", y.id).filter(t => last("facultyDecision", t.id)?.v.decision === "Approve");
      for (const [id, list] of Map.groupBy(contributions, t => t.by)) row("Faculty contributions", "Year|Faculty|Verified records|Categories", [yearName(x, y.id), user(x, id), list.length, [...new Set(list.map(t => t.v.type))].join(", ")]);
      for (const t of all("criterion").filter(e => e.v.year === y.id)) {
        const {
          reports,
          publication
        } = evidenceStatus(x, t);
        row("Accreditation completeness", "Year|Framework|Criterion|Metric|Verified|Total|Report", [yearName(x, y.id), t.ref.toUpperCase(), t.v.criterion, t.v.metric, reports.filter(r => r.status === "Verified").length, reports.length, publication ? "Approved" : "Pending"]);
      }
    }
    if (years(x).length) form("qualityAudit", "Open academic audit", [yearField(x), pick("type", "Audit", ["Internal", "External"]), field("date", "Review date", "date"), field("reviewer", "Reviewer or panel"), field("checklist", "Checklist · one line per item", "textarea", "Course file coverage\nAssessment verification\nAttainment and action taken")], v => {
      const items = lines(v.checklist);
      check(items.length > 0 && items.length <= 60 && new Set(items).size === items.length, "Enter distinct checklist items.");
      add("qualityAudit", v.year, v);
    });
    for (const t of all("qualityAudit")) {
      const group = yearName(x, t.ref) + " · " + t.v.type + " · " + t.v.date + " · " + t.id.slice(0, 6);
      const closed = last("closeAudit", t.id);
      let outstanding = 0;
      for (const [i, label] of lines(t.v.checklist).entries()) {
        const ref = t.id + "/" + i,
          entry = last("finding", ref);
        const action = entry && last("qualityAction", entry.id);
        const issue = entry?.v.result === "Finding";
        if (issue) findings++;
        if (!entry || issue && (!action || resolveAction(x, action) !== "Closed")) outstanding++;
        row("Audit observations", "Audit|Reviewer|Item|Result|Observation|Corrective action", [group, t.v.reviewer, label, entry?.v.result ?? "Pending", entry?.v.notes ?? "—", action ? resolveAction(x, action) : issue ? "Assign" : "—"], entry);
        if (!entry && t.v.date <= x.today) form("finding:" + ref, "Record review · " + label, [pick("result", "Result", ["Conforms", "Finding", "Not applicable"]), field("notes", "Observation", "textarea"), files], (d, u) => add("finding", ref, d, u), group);
        if (issue && !action) assignAction(x, "audits", entry.id, group, label, t.ref);
      }
      row("Audit register", "Audit|Unresolved items|Status|Sign-off", [group, outstanding, closed ? "Closed" : "Open", closed ? user(x, closed.by) + " · " + stamp(closed.at) + " · " + closed.v.reason : "—"]);
      if (!closed && !outstanding && hod) form("closeAudit:" + t.id, "Sign off audit", [reason], v => add("closeAudit", t.id, v), group);
    }
  }
  improvements(x, "audits");
  x.screen.metrics = [{
    label: "Course files",
    value: x.catalog.length
  }, {
    label: "With missing sections",
    value: incomplete
  }, {
    label: "Audit findings",
    value: findings
  }];
  x.screen.tips.push("Compiled files show counts and approved content. Check the original course registers for completeness. Extra checklist items require verified attachments.");
}
