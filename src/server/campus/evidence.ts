import type { Context, Event } from "./core";
import { stamp, verifiedEvidence } from "@/shared/campus";
import { currentResult } from "./exams";
import { accountTotals } from "./budget";
import { resolveAction, years } from "./quality-actions";
import { locked } from "./attainment";
import { requireThat as check } from "../records/register";
import type { Screen, Upload } from "@/shared/campus";
export function yearly(x: Context, year: string) {
  const y = years(x).find(t => t.id === year)!;
  const {
      all,
      last
    } = x,
    {
      start,
      end
    } = y.data;
  const during = (date: string) => date >= start && date <= end;
  const recorded = (e: Event) => during(stamp(e.at).slice(0, 10));
  const courses = x.catalog.filter(k => k.o.year === year);
  const enrolled = new Set(courses.flatMap(k => k.o.seats.map(s => s.student)));
  const results = new Map<string, boolean>();
  let passed = 0,
    published = 0,
    seats = 0;
  for (const k of courses) for (const s of k.o.seats) {
    seats++;
    const r = currentResult(all("result", k.o.id).filter(t => t.v.student === s.student && last("publishResult", t.id)), k.rules.repeat);
    if (r) published++;
    if (r?.v.outcome === "Pass") passed++;
    results.set(s.student, (results.get(s.student) ?? true) && r?.v.outcome === "Pass");
  }
  const ratio = (a: number, b: number) => b ? (a * 100 / b).toFixed(2) + "%" : "Unavailable";
  const duties = (id: string) => new Set(x.offers.filter(o => o.year === id).flatMap(o => o.duties.map(d => d.faculty)));
  const faculty = duties(year);
  const prev = years(x).find(t => t.data.start < start);
  const earlier = prev ? duties(prev.id) : new Set<string>();
  const retained = [...earlier].filter(id => faculty.has(id)).length;
  const verified = all("facultyWork", year).filter(t => last("facultyDecision", t.id)?.v.decision === "Approve");
  const count = (...types: string[]) => verified.filter(t => types.includes(t.v.type)).length;
  const actions = all("qualityAction").filter(e => e.v.year === year);
  const co = courses.flatMap(k => locked(x, k.o.id)?.rows ?? []);
  const offers = all("offer").filter(t => recorded(t) && last("offerReview", t.id)?.v.decision === "Approve");
  const paths = all("path").filter(t => recorded(t) && t.v.type === "Higher education");
  const unique = (items: Event[]) => new Set(items.map(t => t.person)).size;
  const booked = all("departmentMeeting").filter(t => during(t.v.start.slice(0, 10)));
  const successful = [...results.values()].filter(Boolean).length;
  const labs = new Set(x.lessons().filter(l => during(l.date) && l.part === "P").map(l => l.room));
  const sectionCount = courses.length;
  const values: Record<string, string> = {
    "Admissions": "Admission year " + start.slice(0, 4) + " · " + x.people.filter(p => p.kind === "student" && p.data.year === start.slice(0, 4)).length + " records",
    "Student success": published === seats && seats ? successful + " / " + enrolled.size + " students passed all enrolled courses · " + ratio(successful, enrolled.size) : "Incomplete · " + published + " / " + seats + " results published",
    "Academic results": passed + " / " + published + " published passes · " + ratio(passed, published) + " · " + (seats - published) + " pending",
    "Teaching staff": faculty.size + " allocated faculty · " + [...faculty].filter(id => x.people.find(p => p.id === id)?.data.qualifications).length + " qualification records",
    "Staff continuity": earlier.size ? retained + " / " + earlier.size + " prior teaching staff · " + ratio(retained, earlier.size) : "Unavailable · no prior teaching roster",
    "Student faculty ratio": faculty.size ? enrolled.size + " students / " + faculty.size + " teaching staff · " + (enrolled.size / faculty.size).toFixed(2) + " to 1" : "Unavailable · no teaching roster",
    "Research and innovation": count("Journal", "Conference", "Publication") + " publications · " + count("Patent") + " patents · " + count("Research project", "Research grant") + " projects and grants",
    "Faculty development": count("FDP", "Workshop", "Training", "Certification") + " verified training records",
    "Laboratories": labs.size + " scheduled lab rooms · " + all("usage").filter(t => during(t.v.date)).reduce((n, t) => n + Number(t.v.hours), 0).toFixed(2) + " logged hours",
    "Placement and progression": unique(offers) + " placed · " + offers.length + " verified offers · " + unique(paths) + " higher education records",
    "Curriculum": sectionCount + " sections · " + new Set(courses.map(k => k.s.data.code)).size + " subjects",
    "Teaching and learning": courses.reduce((n, k) => n + all("topic", k.o.id).filter(t => last("planReview", t.id)?.v.decision === "Approve").length, 0) + " approved topics · " + courses.reduce((n, k) => n + all("assignment", k.o.id).length, 0) + " assignments",
    "Outcomes": co.length + " locked outcomes · " + co.filter(r => r.status === "Met").length + " targets met",
    "Continuous improvement": actions.length + " actions · " + actions.filter(t => resolveAction(x, t) === "Closed").length + " closed",
    "Industry interaction": count("Industry interaction", "Consultancy", "Guest lecture") + " verified contributions",
    "Events and outreach": all("event").filter(e => during(e.v.date.slice(0, 10))).length + " events · verify outreach classification separately",
    "Governance": booked.length + " meetings · " + all("circular").filter(t => during(t.v.start.slice(0, 10))).length + " circulars"
  };
  if (x.hod) {
    const fiscal = all("fiscal").find(e => e.v.year === start.slice(0, 4));
    const allocated = fiscal ? all("allocationBudget", fiscal.id) : [];
    values["Budget utilization"] = fiscal ? "FY " + fiscal.v.year + " · INR " + (allocated.reduce((n, e) => n + accountTotals(x, e).spent, 0) / 100).toFixed(2) + " spent of " + fiscal.v.amount : "Unavailable · no matching financial year";
  }
  return values;
}

