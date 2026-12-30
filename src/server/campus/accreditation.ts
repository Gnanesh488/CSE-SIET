import { type Context, type Event, field, files, choice, pick, reason, lines } from "./core";
import { current, CSE } from "../auth/policy";
import { requireThat as check } from "../records/register";
import { user } from "./operations";
import { yearField, yearName, years } from "./quality-actions";
import { yearly } from "./evidence";
import { stamp } from "@/shared/campus";
export function isCoordinator(x: Context, e: Event) {
  const a = x.last("criterionOwner", e.id) ?? e;
  return x.role === "coordinator" && x.a.active.scope === e.v.framework + ":coordinate" && a.v.grant === x.a.active.id && a.v.owner === x.uid;
}
export function evidenceStatus(x: Context, e: Event) {
  const items = lines(e.v.required);
  const reports = items.map((item, i) => {
    const ref = e.id + "/" + i,
      submissions = x.all("criterionSubmission", ref);
    const last = submissions.at(-1);
    const review = last && x.last("evidenceDecision", last.id);
    return {
      item,
      ref,
      submissions,
      status: review?.v.decision === "Approve" ? "Verified" : review ? "Returned" : last ? "In review" : "Missing"
    };
  });
  const complete = reports.every(t => t.status === "Verified");
  const publication = x.last("criterionReport", e.id);
  return {
    reports,
    complete,
    publication
  };
}
export function accreditation(x: Context) {
  const {
      form,
      row,
      add,
      all,
      last,
      area,
      hod,
      uid
    } = x,
    framework = area.toUpperCase();
  const choices = x.state.accounts.flatMap(a => current(a, x.now).filter(g => g.role === "coordinator" && g.scope === area + ":coordinate" && g.department?.id === CSE.id).map(g => ({
    grant: g.id,
    owner: a.id,
    label: a.identifier + " · " + a.name
  })));
  const allocation = pick("grant", "Assigned coordinator", choices.map(t => [t.grant, t.label]));
  const source = (year: string) => yearly(x, year);
  const list = all("criterion", area);
  x.screen.tips.push("Use SIET's approved criteria and edition. Each required item needs separate evidence and HOD verification. Readiness measures the configured checklist only.");
  if (hod && choices.length && years(x).length) form("criterion", "Set up " + framework + " checklist", [yearField(x), field("edition", "Framework edition"), field("criterion", "Criterion"), field("metric", area === "nba" ? "Subcriterion code" : "Metric code"), field("title", "Title"), pick("report", "Report", area === "nba" ? ["SAR"] : ["AQAR", "SSR", "AQAR and SSR"]), field("required", "Required evidence · one item per line", "textarea"), field("due", "Deadline", "date"), allocation], v => {
    const items = lines(v.required);
    check(items.length > 0 && items.length <= 60 && new Set(items.map(i => i.toLowerCase())).size === items.length, "Use 1 to 60 distinct evidence items.");
    check(!list.some(t => t.v.year === v.year && t.v.edition === v.edition && t.v.criterion === v.criterion && t.v.metric.toLowerCase() === v.metric.toLowerCase() && t.v.report === v.report), "This metric is already configured.");
    add("criterion", area, {
      ...v,
      owner: choices.find(t => t.grant === v.grant)!.owner,
      framework: area
    });
  });
  if (hod && !choices.length) x.screen.tips.push("Grant a CSE coordinator the responsibility " + area + ":coordinate before setting up a checklist.");
  if (hod && !years(x).length) x.screen.tips.push("Approve an academic year first.");
  let total = 0,
    verified = 0,
    published = 0,
    active = 0;
  const yearStats = new Map<string, {
    items: number;
    verified: number;
    published: number;
    metrics: number;
  }>();
  const cache = new Map<string, Record<string, string>>();
  for (const e of list) {
    const mine = isCoordinator(x, e);
    if (!hod && !mine) continue;
    const {
      reports,
      publication,
      complete
    } = evidenceStatus(x, e);
    const v = e.v,
      owner = (last("criterionOwner", e.id) ?? e).v,
      year = yearName(x, v.year);
    const group = year + " · " + v.criterion + " / " + v.metric + " · " + v.title;
    const valid = choices.some(c => c.grant === owner.grant && c.owner === owner.owner);
    const count = reports.filter(r => r.status === "Verified").length;
    const yearlyStats = yearStats.get(v.year) ?? {
      items: 0,
      verified: 0,
      published: 0,
      metrics: 0
    };
    active++;
    yearlyStats.metrics++;
    total += reports.length;
    yearlyStats.items += reports.length;
    verified += count;
    yearlyStats.verified += count;
    if (publication) {
      published++;
      yearlyStats.published++;
    }
    yearStats.set(v.year, yearlyStats);
    row("Readiness by criterion", "Criterion|Edition|Report|Coordinator|Due|Verified|Status", [group, v.edition, v.report, valid ? user(x, owner.owner) : "Reassign", v.due, count + "/" + reports.length, publication ? "Published" : complete ? "Ready for review" : v.due < x.today ? "Overdue" : "Collecting"]);
    if (hod && choices.length && !publication) form("criterionOwner:" + e.id, "Reassign coordinator", [allocation, reason], d => {
      check(d.grant !== owner.grant, "Choose a different coordinator.");
      add("criterionOwner", e.id, {
        ...d,
        owner: choices.find(t => t.grant === d.grant)!.owner
      });
    }, group);
    if (!cache.has(v.year)) cache.set(v.year, source(v.year));
    const stats = cache.get(v.year)!;
    for (const r of reports) {
      const label = group + " · " + r.item;
      row("Evidence completeness", "Criterion|Item|Status|Due", [group, r.item, r.status, v.due]);
      if (!complete && ["Missing", "Returned"].includes(r.status) && (mine || hod)) {
        if (mine) form("submitEvidence:" + r.ref, "Upload · " + r.item, [field("summary", "Evidence summary", "textarea"), {
          ...files,
          optional: false
        }], (d, u) => add("criterionSubmission", r.ref, {
          ...d,
          source: "Manual"
        }, u), group);
        const keys = Object.keys(stats).filter(k => !/^Unavailable|^Incomplete/.test(stats[k]));
        if (keys.length) form("captureEvidence:" + r.ref, "Capture data · " + r.item, [pick("source", "Approved data category", keys), field("summary", "Interpretation and scope", "textarea")], d => {
          const value = source(v.year)[d.source];
          check(value === stats[d.source], "Data changed. Refresh before capture.");
          add("criterionSubmission", r.ref, {
            ...d,
            value
          });
        }, group);
      }
      for (const t of r.submissions) {
        const review = last("evidenceDecision", t.id);
        const confidential = t.v.source === "Budget utilization" && !hod;
        row("Evidence history", "Requirement|Submitted IST|By|Source|Captured value|Notes|Decision|Review reason", [label, stamp(t.at), user(x, t.by), t.v.source, confidential ? "Restricted" : t.v.value || "Attachment", confidential ? "Restricted" : t.v.summary, review?.v.decision ?? "Pending", confidential ? "Restricted" : review?.v.reason ?? "—"], confidential ? undefined : t);
        if (hod && !review && !publication) form("evidenceDecision:" + t.id, "Validate · " + r.item, [choice, reason], d => add("evidenceDecision", t.id, d), group);
      }
    }
    const draft = last("criterionDraft", e.id),
      review = draft && last("reportReview", draft.id);
    if (mine && complete && !publication && (!draft || review?.v.decision === "Reject")) form("criterionDraft:" + e.id, "Prepare " + v.report + " contribution", [field("narrative", "Verified narrative", "textarea"), field("reference", "Supporting references")], d => add("criterionDraft", e.id, d), group);
    for (const d of all("criterionDraft", e.id)) {
      const decision = last("reportReview", d.id);
      row("Report review", "Criterion|Contribution|References|Decision|Remarks", [group, d.v.narrative, d.v.reference, decision?.v.decision ?? "Pending", decision?.v.reason ?? "—"]);
    }
    if (draft && complete && !review && hod && draft.by !== uid) form("reportReview:" + draft.id, "Review " + v.report + " contribution", [choice, reason], d => {
      add("reportReview", draft.id, d);
      if (d.decision === "Approve") add("criterionReport", e.id, {
        ...draft.v,
        draft: draft.id,
        refs: reports.map(r => r.submissions.at(-1)!.id).join(",")
      });
    }, group);
    if (publication) row(framework + " contributions", "Report|Year|Criterion|Metric|Subject|Narrative|References|Approved IST", [v.report, year, v.criterion, v.metric, v.title, publication.v.narrative, publication.v.reference, stamp(publication.at)]);
  }
  for (const [id, s] of yearStats) {
    row("Yearly readiness", "Year|Verified items|Required items|Readiness|Published metrics", [yearName(x, id), s.verified, s.items, (100 * s.verified / s.items).toFixed(2) + "%", s.published + "/" + s.metrics]);
    for (const [category, value] of Object.entries(cache.get(id)!)) row("Source summaries", "Year|Category|Current value", [yearName(x, id), category, value]);
  }
  x.screen.metrics = [{
    label: "Configured metrics",
    value: active
  }, {
    label: "Verified evidence",
    value: verified + " / " + total
  }, {
    label: "Remaining",
    value: total - verified
  }, {
    label: "Approved reports",
    value: published
  }];
}
