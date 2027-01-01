import { type Actor, requireThat as check } from "../records/register";
import { activeGrant, CSE, type State } from "../auth/policy";
import { deliveryColumns, deliverySummary } from "../campus/parents";
import { overview } from "../integration/overview";
import { context, hash } from "../campus/core";
import { build } from "../campus/service";
import { calendarEntries } from "../campus/operations";
import { allowed, modules, type Area, stamp } from "@/shared/campus";
import { attendanceAccess, reports } from "@/shared/attendance";
import { attendance } from "../attendance/service";
import { assessments } from "../assessments/service";
import { assessmentAccess, statistics } from "@/shared/assessments";
import { recordsFor, selectedThrough } from "../campus/transcript";
import { ticks } from "@/shared/assessments";
import { assignment, localDay } from "../academics/catalogue";
import { type Spec, type Source, type Preview, type Sheet, validDay } from "@/shared/reports";

// Deliberate allowlist. Never discover reportable tables from the whole event log.
const tables: Partial<Record<Area, string[]>> = {
  exams: ["Examination timetable", "Academic progress", "CGPA calculation details", "GPA exclusions", "Batch performance", "Backlog history", "Faculty subject performance", "Eligibility and results"],
  workload: ["Weekly workload"],
  diary: ["Syllabus progress"],
  learning: ["Assignment performance", "Submission register"],
  activities: ["Events", "Event reports", "Verified activity points"],
  careers: ["Batch outcomes"],
  projects: ["Milestones", "Project IA reconciliation"],
  inventory: ["Asset register", "Lab utilization", "Consumables", "Pending maintenance"],
  budget: ["Category utilization", "Yearly budget"],
  tasks: ["Task progress"],
  outcomes: ["Course attainment", "Program attainment", "Student CO performance", "Attainment history"],
  nba: ["Readiness by criterion", "Evidence completeness", "Yearly readiness"],
  naac: ["Readiness by criterion", "Evidence completeness", "Yearly readiness"],
  development: ["Annual faculty performance"],
  audits: ["Compiled course files", "Course file checklist", "Annual department comparison", "Accreditation completeness", "Audit register"]
};
export function authorize(a: Actor, n: number) {
  check(activeGrant(a.account, a.active, n));
}
export function sources(a: Actor) {
  const list: Source[] = [];
  const add = (id: string, title: string, group = "Workspace") => list.push({
    id,
    title,
    group
  });
  const g = a.active;
  add("overview", "Role summary");
  add("tasks", "Reminders and actions");
  if (g.role === "hod" && g.department?.id === CSE.id)
    add("delivery-summary", "Delivery summary", "Parent communication");
  if (allowed(g).includes("calendar")) add("dates", "Academic calendar");
  if (attendanceAccess(g)) {
    add("attendance", "Attendance by class", "Academics");
    add("eligibility", "Attendance eligibility", "Academics");
  }
  if (g.department?.id === CSE.id && ["hod", "student"].includes(g.role)) add("promotion", "Promotion eligibility review", "Academics");
  if (assessmentAccess(g)) add("marks", "Internal assessment", "Academics");
  if (g.department?.id === CSE.id && ["mentor", "student"].includes(g.role)) add("progress", "Academic progress summary", "Academics");
  for (const area of allowed(g)) for (const t of tables[area] ?? []) {
    if (g.role === "student" && t === "Assignment performance") continue;
    if (t === "Project IA reconciliation" && g.role === "coordinator") continue;
    if (g.role === "faculty" && ["CGPA calculation details","GPA exclusions"].includes(t)) continue;
    add(area + "/" + t, t, modules[area]);
  }
  return list;
}
export function dates(s: State, a: Actor, n: number) {
  if (!allowed(a.active).includes("calendar")) return [];
  const ctx = context(s, a, n, "calendar", localDay(n));
  return ctx.manager || ctx.me || ["lab", "office"].includes(ctx.role) ? calendarEntries(ctx) : [];
}
export const letterhead = (s: State) => s.campus?.events.findLast(t => t.kind === "letterhead")?.v;
export function summaryMetrics(v: ReturnType<typeof overview>) {
  return [...v.metrics, { label: "Action categories", value: v.tasks.length }];
}
function data(s: State, a: Actor, n: number, id: string, view?: ReturnType<typeof overview>): Sheet {
  const simple = (labels: string, rows: (string | number)[][]) => ({
    columns: labels.split("|"),
    rows: rows.map(r => r.map(String))
  });
  if (id === "delivery-summary") return simple(deliveryColumns, deliverySummary(s, n).rows);
  if (id === "dates") return simple("Date|Time IST|Category|Title", dates(s, a, n).map(t => [t.when.slice(0, 10), t.when.slice(11), t.kind, t.title]));
  if (["overview", "tasks", "progress"].includes(id)) {
    const v = view ?? overview(s, a, n);
    if (id === "tasks") return simple("Action|Count|Module", v.tasks.map(t => [t.label, t.count, t.path]));
    if (id === "progress") return simple("Student|Subject|Attendance|Internal marks|Alert", v.progress.map(t => [t.student || a.account.name, t.subject, t.attendance, t.marks, t.alert]));
    return simple("Department|Role|Measure|Value", summaryMetrics(v).map(t => [a.active.department?.code ?? "Institution", a.active.role, t.label, t.value]));
  }
  if (id === "promotion") {
    const x = context(s, a, n, "exams", localDay(n));
    const rows = x.students.filter(p => x.hod || x.self === p.id).map(p => {
      const d = p.data,
        semester = Number(d.semester),
        target = semester + 1;
      const scheme = assignment(s.academics?.entries ?? [], d, x.today)?.scheme;
      const groups = recordsFor(x, p.id).filter(r => r.scheme === scheme?.id && r.term <= semester);
      let earned = 0n, backlogs = 0, missing = 0;
      for (const group of groups) {
        const latest = selectedThrough(group, semester);
        if (!latest) missing++;
        else if (latest.v.outcome === "Pass") earned += ticks(latest.v.credits);
        else backlogs++;
      }
      const ready = !!scheme && missing === 0 && groups.some(g => g.term === semester);
      const eligible = scheme && scheme.data.targets.split(",").includes(String(target)) &&
        earned >= ticks(scheme.data.minimum) && backlogs <= +scheme.data.backlogs;
      const status = semester >= 8 ? "Final semester" : !ready ? "Incomplete" : eligible ? "Meets recorded rules" : "Below requirements";
      return [d.batch, d.section, d.semester, d.identifier, d.name, d.scheme, semester >= 8 ? "—" : target, Number(earned) / 10000, scheme?.data.minimum ?? "—", backlogs, scheme?.data.backlogs ?? "—", missing, status];
    });
    return simple("Batch|Section|Semester|USN|Student|Scheme|Target semester|Credits|Required credits|Backlogs|Limit|Missing|Status", rows);
  }
  const base = "Department|Year|Semester|Batch|Section|Subject|Faculty|USN|Student";
  const details = (key: string, student: {
    name: string;
    usn: string;
  }, teacher?: string) => {
    const o = s.courses?.offers.find(t => t.id === key);
    const sub = s.courses?.subjects.find(t => t.id === o?.subject);
    check(o && sub, "Course information is incomplete.");
    const staff = [...new Set(o.duties.map(d => s.register?.people.find(p => p.id === d.faculty)?.data.name).filter(Boolean))].join(", ");
    return [CSE.code, o.yearLabel, sub.data.semester, o.batchLabel, o.section, sub.data.code + " · " + sub.data.name, teacher || staff, student.usn, student.name];
  };
  if (id === "marks") return simple(base + "|Score|Maximum|Status|Eligibility", assessments(s, a, n).courses.flatMap(c => statistics(c).rows.map(r => [...details(c.id, r), r.result?.score ?? "Pending", c.rules.maximum, r.stage, r.result ? r.result.eligible ? "Eligible" : "Below minimum" : "Pending"])));
  if (id === "attendance" || id === "eligibility") {
    const v = attendance(s, a, n);
    if (id === "eligibility") return simple(base + "|Held|Present|Credited|Missing|Actual|Adjusted|Status", reports(v).summary.map(r => [...details(r.sheet.offer, r.student), r.total, r.present, r.credited, r.missing, r.actual, r.percent, r.status]));
    return simple("Date|Time IST|" + base + "|Periods|Present|Absent|Credited|Status", v.sheets.filter(t => t.opens <= n && t.kind !== "Cancelled").flatMap(t => t.roster.map(p => {
      const r = t.history.at(-1),
        marks = r?.marks[p.id],
        credited = r?.adjusted?.[p.id] ?? marks;
      const count = (value: string | undefined, letter: string) => value ? value.split(letter).length - 1 : "";
      return [t.date, t.start, ...details(t.offer, p, t.teacher), t.periods.length, count(marks, "P"), count(marks, "A"), count(credited, "P"), marks ? "Recorded" : "Missing"];
    })));
  }
  const [area, title] = id.split("/");
  const t = build(s, a, n, area as Area).screen.tables.find(t => t.title === title);
  return t ? {
    columns: t.columns,
    rows: t.rows
  } : {
    columns: [],
    rows: []
  };
}
function clean(x: unknown, max = 160) {
  check(typeof x === "string" && x.length <= max && Array.from(x).every(c => c.charCodeAt(0) >= 32), "Invalid report text.");
  return x.trim();
}
function normalize(v: unknown, fields: string[], dateField: string): Spec {
  check(v && typeof v === "object");
  const b = v as Spec;
  check(Array.isArray(b.columns) && b.columns.length <= fields.length && new Set(b.columns).size === b.columns.length && b.columns.every(c => fields.includes(c)), "Select available columns.");
  check(Array.isArray(b.filters) && b.filters.length <= 20 && b.filters.every(r => Array.isArray(r) && r.length === 2 && fields.includes(r[0])), "Check filter columns.");
  check(["Today", "Custom", "7 days", "30 days"].includes(b.period) && typeof b.signature === "boolean");
  const from = clean(b.from, 10),
    to = clean(b.to, 10);
  check((!from || validDay(from)) && (!to || validDay(to)) && (!from || !to || to >= from), "Check the date range.");
  check(dateField || !from && !to && b.period === "Custom", "This report has no date field.");
  return {
    source: b.source,
    title: clean(b.title, 90),
    columns: b.columns.slice(),
    query: clean(b.query),
    filters: b.filters.map(([k, v]) => [k, clean(v)]),
    period: b.period,
    from,
    to,
    signature: b.signature,
    header: clean(b.header),
    footer: clean(b.footer)
  };
}
export function preview(s: State, a: Actor, n: number, value: unknown): Preview {
  return buildPreview(s, a, n, value);
}