// Build only from the authorized screen, never from the entire event log.
export async function evidenceZip(screen: Screen, downloads: Map<string, Upload>) {
  check(["nba", "naac", "audits", "development"].includes(screen.area), "No evidence archive for this service.");
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  const index: {
    table: string;
    record: string;
    path: string;
  }[] = [];
  let size = 0;
  for (const table of screen.tables) for (const [i, links] of table.links.entries()) for (const l of links) {
    if (!verifiedEvidence(table, i)) continue;
    const file = downloads.get(l.id);
    check(file && !file.certificate && file.name === l.name && /^[\w .()-]+$/.test(file.name), "Invalid evidence. Refresh the service.");
    const bytes = Buffer.from(file.bytes, "base64");
    size += bytes.length;
    check(size <= 48 * 1024 * 1024, "Archive too large. Download files individually.");
    const path = "evidence/" + String(index.length + 1).padStart(4, "0") + "-" + file.name;
    zip.file(path, bytes);
    index.push({
      table: table.title,
      record: table.rows[i][0],
      path
    });
  }
  check(index.length, "No files are available for this role.");
  zip.file("manifest.json", JSON.stringify({
    area: screen.area,
    version: screen.version,
    files: index
  }, null, 2));
  zip.file("report.json", JSON.stringify(screen.tables.filter(t => ["Readiness by criterion", "Yearly readiness", "Course attainment report", "Course file checklist", "Annual faculty performance", "NBA contributions", "NAAC contributions", "Outcome mapping report"].includes(t.title)).map(({
    title,
    columns,
    rows
  }) => ({
    title,
    columns,
    rows
  })), null, 2));
  return zip.generateAsync({
    type: "uint8array",
    compression: "DEFLATE"
  });
}
