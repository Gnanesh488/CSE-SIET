import { type Context, type Event, type Course, field, pick, choice, lines, reason } from "./core";
import { type Fields } from "@/shared/records";
import { requireThat as check } from "../records/register";
import { stamp } from "@/shared/campus";
import { surveyResults } from "./outcome-surveys";
import { type Snapshot, type Item, codes, matrix, validateProgram, bloom, kinds, readItems, itemValue, pct, calculateCO, locked, programScores } from "./attainment";
import { user } from "./operations";
import { improvements } from "./quality-actions";
const levels = field("levels", "Level cutoffs in ascending order", "text", "40,60,80");
function programs(x: Context) {
  const {
    hod,
    manager,
    form,
    all,
    add,
    last,
    row
  } = x;
  const schemes = x.state.academics?.entries.filter(e => e.kind === "scheme" && e.status === "approved") ?? [];
  if (manager && schemes.length) form("defineProgram", "Define program and method", [pick("scheme", "Scheme", schemes.map(s => [s.id, s.code + " v" + s.version])), field("vision", "Department vision", "textarea"), field("mission", "Department mission", "textarea"), field("peo", "Educational objectives · PEO1: description", "textarea"), field("program", "Program outcomes · PO1: description or PSO1: description per line", "textarea"), field("peoMap", "PEO to PO links · PEO1,PO1,3", "textarea"), field("scale", "Maximum mapping strength", "number", "3"), pick("method", "Direct method", ["Threshold", "Class mean"]), field("pass", "Individual threshold %", "number", "50"), field("target", "Attainment target %", "number", "60"), levels, field("direct", "Direct weight % · balance from surveys", "number", "100")], v => {
    validateProgram(v);
    const s = schemes.find(t => t.id === v.scheme)!;
    check(!all("outcomeProgram", s.id).some(e => !last("programReview", e.id)), "Review the pending method first.");
    add("outcomeProgram", s.id, {
      ...v,
      label: s.code + " v" + s.version + " · method " + (all("outcomeProgram", s.id).length + 1)
    });
  });
  for (const p of all("outcomeProgram")) {
    const review = last("programReview", p.id),
      v = p.v;
    if (!manager && (review?.v.decision !== "Approve" || !x.catalog.some(k => k.s.scheme === p.ref))) continue;
    row("Program history", "Scheme|Vision|Mission|PEOs|POs and PSOs|PEO to PO|Strength ceiling|Method|Threshold|Target|Levels|Direct %|Indirect %|Decision|Reference", [v.label, v.vision, v.mission, v.peo, v.program, v.peoMap, v.scale, v.method, v.pass, v.target, v.levels, v.direct, 100 - Number(v.direct), review?.v.decision ?? "Pending", manager ? review?.v.reason ?? "—" : "—"]);
    if (hod && !review) form("programReview:" + p.id, "Approve program method", [choice, reason], d => add("programReview", p.id, d), v.label);
  }
}
function planSetup(x: Context, k: Course, p: Event, group: string) {
  const cos = codes(k.s.data.outcomes, "CO"),
    targets = codes(p.v.program, "PO|PSO");
  x.form("outcomePlan:" + k.o.id, "Propose assessment mapping", [field("outcomes", "Course outcomes · CO1: description per line", "textarea", k.s.data.outcomes), ...cos.map(co => pick(co, co + " · Bloom level", bloom)), field("mapping", "CO,PO or PSO,strength per line", "textarea", k.s.data.mapping), field("items", "CO,type,label,max or component number per line", "textarea", cos.map((c, i) => c + ",IA question,Q" + (i + 1) + ",10").join("\n")), reason], v => {
    check(codes(v.outcomes, "CO").join() === cos.join(), "Match the course outcome codes in subject allocation.");
    matrix(v.mapping, cos, targets, +p.v.scale);
    const items = readItems(v.items, cos, k);
    x.add("outcomePlan", k.o.id, {
      ...v,
      program: p.id,
      parsed: JSON.stringify(items)
    });
  }, group);
}
function markEntry(x: Context, plan: Event, item: Item, index: number, k: Course, group: string) {
  const prefix = plan.id + "/" + index + "/";
  const allowed = new Map(k.c!.students.map(p => [p.usn.toUpperCase(), p.id]));
  if (!allowed.size || item.source) return;
  const initial = Array.from(allowed, ([usn, id]) => usn + "," + (x.last("outcomeScore", prefix + id)?.v.score ?? "")).join("\n");
  x.form("outcomeScore:" + plan.id + ":" + index, "Enter marks · " + item.label + " / " + item.max, [field("scores", "USN,score · one per line, or use Absent or Exempted", "textarea", initial.length <= 16000 ? initial : ""), reason], v => {
    const seen = new Set<string>();
    let changed = 0;
    for (const line of lines(v.scores)) {
      const parts = line.split(",").map(t => t.trim()),
        id = allowed.get(parts[0].toUpperCase()),
        score = parts[1];
      check(parts.length === 2 && id && !seen.has(id), "Check duplicate or unauthorized USNs.");
      seen.add(id);
      if (!score) continue;
      check(["Absent", "Exempted"].includes(score) || /^\d{1,5}(\.\d{1,4})?$/.test(score) && +score <= item.max, "Check the maximum marks for " + parts[0] + ".");
      if (x.last("outcomeScore", prefix + id)?.v.score !== score) {
        x.add("outcomeScore", prefix + id, {
          score,
          reason: v.reason
        });
        changed++;
      }
    }
    check(changed, "Enter at least one changed mark.");
  }, group);
}
function summarize(x: Context, k: Course, plan: Event, p: Event, items: Item[], rating: (co: string) => number | null): Snapshot {
  const cos = codes(plan.v.outcomes, "CO");
  const cohort = k.o.seats.map(s => s.student);
  const values = cohort.map(id => items.map((item, i) => itemValue(x, k, plan, item, i, id)));
  const rows = cos.map(co => {
    const included = items.flatMap((t, i) => t.co === co ? [i] : []);
    const base = calculateCO(cohort.map((id, i) => ({
      id,
      marks: included.map(j => values[i][j])
    })), included.map(i => items[i]), p.v, rating(co));
    return {
      co,
      ...base
    };
  });
  return {
    rows,
    subject: k.s.data.code,
    scheme: k.s.scheme,
    year: k.o.year,
    section: k.o.section,
    program: p.id,
    items,
    inputs: values.map(row => row.map(t => t ?? "Pending")),
    matrix: matrix(plan.v.mapping, cos, codes(p.v.program, "PO|PSO"), +p.v.scale)
  };
}
function report(x: Context, k: Course, r: Snapshot, rule: Fields, group: string, stage: string) {
  const visible = new Set(k.c?.students.map(s => s.id));
  for (const result of r.rows) {
    if (!x.student) x.row("Course attainment", "Offering|CO|Counted|Missing marks|Direct|Indirect|Combined|Target %|Level|Gap pp|Status|Stage", [group, result.co, result.eligible, result.missing, pct(result.direct), pct(result.indirect), pct(result.actual), rule.target, result.level, result.gap, result.status, stage]);
    for (const s of result.students) if (x.hod || visible.has(s.id)) x.row("Student CO performance", "Offering|Student|CO|Score|Threshold %|Stage", [group, x.name(s.id), result.co, s.value === null ? "Incomplete or exempt" : pct(s.value), rule.pass, stage]);
  }
}
export function outcomes(x: Context) {
  const {
    form,
    add,
    row,
    last,
    all,
    manager,
    hod,
    faculty,
    student
  } = x;
  programs(x);
  if (student) x.screen.tips.push("Check survey privacy before responding. Anonymous questions require five responses. Identified ratings can be read by the HOD after closing.");else x.screen.tips.push("Use one assessment item per line. Types include " + kinds.join(", ") + ". Use Component with a 1-based published component number, or SEE with total. Count each mark once. Missing marks block approval. Anonymous ratings require five responses.");
  const annual = new Map<string, Snapshot[]>();
  let published = 0,
    gaps = 0;
  for (const k of x.catalog) {
    const {
        o,
        s,
        c
      } = k,
      group = k.label + " · " + o.batchLabel;
    const currentProgram = all("outcomeProgram", s.scheme).findLast(e => last("programReview", e.id)?.v.decision === "Approve");
    const plans = all("outcomePlan", o.id),
      latest = plans.at(-1);
    const ready = latest && last("mappingReview", latest.id)?.v.decision === "Approve";
    const plan = plans.findLast(e => last("mappingReview", e.id)?.v.decision === "Approve");
    const frozen = last("attainmentLock", o.id),
      revision = frozen && last("amendAttainment", frozen.id),
      editable = !frozen || !!revision;
    if (!student && currentProgram && !o.closed && (!latest || last("mappingReview", latest.id)?.v.decision === "Reject") && !plan && (faculty || hod)) planSetup(x, k, currentProgram, group);
    if (!student) {
      for (const proposal of plans) {
        const review = last("mappingReview", proposal.id);
        row("Mapping decisions", "Offering|Prepared by|Proposed links|Assessment sources|Status|Review reason", [group, user(x, proposal.by), proposal.v.mapping, proposal.v.items, review?.v.decision ?? "Pending", review?.v.reason ?? "—"]);
        if (hod && !review) form("mappingReview:" + proposal.id, "Review outcome mapping", [choice, reason], v => add("mappingReview", proposal.id, v), group);
      }
    }
    if (!ready || !plan) continue;
    const p = all("outcomeProgram", s.scheme).find(t => t.id === plan.v.program)!;
    const cos = codes(plan.v.outcomes, "CO"),
      items = JSON.parse(plan.v.parsed) as Item[];
    for (const line of lines(plan.v.outcomes)) {
      const co = line.split(":")[0];
      row("Course outcomes", "Course|Definition|Bloom level|Method", [group, line, plan.v[co], p.v.label]);
    }
    for (const t of matrix(plan.v.mapping, cos, codes(p.v.program, "PO|PSO"), +p.v.scale)) row(t.to.startsWith("PSO") ? "CO to PSO matrix" : "CO to PO matrix", "Course|CO|Outcome|Strength", [group, t.from, t.to, t.strength]);
    const rating = surveyResults(x, plan, cos, group, !editable);
    const previous = locked(x, o.id);
    if (previous) {
      published++;
      gaps += previous.rows.filter(r => r.status === "Action required").length;
      const key = o.year + "/" + p.id;
      annual.set(key, [...(annual.get(key) ?? []), previous]);
      report(x, k, previous, p.v, group, revision ? "Prior publication" : "Locked");
      if (hod && !revision) form("amendAttainment:" + frozen!.id, "Open a correction cycle", [reason], d => add("amendAttainment", frozen!.id, d), group);
    }
    if (student) continue;
    for (const [i, item] of items.entries()) {
      row("Question mapping", "Course|Type|Label|CO|Maximum|Source", [group, item.kind, item.label, item.co, item.max, item.source || "Marks register"]);
      if (!editable && previous && hod) for (const [j, r] of previous.rows[0].students.entries()) row("Locked source marks", "Course|Student|Assessment|Value", [group, x.name(r.id), item.label, previous.inputs[j][i]]);
      if (!editable) continue;
      if (c && (faculty && !o.closed || hod)) markEntry(x, plan, item, i, k, group);
      if (c) for (const t of c.students) {
        if (item.source && item.source !== "SEE" && !c.components.find(b => "IA" + b.index === item.source)?.rows[t.id]) continue;
        const value = itemValue(x, k, plan, item, i, t.id);
        row("Assessment evidence", "Course|Item|Student|Value|Source", [group, item.label, x.name(t.id), value ?? "Pending", item.source || "Entered"]);
        if (!item.source) for (const entry of all("outcomeScore", plan.id + "/" + i + "/" + t.id)) row("Score history", "Course|Student|Item|Time IST|By|Value|Reason", [group, x.name(t.id), item.label, stamp(entry.at), user(x, entry.by), entry.v.score, entry.v.reason]);
      }
    }
    if (!manager) continue;
    for (const t of all("attainmentLock", o.id)) {
      const saved = JSON.parse(t.v.snapshot) as Snapshot;
      for (const result of saved.rows) row("Attainment history", "Course|Time IST|CO|Combined|Decision|Reviewer|Reference", [group, stamp(t.at), result.co, pct(result.actual), result.status, user(x, t.by), t.v.reason]);
    }
    if (!editable || !hod) continue;
    const preview = summarize(x, k, plan, p, items, rating);
    report(x, k, preview, p.v, group, "Preview");
    if (preview.rows.every(r => r.direct !== null && r.actual !== null && r.eligible > 0) && !all("outcomeSurvey", plan.id).some(e => e.v.until >= x.today && !last("excludeSurvey", e.id))) form("lockOutcomes:" + plan.id, "Verify and lock attainment", [pick("verify", "I checked the roster, marks and mapping", ["Confirmed"]), reason], v => {
      // The screen version includes the current inputs and derived results.
      check(o.seats.length > 0 && preview.rows.every(r => r.missing === 0), "Check the cohort and missing marks.");
      add("attainmentLock", o.id, {
        snapshot: JSON.stringify(preview),
        reason: v.reason
      });
    }, group);else row("Review blockers", "Course|Next step", [group, "Check every mapped item and required closed survey. Each CO needs eligible students."]);
  }
  if (manager) {
    for (const snapshots of annual.values()) {
      const sample = snapshots[0],
        p = all("outcomeProgram").find(t => t.id === sample.program)!;
      const year = x.state.academics?.entries.find(y => y.id === sample.year);
      check(year, "Academic year missing from the attainment record.");
      const coverage = x.offers.filter(o => o.year === sample.year && x.state.courses?.subjects.find(s => s.id === o.subject)?.scheme === sample.scheme).length;
      const scores = programScores(snapshots, codes(p.v.program, "PO|PSO"), p.v);
      const prior = [...annual.values()].filter(g => g[0].program === sample.program && x.state.academics!.entries.find(y => y.id === g[0].year)!.data.start < year.data.start).sort((a, b) => x.state.academics!.entries.find(y => y.id === b[0].year)!.data.start.localeCompare(x.state.academics!.entries.find(y => y.id === a[0].year)!.data.start))[0];
      const earlier = prior ? programScores(prior, codes(p.v.program, "PO|PSO"), p.v) : [];
      for (const result of scores) {
        const baseline = earlier.find(r => r.code === result.code)?.value;
        row("Program attainment", "Year|Method|Published sections|PO or PSO|Links|Weighted attainment|Target %|Level|Gap pp|Status|Previous|Change pp", [year.code, p.v.label, snapshots.length + "/" + coverage, result.code, result.count, pct(result.value), p.v.target, result.level, result.gap, result.status, pct(baseline ?? null), baseline != null && result.value !== null ? (result.value - baseline).toFixed(2) : "—"]);
      }
    }
    x.screen.metrics = [{
      label: "Course offerings",
      value: x.catalog.length
    }, {
      label: "Published",
      value: published
    }, {
      label: "CO gaps",
      value: gaps
    }];
  }
  improvements(x, "outcomes");
}
