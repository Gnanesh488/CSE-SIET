import { randomUUID } from "node:crypto";
import { type Actor, requireThat as check } from "../records/register";
import { current, CSE, type State } from "../auth/policy";
import { localDay } from "../academics/catalogue";
import { overview } from "../integration/overview";
import { hash } from "../campus/core";
import { stamp } from "@/shared/campus";
import { blank, cadences, formats, validDay, type Format, type Home, type JobView, type Run, type Snapshot, type Version, type Spec } from "@/shared/reports";
import { authorize, dates, letterhead, preview, sources, summaryMetrics, workspacePreview } from "./sources";
type Plan = Version & {
  owner: string;
};
type Saved = Run & {
  owner: string;
  report: Snapshot;
  spec: Spec;
};
type Job = JobView & {
  owner: string;
  recipient: string;
  template: string;
  start: string;
  retries: number;
  after: number;
  author: string;
};
export type Archive = {
  plans: Plan[];
  jobs: Job[];
  runs: Saved[];
  prefs: Record<string, Home["preferences"]>;
  chain: boolean;
};
const empty = (): Archive => ({
  plans: [],
  jobs: [],
  runs: [],
  prefs: {},
  chain: false
});
const identity = (a: Actor) => hash([a.account.id, a.active.id, a.active.role, a.active.scope, a.active.department?.id]);
const hod = (a: Actor) => a.active.role === "hod" && a.active.department?.id === CSE.id;
const chair = (a: Actor) => a.active.role === "coordinator" && a.active.scope === "reports:review" && a.active.department?.id === CSE.id;
const canReview = (a: Actor, j: Job) => j.author !== a.account.id && (hod(a) && j.status === "HOD review" || chair(a) && j.status === "Coordinator review");
const actors = (s: State, n: number) => s.accounts.filter(account => !account.temporary).flatMap(account => current(account, n).map(active => ({
  active,
  account
})));
const label = (a: Actor) => a.account.identifier + " · " + a.active.role + (a.active.scope ? " · " + a.active.scope : "");
function audit(s: State, a: Actor, n: number, action: string, subject: string, reason = "Report centre") {
  s.audit.push({
    at: n,
    actor: a.account.identifier,
    role: a.active.role,
    department: a.active.department?.id,
    action: "reports." + action,
    subject,
    reason
  });
}
const parseFormat = (f: unknown): Format => {
  check(formats.some(t => t === f), "Select a supported format.");
  return f as Format;
};
const stampRun = (r: Saved): Run => ({
  id: r.id,
  title: r.title,
  at: r.at,
  source: r.source,
  format: r.format,
  count: r.count,
  reference: r.reference,
  origin: r.origin,
  version: r.version,
  warnings: r.warnings
});
function scheduleTasks(reviews: number, errors: number) {
  const tasks = [];
  if (reviews) tasks.push({ label: "Report approvals", path: "#schedules", count: reviews });
  if (errors) tasks.push({ label: "Scheduled reports need attention", path: "#schedules", count: errors });
  return tasks;
}

// Only counts leave the report service. Never open a snapshot, run a job
// or construct the recipient directory on a dashboard read.
export function reportTasks(s: State, a: Actor, n: number) {
  const db = s.reporting;
  if (!db || !db.jobs.length && !db.runs.length) return [];
  authorize(a, n);
  const key = identity(a), today = localDay(n);
  let reviews = 0, errors = 0, delivered = 0;
  for (const job of db.jobs) {
    if (canReview(a, job)) reviews++;
    if (job.owner === key && job.error) errors++;
  }
  for (const run of db.runs) {
    if (run.owner === key && run.at.slice(0, 10) === today && run.origin.startsWith("Schedule ")) delivered++;
  }
  const tasks = scheduleTasks(reviews, errors).map(t => ({ ...t, path: "/app/reports?tab=schedules" }));
  if (delivered) tasks.push({ label: "Scheduled reports received today", path: "/app/reports?tab=history", count: delivered });
  return tasks;
}

