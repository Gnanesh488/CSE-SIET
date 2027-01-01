import { beforeAll, describe, expect, it } from "vitest";
import { academicDemo, type Demo } from "../../scripts/demo/academics";
import { populateCampus } from "../../scripts/demo/campus";
import { allowed } from "@/shared/campus";
import { dashboardReader, overview } from "@/server/integration/overview";
import { build, update } from "@/server/campus/service";
import { context } from "@/server/campus/core";
import { attendance, record } from "@/server/attendance/service";
import { assessments } from "@/server/assessments/service";
import { studentProgress } from "@/server/integration/student-progress";
import { identitySummary } from "@/server/integration/identity-links";
import { home } from "@/server/reports/service";
import { reconcile } from "@/server/auth/recovery";
import { parseAccounts } from "@/server/auth/domain";

describe("Isolated CSE demo", () => {
  let d: Demo;
  // A Monday before the normal timetable starts, across an IST year boundary.
  beforeAll(() => {
    d = populateCampus(academicDemo(Date.parse("2027-01-04T06:30:00+05:30")));
  }, 120000);

  it("round trips linked accounts without exporting passwords in the state", () => {
    const raw = JSON.stringify(d.state);
    const state = JSON.parse(raw);
    expect(parseAccounts(state.accounts)).toHaveLength(41);
    expect(reconcile(state)).toMatchObject({accounts:41,people:36,students:24,offers:12,gradebooks:12,reports:14});
    expect(d.credentials.some((entry) => raw.includes(entry.password))).toBe(false);
    expect(new Set(d.credentials.map((entry) => entry.password)).size).toBe(41);
    expect(d.students).toHaveLength(24);
    expect(d.faculty).toHaveLength(12);
    expect(d.classes).toHaveLength(12);
    expect(d.classes.every((c) => c.offer.seats.length === 12)).toBe(true);
    expect(d.state.register!.mentoring).toHaveLength(24);
    expect(Object.keys(d.state.calendar!.weeks)).toHaveLength(4);
    expect(d.state.campus!.events.filter((e) => e.kind === "publishResult")).toHaveLength(120);
    expect(home(state, d.hod, d.now).templates).toHaveLength(14);
    expect(home(state, d.students[0], d.now).templates).toHaveLength(0);
  });

  it("blocks migration of broken teaching links, partial registers and mismatched reports",()=>{
    const damaged=structuredClone(d.state);
    const duty=damaged.courses!.offers[0].duties[0];
    const instructor=duty.faculty;
    duty.faculty="missing";
    expect(()=>reconcile(damaged)).toThrow(/teaching assignment/);
    duty.faculty=instructor;
    const sheet=Object.values(damaged.attendance!.records)[0];
    const person=sheet.meeting.roster[0].id;
    const mark=sheet.history[0].marks[person];
    delete sheet.history[0].marks[person];
    expect(()=>reconcile(damaged)).toThrow(/Incomplete attendance/);
    sheet.history[0].marks[person]=mark+"P";
    expect(()=>reconcile(damaged)).toThrow(/Invalid attendance revision/);
    sheet.history[0].marks[person]=mark;
    damaged.reporting!.runs[0].count++;
    expect(()=>reconcile(damaged)).toThrow(/saved report/);
  });

  it("provides a complete semester transcript, open work and populated service queues", () => {
    const rows = build(d.state, d.students[12], d.now, "exams").screen.tables
      .find((t) => t.title === "Academic progress")!.rows;
    expect(rows.some((row) => row[2] === "5" && +row[3] > 0 && +row[4] > 0 && row[8] === "0")).toBe(true);
    const count = (kind: string) => d.state.campus!.events.filter((e) => e.kind === kind).length;
    expect(count("reviewMark")).toBe(10);
    expect(overview(d.state,d.hod,d.now).tasks).toContainEqual({
      label:"Project scores awaiting approval", count:10, path:"/app/campus?area=projects"
    });
    expect(count("submission")).toBe(142);
    for (const kind of ["assignment", "material", "quiz", "attempt", "question", "answer",
      "exam", "project", "club", "company", "internship", "event", "departmentMeeting",
      "leave", "case", "requestLetter", "purchase", "criterion", "document", "circular", "deptTask"])
      expect(count(kind), kind).toBeGreaterThanOrEqual(12);
  });

  it("keeps linked course surveys anonymous and calculates each question separately", () => {
    const events = d.state.campus!.events;
    expect(events.filter((e) => e.kind === "survey")).toHaveLength(13);
    const votes = events.filter((e) => e.kind === "vote");
    expect(votes).toHaveLength(72);
    expect(votes.every((e) => !e.by && !e.person && !Object.keys(e.v).length)).toBe(true);
    const report = build(d.state, d.hod, d.now, "grievances").screen.tables
      .find((t) => t.title === "Survey reports")!;
    expect(report.rows).toHaveLength(39);
    expect(report.rows.slice(0, 3).map((row) => row[4])).toEqual(["4.00", "4.50", "3.50"]);
    expect(report.rows.slice(-3).every((row) => row[4] === "Open")).toBe(true);
    const learner = build(d.state, d.students[0], d.now, "grievances").screen;
    expect(learner.tables.some((t) => t.title === "Survey reports")).toBe(false);
    expect(learner.forms.filter((f) => f.id.startsWith("vote:"))).toHaveLength(1);
  });

  it("enforces enrolment, closure, one complete vote and the five-response privacy threshold", () => {
    const state = structuredClone(d.state);
    const offer = d.classes[0].offer.id;
    const view = (actor: typeof d.hod, now = d.now) => build(state, actor, now, "grievances").screen;
    const send = (actor: typeof d.hod, command: string, values: Record<string, string>, now = d.now) => {
      const { version, date } = view(actor, now);
      update(state, actor, now, { command, area: "grievances", key: crypto.randomUUID(), version, date, values });
    };
    const open = (question: string) => send(d.hod, "survey", {
      type: "Faculty", question, course: offer, until: d.today,
    });
    expect(() => open("Helpful?\nHELPFUL?")).toThrow();
    expect(() => open(Array.from({length: 13}, (_, i) => "Item " + i).join("\n"))).toThrow();
    open("Helpful?\nTimely?");
    const id = state.campus!.events.findLast((e) => e.kind === "survey")!.id;
    const vote = (i: number, rating2 = "5", now = d.now) =>
      send(d.students[i], "vote:" + id, { rating: "3", rating2 }, now);
    const tomorrow = d.at(1);
    const means = (now: number) => view(d.hod, now).tables.find((t) => t.title === "Survey reports")!
      .rows.slice(-2).map((row) => row[4]);
    expect(() => vote(12)).toThrow();
    expect(() => vote(0, "")).toThrow();
    expect(() => vote(0, "6")).toThrow();
    expect(state.campus!.participation?.[id]).toBeUndefined();
    for (let i = 0; i < 4; i++) vote(i);
    expect(() => vote(0)).toThrow();
    expect(means(tomorrow)).toEqual(Array(2).fill("Withheld below 5 responses"));
    vote(4);
    expect(means(d.now)).toEqual(["Open", "Open"]);
    expect(means(tomorrow)).toEqual(["3.00", "5.00"]);
    expect(() => vote(5, "4", tomorrow)).toThrow();
  }, 20000);

  it("renders every authorized module across the eight roles without broken table cells", () => {
    const actors = [d.hod, d.coordinator, d.office, d.lab, d.admin, d.students[0], d.faculty[0]];
    const roles = new Set<string>();
    const shared = dashboardReader();
    const defects: string[] = [];
    for (const { account } of actors) for (const active of account.grants) {
      const actor = { account, active };
      roles.add(active.role);
      expect(shared(d.state, actor, d.now)).toEqual(overview(d.state, actor, d.now));
      for (const area of allowed(active)) {
        const { screen } = build(d.state, actor, d.now, area);
        for (const table of screen.tables) {
          for (const row of table.rows) {
            if (row.length !== table.columns.length || row.some((v) => /^(undefined|null|NaN)$/.test(v)))
              defects.push(active.role + "/" + area + "/" + table.title + "/" +
                table.columns.filter((_, i) => /^(undefined|null|NaN)$/.test(row[i])).join());
          }
        }
      }
    }
    expect([...new Set(defects)]).toEqual([]);
    expect(roles.size).toBe(8);
  }, 90000);

  it("drops expired mentor links and rebuilds dashboard indexes after a record revision",()=>{
    const read=dashboardReader(), state=structuredClone(d.state);
    const student=d.students[0];
    const link=state.register!.mentoring!.findLast(e=>e.student===student.person.id)!;
    const grant=state.accounts.flatMap(a=>a.grants).find(g=>g.id===link.grant)!;
    grant.expires=d.now+500;
    const before=read(state,student,d.now);
    expect(before.mentor).toBeTruthy();
    expect(read(state,student,d.now+500).mentor).toBe("");
    const revised=structuredClone(state);
    delete revised.accounts.flatMap(a=>a.grants).find(g=>g.id===link.grant)!.expires;
    expect(read(revised,student,d.now+501).mentor).toBe(before.mentor);
    const other=read(revised,d.students[12],d.now+501);
    expect(other).toEqual(overview(revised,d.students[12],d.now+501));
    expect(other.progress).not.toEqual(before.progress);
  },15000);

  it("matches semester totals and scopes the 24 personal statements to their own records", () => {
    for (const user of d.students) {
      const record=studentProgress(d.state,user,d.now)!;
      expect(record.terms).toHaveLength(1);
      const term=record.terms[0];
      expect(term.subjects).toHaveLength(6);
      const grades=build(d.state,user,d.now,"exams").screen.tables.find(t=>t.title==="Academic progress")!.rows;
      expect([term.sgpa,term.cgpa]).toEqual(grades[0].slice(3,5));
      const encoded=JSON.stringify(record);
      for(const person of d.students) expect(encoded).not.toContain(person.person.id);
      expect(encoded).not.toMatch(/guardian|@example|history|draft|password|reason|receipt/i);
      const offers=term.subjects.flatMap(r=>r.offers);
      expect(offers.some(o=>o.attendance && o.attendance.total>0)).toBe(true);
      expect(offers.every(o=>o.internal.components.length===3)).toBe(true);
    }
  },20000);
  it("keeps the previous published result during revaluation and withholds withdrawn and draft rows", () => {
    const state=structuredClone(d.state), user=d.students[12];
    const events=state.campus!.events;
    const prior=events.find(e=>e.kind==="result" && e.v.student===user.person.id)!;
    const before=studentProgress(state,user,d.now);
    events.push({...prior,id:"draft-review",v:{...prior.v,attempt:"Revaluation",grade:"UNRELEASED"}});
    expect(studentProgress(state,user,d.now)).toEqual(before);
    events.push({...prior,kind:"publishResult",ref:"draft-review",id:"approve-review",v:{}});
    expect(JSON.stringify(studentProgress(state,user,d.now))).toContain("UNRELEASED");
    events.push({...prior,kind:"withdrawResult",ref:"draft-review",id:"withdraw-review",v:{}});
    expect(studentProgress(state,user,d.now)).toEqual(before);
  });
  it("denies non-students, first-year records, ambiguous or detached profiles and invalid pins",()=>{
    const state=structuredClone(d.state), user=d.students[0];
    for (const actor of [d.faculty[0],d.hod,d.office,d.admin,d.coordinator,d.lab])
      expect(studentProgress(state,actor,d.now)).toBeNull();
    const id=user.account.id;
    const profile=state.register!.people.find(p=>p.owner===id)!;
    const binding={identifier:user.account.identifier,accountId:id,subject:crypto.randomUUID(),email:"person@example.invalid"};
    expect(identitySummary(state,[binding],d.now).ok).toBe(true);
    const account=state.accounts.find(a=>a.id===id)!;
    account.disabled=true;
    expect(studentProgress(state,user,d.now)).toBeNull();
    expect(identitySummary(state,[binding],d.now)).toMatchObject({ok:false,totals:{unavailable:1}});
    account.disabled=false;
    state.register!.people.push({...profile,id:"duplicate"});
    expect(studentProgress(state,user,d.now)).toBeNull();
    expect(identitySummary(state,[binding],d.now)).toMatchObject({ok:false,totals:{invalidStudentLinks:1}});
    state.register!.people.pop();
    profile.data.semester="2";
    expect(studentProgress(state,user,d.now)).toBeNull();
    delete profile.owner;
    expect(studentProgress(state,user,d.now)).toBeNull();
  });

  it("leaves a live attendance register and guards student and mentor scope", () => {
    const { now, faculty, students } = d;
    const state = structuredClone(d.state);
    const teacher = faculty[0];
    const pending = attendance(state, teacher, now).sheets.filter((s) =>
      s.available && s.opens <= now && !s.locked && !s.history.length);
    expect(pending).toHaveLength(1);
    const sheet = pending[0];
    expect(sheet.roster).toHaveLength(12);
    record(state, teacher, { base: sheet.base, key: crypto.randomUUID(), session: sheet.id,
      action: "submit", marks: Object.fromEntries(sheet.roster.map((p) => [p.id, "P"])) }, now);
    const mine = attendance(state, students[0], now).sheets.find((s) => s.id === sheet.id)!;
    expect(mine.history[0].marks).toEqual({ [students[0].person.id]: "P" });
    expect(assessmentIds()).toEqual([students[0].person.id]);
    function assessmentIds() {
      return [...new Set(assessments(state, students[0], now).courses.flatMap((c) => c.students.map((s) => s.id)))];
    }
    const mentor = { account: teacher.account, active: teacher.account.grants[1] };
    expect(overview(state, mentor, now).mentees).toHaveLength(2);
    expect(() => build(state, d.admin, now, "learning")).toThrow();
  }, 20000);

  it("allows a new submission and shows the assigned teacher the receipt", () => {
    const state = structuredClone(d.state);
    const student = d.students[0];
    const { screen } = build(state, student, d.now, "learning");
    const command = screen.forms.find((f) => f.id.startsWith("submit:"))!.id;
    update(state, student, d.now, { command, key: crypto.randomUUID(), date: screen.date,
      area: "learning", version: screen.version, values: { body: "Practice answer for review" } });
    const text = (i: number) => JSON.stringify(build(state, d.faculty[i], d.now, "learning").screen);
    expect(text(0)).toContain("Practice answer for review");
    expect(text(6)).not.toContain("Practice answer for review");
  }, 20000);

  it("indexes new events once and keeps lookup results isolated from caller sorting", () => {
    const x = context({ accounts: [], audit: [] }, d.hod, d.now, "tasks", d.today);
    expect(x.all("sample")).toEqual([]);
    const a = x.add("sample", "one", {});
    const b = x.add("sample", "two", {});
    x.all("sample").reverse();
    expect(x.all("sample")).toEqual([a, b]);
    expect(x.last("sample", "one")).toBe(a);
    const c = x.add("sample", "one", {});
    expect(x.last("sample", "one")).toBe(c);
    expect(x.all("sample", "one")).toEqual([a, c]);
  });
});