// The view stays inside the authenticated request. Callers cannot supply a
// previously computed view from a different account or grant.
export function workspacePreview(s: State, a: Actor, n: number, value: unknown, read = overview) {
  authorize(a, n);
  const view = read(s, a, n);
  return { view, preview: buildPreview(s, a, n, value, view) };
}

function buildPreview(s: State, a: Actor, n: number, value: unknown, view?: ReturnType<typeof overview>): Preview {
  authorize(a, n);
  const src = sources(a).find(t => t.id === (value as Spec)?.source);
  check(src, "Report unavailable for the active role.");
  const {
    columns: fields,
    rows
  } = data(s, a, n, src.id, view);
  const dateField = fields.find(k => /^(Date|Due|Date IST|Start IST|Deadline|Start|When|Due IST)$/i.test(k)) ?? "";
  const spec = normalize(value, fields, dateField);
  const h = a.active.department?.id === CSE.id ? letterhead(s) : undefined;
  check(!spec.signature || a.active.role === "hod" && h?.signatory, "Configure a signatory in Documents first.");
  const columns = spec.columns.length ? spec.columns : fields;
  const days = spec.period === "Today" ? 1 : parseInt(spec.period);
  const from = days ? localDay(n - (days - 1) * 86400000) : spec.from,
    to = days ? localDay(n) : spec.to;
  const match = (v: string, query: string) => v.toLowerCase().includes(query.toLowerCase());
  const selected = rows.filter(row => {
    const day = row[fields.indexOf(dateField)]?.slice(0, 10);
    if ((from || to) && (!day || !validDay(day) || from && day < from || to && day > to)) return false;
    return spec.filters.every(([k, v]) => v.startsWith("=") ? row[fields.indexOf(k)] === v.slice(1) : match(row[fields.indexOf(k)] ?? "", v)) && (!spec.query || row.some(v => match(v, spec.query)));
  });
  const warnings: string[] = [];
  if (src.id === "exams/Academic progress" && selected.some(r => r[fields.indexOf("Excluded subjects")] !== "—"))
    warnings.push("A GPA includes approved exclusions. Confirm the missing results separately for promotion and placement.");
  if (src.id === "promotion") warnings.push("Advisory only. Verify prior credits, missing enrollments and first-year handover before promotion.");
  if (!selected.length) warnings.push("No visible rows match this selection.");
  const incomplete = selected.filter(r => r.some(v => /^(Missing|Incomplete|Pending|Unmarked|Unavailable|Provisional)(\b|$)/i.test(v)) || Number(r[fields.indexOf("Missing")]) > 0).length;
  if (incomplete) warnings.push(incomplete + " rows may be incomplete or pending review.");
  const result = selected.map(r => columns.map(c => r[fields.indexOf(c)] ?? ""));
  const totals: string[] = [];
  columns.forEach((c, i) => {
    if (!/^(Present|Credited|Absent|Held|Missing|Periods|Count|Overdue|Score|Hours|Amount|Actual|Adjusted|Combined|Value|Total|Verified|Maximum|Marks|Direct|Indirect|Gap pp)$/i.test(c)) return;
    const vals = result.map(r => r[i]).filter(v => /^-?\d+(\.\d+)?%?$/.test(v));
    if (!vals.length || c === "Value" && src.id === "overview") return;
    const percent = vals[0].endsWith("%");
    if (vals.some(v => v.endsWith("%") !== percent)) return;
    const total = vals.reduce((x, y) => x + parseFloat(y), 0);
    totals.push(c + " · " + (percent || ["Score", "Maximum"].includes(c) ? "Mean " + (total / vals.length).toFixed(2) + (percent ? "%" : "") : "Total " + Number(total.toFixed(2))) + " (" + vals.length + ")");
  });
  const scope = (a.active.department?.code ?? "Institution") + " / " + a.active.role;
  const source = src.group + " / " + src.title + (from || to ? " · " + (from || "Start") + " to " + (to || "End") : "");
  const reference = hash([a.active.id, spec, columns, result, scope, source, h?.heading, spec.signature ? h?.signatory : "", warnings]).slice(0, 20);
  return {
    spec,
    fields,
    dateField,
    report: {
      columns,
      rows: result,
      reference,
      source,
      scope,
      generated: stamp(n),
      warnings,
      totals,
      heading: h?.heading || "SIET Department Management System",
      signature: spec.signature ? h!.signatory : "",
      header: spec.header,
      footer: spec.footer,
      title: spec.title || src.title
    }
  };
}