export function home(s: State, a: Actor, n: number): Home {
  authorize(a, n);
  return buildHome(s, a, n, overview(s, a, n));
}
function buildHome(s: State, a: Actor, n: number, v: ReturnType<typeof overview>): Home {
  authorize(a, n);
  const key = identity(a),
    db = s.reporting ?? empty(),
    list = sources(a);
  const eligible = hod(a) || chair(a);
  const jobs = db.jobs.filter(j => j.owner === key);
  const reviews = db.jobs.filter(j => canReview(a, j)).map(j => ({
    id: j.id,
    title: j.title,
    owner: j.author,
    audience: j.audience,
    stage: j.status,
    cadence: j.cadence,
    source: db.plans.find(t => t.id === j.template)!.spec.source
  }));
  const errors = jobs.filter(j => j.error);
  const tasks = [...scheduleTasks(reviews.length, errors.length), ...v.tasks];
  return {
    sources: list,
    today: v.today,
    identity: key,
    metrics: summaryMetrics(v),
    tasks,
    schedule: v.schedule,
    dates: dates(s, a, n).filter(d => d.when.slice(0, 10) >= v.today).slice(0, 20),
    preferences: db.prefs[key] ?? {
      quiet: false,
      alerts: false,
      pinned: [],
      dark: false
    },
    templates: db.plans.filter(p => p.owner === key).map(({
      id,
      version,
      spec,
      created
    }) => ({
      id,
      version,
      spec,
      created
    })).reverse(),
    runs: db.runs.filter(r => r.owner === key).map(stampRun).reverse(),
    reviews,
    canConfigure: hod(a),
    chain: db.chain,
    canSign: hod(a) && !!letterhead(s)?.signatory,
    recipients: eligible ? actors(s, n).filter(t => t.active.department?.id === CSE.id && t.active.role !== "admin" && t.account.id !== a.account.id).map(t => ({
      key: identity(t),
      name: label(t)
    })) : [],
    jobs: jobs.map(({
      id,
      title,
      next,
      status,
      cadence,
      version,
      audience,
      error,
      format
    }) => ({
      id,
      title,
      next,
      status,
      cadence,
      version,
      audience,
      error,
      format
    })).reverse()
  };
}
function record(s: State, a: Actor, n: number, { spec, report }: ReturnType<typeof preview>, format: Format, origin: string, version: string, expected?: unknown) {
  const db = s.reporting ??= empty();
  if (expected !== undefined) check(report.reference === expected, "Data changed. Preview the report again.");
  check(report.rows.length > 0, "No report rows are available.");
  check(report.rows.length <= 10000 && Buffer.byteLength(JSON.stringify(report)) <= 3000000, "Narrow the report to at most 10,000 rows and 3 MB.");
  const r: Saved = {
    id: randomUUID(),
    owner: identity(a),
    at: stamp(n),
    origin,
    format,
    report,
    spec,
    version,
    count: report.rows.length,
    title: report.title,
    source: report.source,
    reference: report.reference,
    warnings: report.warnings
  };
  check(Buffer.byteLength(JSON.stringify(db)) + Buffer.byteLength(JSON.stringify(r)) < 48000000, "Report storage limit reached.");
  db.runs.push(r);
  audit(s, a, n, "generated", r.id, origin + " · " + r.reference);
  return r;
}
function saved(s: State, a: Actor, n: number, id: unknown) {
  const r = s.reporting?.runs.find(t => t.id === id && t.owner === identity(a));
  check(r, "Report unavailable.");
  // Department heads retain historical department publications. Other roles
  // must still be able to see every saved row through the current data view.
  if (!hod(a)) {
    const now = preview(s, a, n, {
      ...r.spec,
      period: "Custom",
      from: "",
      to: "",
      filters: [],
      query: ""
    }).report;
    const visible = new Map<string, number>();
    for (const row of now.rows) {
      const k = hash(row);
      visible.set(k, (visible.get(k) ?? 0) + 1);
    }
    for (const row of r.report.rows) {
      const k = hash(row),
        left = visible.get(k) ?? 0;
      check(left > 0, "Source rows or permissions changed. Generate a current report.");
      visible.set(k, left - 1);
    }
  }
  return r;
}
export function change(s: State, a: Actor, n: number, b: Record<string, unknown>) {
  authorize(a, n);
  const db = s.reporting ??= empty(),
    key = identity(a),
    action = b.action,
    today = localDay(n);
  const owned = db.plans.filter(p => p.owner === key);
  if (action === "generate" || action === "regenerate") {
    const format = parseFormat(b.format);
    if (action === "generate") {
      const p = preview(s, a, n, b.spec);
      check(typeof b.reference === "string");
      const version = owned.findLast(t => hash(t.spec) === hash(p.spec));
      return record(s, a, n, p, format, "On demand", version ? "v" + version.version : "Custom", b.reference);
    }
    const r = saved(s, a, n, b.id);
    audit(s, a, n, "regenerated", r.id, format);
    return {
      ...r,
      format
    };
  }
  if (action === "save") {
    const {
      spec,
      report
    } = preview(s, a, n, b.spec);
    check(spec.title && spec.title.length >= 2, "Name the template first.");
    check(report.reference === b.reference, "Preview changes first.");
    const versions = owned.filter(t => t.spec.title.toLowerCase() === spec.title.toLowerCase());
    check(!versions.length || hash(versions.at(-1)!.spec) !== hash(spec), "Template is already current.");
    const t = {
      id: randomUUID(),
      owner: key,
      spec,
      version: versions.length + 1,
      created: stamp(n)
    };
    db.plans.push(t);
    audit(s, a, n, "template", t.id);
  } else if (action === "schedule") {
    const t = owned.find(p => p.id === b.template),
      start = b.start,
      cadence = cadences.find(c => c === b.cadence);
    check(t && cadence && typeof start === "string" && validDay(start) && start >= today, "Choose a template, date and frequency.");
    const dest = actors(s, n).find(u => identity(u) === b.recipient);
    check(dest, "Choose an active recipient.");
    const shared = identity(dest) !== key;
    if (shared) {
      check((chair(a) || hod(a)) && dest.account.id !== a.account.id && dest.active.department?.id === CSE.id && dest.active.role !== "admin", "Distribution requires department authorization.");
      check(!t.spec.signature && !t.spec.query && !t.spec.filters.length && !t.spec.header && !t.spec.footer, "Use an unsigned template without free-text filters or notes for distribution.");
      check(sources(dest).some(d => d.id === t.spec.source), "Recipient cannot use this report.");
    }
    const format = parseFormat(b.format);
    check(!db.jobs.some(j => j.template === t.id && j.recipient === b.recipient && j.cadence === cadence && j.start === start && j.format === format && !["Stopped", "Returned"].includes(j.status)), "Schedule already exists.");
    const status = shared ? hod(a) ? db.chain ? "Coordinator review" : "Active" : "HOD review" : "Active";
    if (status === "Coordinator review") check(actors(s, n).some(u => chair(u) && u.account.id !== a.account.id), "Assign an independent reports:review coordinator first.");
    const job: Job = {
      owner: key,
      author: a.account.id,
      recipient: identity(dest),
      template: t.id,
      id: randomUUID(),
      cadence,
      audience: shared ? label(dest) : "My inbox",
      title: t.spec.title,
      version: t.version,
      format,
      start,
      next: start,
      status,
      error: "",
      retries: 0,
      after: 0
    };
    db.jobs.push(job);
    audit(s, a, n, "schedule", job.id, status);
  } else if (action === "policy") {
    check(hod(a) && typeof b.chain === "boolean");
    db.chain = b.chain;
    audit(s, a, n, "policy", "distribution", db.chain ? "Require coordinator review" : "HOD authorization");
  } else if (action === "preferences") {
    const pins = b.pinned;
    check(typeof b.quiet === "boolean" && typeof b.alerts === "boolean" && typeof b.dark === "boolean" && Array.isArray(pins) && pins.length <= 8 && pins.every(p => sources(a).some(t => t.id === p)));
    db.prefs[key] = {
      quiet: b.quiet,
      alerts: b.alerts,
      dark: b.dark,
      pinned: [...new Set<string>(pins)]
    };
    audit(s, a, n, "preferences", key);
  } else {
    const j = db.jobs.find(t => t.id === b.id);
    check(j);
    if (action === "review") {
      check(canReview(a, j) && typeof b.approve === "boolean" && typeof b.reason === "string" && b.reason.trim().length >= 3 && b.reason.length <= 200, "Give an independent review reason.");
      j.status = b.approve ? "Active" : "Returned";
      audit(s, a, n, j.status, j.id, b.reason);
    } else {
      check(j.owner === key);
      if (action === "stop") {
        check(!["Completed", "Stopped", "Returned"].includes(j.status));
        j.status = "Stopped";
        j.error = "";
      } else if (action === "retry") {
        check(j.status === "Failed" || j.status === "Retrying");
        j.status = "Active";
        j.after = 0;
        j.retries = 0;
      } else check(false);
      audit(s, a, n, action, j.id);
    }
  }
  tick(s, n);
  check(Buffer.byteLength(JSON.stringify(s)) < 200 * 1024 * 1024, "Storage limit reached.");
  return null;
}
export function nextDay(j: Pick<Job, "cadence" | "start">, day: string) {
  const start = Date.parse(j.start),
    today = Date.parse(day);
  const every = j.cadence === "Daily" ? 1 : j.cadence === "Weekly" ? 7 : 0;
  if (every) return new Date(start + (Math.floor((today - start) / 86400000 / every) + 1) * every * 86400000).toISOString().slice(0, 10);
  const months = j.cadence === "Annual" ? 12 : j.cadence === "Semester" ? 6 : 1;
  const d = new Date(start);
  for (let m = months; m <= 1200; m += months) {
    const first = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + m, 1);
    const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + m + 1, 0)).getUTCDate();
    const target = first + 86400000 * (Math.min(end, d.getUTCDate()) - 1);
    if (target > today) return new Date(target).toISOString().slice(0, 10);
  }
  throw Error("Schedule exceeds supported dates.");
}
export function due(s: State, n: number) {
  return s.reporting?.jobs.filter(j => ["Active", "Retrying"].includes(j.status) && j.next <= localDay(n) && j.after <= n) ?? [];
}
export function tick(s: State, n: number) {
  const jobs = due(s, n);
  if (!jobs.length) return;
  const index = new Map(actors(s, n).map(t => [identity(t), t]));
  for (const j of jobs) {
    const owner = index.get(j.owner),
      recipient = index.get(j.recipient),
      t = s.reporting!.plans.find(p => p.id === j.template);
    if (!owner || !recipient || !t || !sources(owner).some(src => src.id === t.spec.source) || !sources(recipient).some(src => src.id === t.spec.source)) {
      j.status = "Stopped";
      j.error = "Grant or source no longer available.";
      if (owner) audit(s, owner, n, "stopped", j.id, j.error);
      continue;
    }
    try {
      const next = j.cadence === "Once" ? "" : nextDay(j, localDay(n));
      // Each recipient gets a newly scoped result. Never forward the author's rows.
      record(s, recipient, n, preview(s, recipient, n, t.spec), j.format, "Schedule " + j.id.slice(0, 8), "v" + t.version);
      j.next = next;
      j.status = next ? "Active" : "Completed";
      j.error = "";
      j.retries = 0;
      j.after = 0;
    } catch {
      j.retries++;
      j.after = n + 60000 * 2 ** (j.retries - 1);
      j.status = j.retries >= 3 ? "Failed" : "Retrying";
      j.error = "Attempt " + j.retries + " failed. Check visible rows, template fields and storage.";
      audit(s, owner, n, "failure", j.id, j.error);
    }
  }
}
export function workspace(s: State, a: Actor, n: number, spec: unknown = blank(), read = overview) {
  const result = workspacePreview(s, a, n, spec, read);
  return { home: buildHome(s, a, n, result.view), preview: result.preview };
}

// The store commits this draft only after every selected report succeeds.
export function generateBatch(s: State, a: Actor, n: number, body: Record<string, unknown>) {
  authorize(a, n);
  const ids = body.ids, key = identity(a), format = parseFormat(body.format);
  check(Array.isArray(ids) && ids.length >= 1 && ids.length <= 10 && new Set(ids).size === ids.length);
  const templates = ids.map(id => {
    const t = s.reporting?.plans.find(p => p.id === id && p.owner === key);
    check(t, "Template unavailable for the active role.");
    return t;
  });
  return templates.map(t => record(s, a, n, preview(s, a, n, t.spec), format, "On demand", "v" + t.version));
}
