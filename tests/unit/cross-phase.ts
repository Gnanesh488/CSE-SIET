import { transcript } from "@/server/campus/transcript";
import { earnedGpa } from "@/shared/academics";
import { splitState, joinState } from "@/server/auth/entities";
import { describe, expect, it } from "vitest";
import type { Actor } from "@/server/records/register";
import type { Role } from "@/server/auth/domain";
import type { State } from "@/server/auth/policy";
import type { Area, Upload } from "@/shared/campus";
import { build, update } from "@/server/campus/service";
import { verification } from "@/server/campus/documents";
import { enqueue } from "@/server/campus/parents";
import { change, home, tick } from "@/server/reports/service";
import { preview, sources } from "@/server/reports/sources";
import { blank } from "@/shared/reports";
import { attendance, record } from "@/server/attendance/service";
import { reports } from "@/shared/attendance";
import { assignMentor } from "@/server/integration/overview";
import { accountTotals } from "@/server/campus/budget";
import { context } from "@/server/campus/core";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
type RegisterFixture = {
  state: State;
  op: () => Record<string, unknown>;
  apply: (body: Record<string, unknown>) => unknown;
};
export function crossPhase(actor: (role: Role, id?: string) => Actor, register: () => RegisterFixture, graded: () => State, n: number) {
  const hod = actor("hod"),
    s = actor("student", "S1"),
    other = actor("student", "S2"),
    faculty = actor("faculty", "F1"),
    teacher = actor("faculty", "F2"),
    lab = actor("lab"),
    finance = actor("office"),
    mentor = actor("mentor", "M1");
  mentor.account.id = faculty.account.id;
  mentor.account.grants = [faculty.active, mentor.active];
  finance.active.scope = "budget:manage";
  const day = "2026-10-05",
    reason = "Synthetic review",
    approve = {
      decision: "Approve",
      reason
    },
    proof = [{
      name: "proof.txt",
      bytes: "YWJj"
    }];
  function setup(state: State) {
    state.accounts = structuredClone([hod, s, other, mentor, teacher, actor("faculty", "F3"), actor("student", "S3"), actor("faculty", "F4"), lab, finance].map(a => a.account));
    const view = (a: Actor, area: Area, at = n) => build(state, a, at, area, day);
    const send = (a: Actor, area: Area, prefix: string, values: Record<string, string>, at = n, files: Upload[] = []) => {
      const {
        screen
      } = view(a, area, at);
      const command = screen.forms.find(f => f.id.startsWith(prefix))?.id;
      expect(command, "Expected action " + prefix).toBeDefined();
      const next = structuredClone(state);
      update(next, a, at, {
        area,
        command,
        key: crypto.randomUUID(),
        values,
        version: screen.version,
        date: day
      }, files);
      Object.assign(state, next);
      return state.campus!.events.at(-1)!;
    };
    const report = (source: string, a = hod) => preview(state, a, n, blank(source)).report;
    const table = (area: Area, title: string) => view(hod, area).screen.tables.find(t => t.title === title)!.rows;
    return {
      state,
      send,
      view,
      table,
      report
    };
  }
  function results() {
    const f = setup(graded());
    f.send(hod, "exams", "import:", {
      rows: "S1,10\nS2,45",
      attempt: "Regular",
      reason
    });
    for (let i = 0; i < 2; i++) f.send(hod, "exams", "publishResult:", {
      reason
    });
    return f;
  }
  function topic() {
    const f = setup(register().state);
    f.send(teacher, "diary", "topic:", {
      module: "One",
      title: "Practice",
      co: "CO1",
      hours: "2",
      part: "P",
      due: day
    });
    f.send(hod, "diary", "planReview:", approve);
    return f;
  }
  function event(bothPresent = false) {
    const f = setup(register().state);
    f.send(hod, "documents", "letterhead", {
      heading: "Sample",
      signatory: "Head",
      seal: "CSE",
      Participation: "Automatic",
      Achievement: "Manual",
      reason
    });
    const club = f.send(hod, "activities", "club", {
      name: "Robotics",
      description: "Systems",
      lead: "F1"
    });
    f.send(faculty, "activities", "event", {
      type: "Seminar",
      club: club.id,
      title: "Seminar A",
      body: "Synthetic test",
      date: day + "T11:00",
      place: "Hall",
      limit: "4",
      points: "3"
    });
    const a = f.send(s, "activities", "registerEvent:", {
      confirm: "Yes"
    });
    const b = f.send(other, "activities", "registerEvent:", {
      confirm: "Yes"
    });
    const at = n + 7200000;
    f.send(faculty, "activities", "presence:", {
      [a.id]: "Present",
      [b.id]: bothPresent ? "Present" : "Absent"
    }, at);
    f.send(hod, "activities", "issue:", {
      points: "3",
      reason
    }, at);
    const letter = f.state.campus!.events.find(e => e.kind === "issuedLetter")!;
    return {
      ...f,
      at,
      letter
    };
  }
  describe("Leave and attendance reconciliation", () => {
    function absence(policy = "Separately approved adjustment") {
      const reg = register();
      const scheme = reg.state.academics!.entries.find((e) => e.id === "scheme")!;
      scheme.data = { ...scheme.data, adjustment: policy };
      const f = setup(reg.state);
      const { state, send, view } = f;
      reg.apply({ ...reg.op(), marks: { S1: "AA" } });
      const application = send(s, "leave", "apply", {
        type: "Medical", start: day, end: day, reason: "Private note",
      });
      send(hod, "leave", "decide:", approve);
      const request = (periods = "1") => send(teacher, "leave", "credit:", { periods, reason });
      const review = () => record(state, hod, {
        ...reg.op(), action: "approve", ticket: state.attendance!.tickets.at(-1)!.id,
      }, n);
      const summary = () => reports(attendance(state, s, n)).summary[0];
      const cancel = () => send(s, "leave", "cancel:", { reason });
      const revoke = () => send(hod, "leave", "cancelDecision:", approve);
      const screen = (a: Actor) => view(a, "leave").screen;
      const sheet = () => attendance(state, teacher, n).sheets[0];
      return { ...f, request, review, summary, cancel, revoke, screen, sheet, reg, application };
    }
    it("restricts the form to assigned teachers and absent periods and hides confidential details", () => {
      const f = absence();
      expect(JSON.stringify(f.screen(teacher))).not.toMatch(/Private note|Medical/);
      expect(JSON.stringify(f.screen(other))).not.toContain("Attendance by period");
      expect(JSON.stringify(f.screen(faculty))).not.toContain("credit:");
      expect(() => f.request("0,0")).toThrow();
      expect(() => f.request("2")).toThrow();
      f.request();
      expect(f.screen(teacher).forms.some((q) => q.id.startsWith("credit:"))).toBe(false);
      expect(f.summary().credited).toBe(0);
      expect(f.state.attendance!.tickets[0]).toMatchObject({
        leaveId: f.application.id, changes: { S1: "AP" }, before: { S1: "AA" },
      });
      f.review();
      expect(f.summary()).toMatchObject({ actual: "0.00%", percent: "50.00%" });
      expect(JSON.stringify(attendance(f.state, s, n))).not.toContain(f.application.id);
      expect(f.screen(teacher).forms.find((q) => q.id.startsWith("credit:"))!.fields[0].options)
        .toEqual([["0", f.sheet().periods[0]]]);
      expect(absence("Actual only").screen(teacher).forms.some((q) => q.id.startsWith("credit:"))).toBe(false);
    });
    it("closes pending credits on cancellation without creating a register revision", () => {
      const f = absence();
      f.request("0,1");
      f.cancel();
      expect(f.table("leave", "Cancellation review")[0].slice(-2)).toEqual(["0", "1"]);
      f.revoke();
      expect(f.state.attendance!.tickets[0].status).toBe("Superseded");
      expect(() => f.review()).toThrow();
      expect(f.sheet().history).toHaveLength(1);
      expect(f.summary().credited).toBe(0);
    });
    it("retains separate credit, preserves actuals and blocks stale offline changes after withdrawal", () => {
      const f = absence();
      f.reg.apply({ ...f.reg.op(), action: "request", adjustment: true, leaveId: f.application.id });
      expect(f.state.attendance!.tickets[0].leaveId).toBeUndefined();
      f.review();
      f.request();
      f.review();
      expect(f.summary().credited).toBe(2);
      Object.assign(f.state, joinState(splitState(f.state, randomBytes(32))));
      const stale = f.reg.op();
      f.cancel();
      expect(f.table("leave", "Cancellation review")[0].slice(-2)).toEqual(["1", "0"]);
      f.revoke();
      expect(f.sheet().history.at(-2)?.adjusted).toEqual({ S1: "PP" });
      expect(f.sheet().history.at(-1)).toMatchObject({ marks: { S1: "AA" }, adjusted: { S1: "PA" } });
      expect(f.summary()).toMatchObject({ actual: "0.00%", percent: "50.00%", credited: 1 });
      expect(f.state.audit.some((a) => a.action === "attendance-leave-cancellation")).toBe(true);
      expect(() => f.reg.apply(stale)).toThrow(/Conflict/);
    });
    it("requires a fresh impact review after credit approval and retains credit if cancellation is rejected", () => {
      const f = absence();
      f.request("0,1");
      f.cancel();
      const stale = f.screen(hod);
      f.review();
      expect(() => update(f.state, hod, n, {
        area: "leave", date: day, version: stale.version, key: crypto.randomUUID(),
        command: "cancelDecision:" + f.application.id, values: approve,
      })).toThrow(/page changed/);
      f.send(hod, "leave", "cancelDecision:", { decision: "Reject", reason });
      expect(f.summary().credited).toBe(2);
      f.reg.apply(f.reg.op());
      f.cancel();
      f.revoke();
      expect(f.summary()).toMatchObject({ present: 1, credited: 1 });
      expect(f.sheet().history.at(-1)?.leaveCredits).toBeUndefined();
    });
    it("revalidates the application at approval even for an imported pending request", () => {
      const f = absence();
      f.request();
      f.state.campus!.events.find((e) => e.id === f.application.id)!.v.end = "2026-10-04";
      expect(() => f.review()).toThrow(/approved application/);
      expect(f.summary().credited).toBe(0);
    });
  });
  describe("Cross-phase audit", () => {
    it("round trips real cross-phase fixtures through linked records without changing reports", () => {
      const key = randomBytes(32);
      const f = results();
      const offer = f.state.courses!.offers[0];
      const before = f.report("exams/Batch performance").rows;
      const meeting = register();
      meeting.apply(meeting.op());
      for (const state of [f.state, meeting.state, event().state]) {
        const rows = splitState(state,key);
        expect(joinState(rows)).toEqual(JSON.parse(JSON.stringify(state)));
        const damaged = { ...rows };
        delete damaged[Object.keys(rows)[0]];
        expect(() => joinState(damaged)).toThrow();
      }
      const rows = splitState(f.state,key);
      expect(Object.keys(rows).filter(r => r.startsWith("enrollment:")).length).toBeGreaterThanOrEqual(offer.seats.length);
      expect(preview(joinState(rows),hod,n,blank("exams/Batch performance")).report.rows).toEqual(before);
    });
    it("X01 follows a register into mentor progress, guardian notices and scoped reporting", () => {
      const f = register(),
        {
          state,
          send,
          report
        } = setup(f.state);
      const p = state.register!.people.find(p => p.id === "S1")!;
      p.contact = {
        guardian: "Sample",
        guardianPhone: "9999999999"
      };
      assignMentor(state, hod, {
        students: [{
          id: p.id,
          revision: p.revision
        }],
        grant: mentor.active.id,
        reason
      }, n);
      send(hod, "parents", "consent:", {
        phone: "9999999999",
        language: "English",
        Email: "No",
        SMS: "Yes",
        WhatsApp: "No",
        "In-app": "No",
        Push: "No",
        Attendance: "Yes",
        Assessments: "No",
        "University results": "No",
        Leave: "No",
        Announcements: "No",
        reason
      });
      const op = f.op();
      f.apply(op);
      enqueue(state, n);
      f.apply(op);
      enqueue(state, n);
      expect(state.campus!.events.filter(e => e.kind === "message" && e.v.body.startsWith("Absence recorded"))).toHaveLength(1);
      expect(report("progress", mentor).rows[0][2]).toContain("1/2");
      expect(report("attendance", s).rows[0]).toContain("Recorded");
      expect(JSON.stringify(report("progress", mentor))).not.toContain("9999999999");
    });
    it("requires independent review and keeps a GPA-only exception out of placement and promotion", () => {
      const f = results();
      const coord = actor("coordinator","reviewer");
      coord.active.scope = "exams:manage";
      const rules = f.state.academics!.entries.find(e => e.kind === "scheme")!;
      rules.data = {...rules.data, incomplete:"Approved exclusion"};
      const courses = f.state.courses!;
      const subject = structuredClone(courses.subjects[0]);
      subject.id = "additional";
      subject.data.code = "SYN302";
      courses.subjects.push(subject);
      const offer = structuredClone(courses.offers[0]);
      offer.id = "extra";
      offer.subject = subject.id;
      offer.seats = offer.seats.filter(seat=>seat.student === "S2");
      courses.offers.push(offer);
      const transcriptReport = () => f.report("exams/Academic progress",other);
      const can = (a:Actor,prefix:string) => f.view(a,"exams").screen.forms.some(q=>q.id.startsWith(prefix));
      expect(transcriptReport().rows[0][4]).toBe("Incomplete");
      expect(can(other,"excludeGpa:")).toBe(false);
      expect(can(hod,"excludeGpa:")).toBe(false);
      f.send(coord,"exams","excludeGpa:",{reason:"Restricted request details"});
      expect(transcriptReport().rows[0][4]).toBe("Incomplete");
      expect(can(actor("hod","reviewer"),"reviewGpa:")).toBe(false);
      expect(JSON.stringify(f.view(other,"exams").screen)).not.toContain("Restricted request details");
      expect(JSON.stringify(f.view(s,"exams").screen)).not.toContain("SYN302");
      f.send(hod,"exams","reviewGpa:",approve);
      expect(transcriptReport().rows[0][4]).toBe("9.00");
      expect(transcriptReport().rows[0][9]).toBe("SYN302");
      const detail = f.report("exams/CGPA calculation details",other);
      expect(detail.rows.map(row=>row.slice(-2))).toEqual([["4","36"],["0","0"]]);
      expect(detail.rows[1]).toContain("Approved exclusion");
      expect(()=>f.report("exams/CGPA calculation details",faculty)).toThrow();
      expect(transcriptReport().warnings.join()).toContain("approved exclusions");
      expect(transcript(f.view(hod,"exams"),"S2")).toMatchObject({cgpa:"9.00",pending:true});
      expect(f.report("promotion",other).rows[0].at(-1)).toBe("Incomplete");
      f.send(hod,"exams","revokeGpa:",{reason});
      expect(transcriptReport().rows[0][4]).toBe("Incomplete");
      expect(f.state.audit.some(e=>e.action==="exams.revokeGpa")).toBe(true);
    });
    it("rejects GPA exclusions under default rules and supersedes approvals when results arrive",()=>{
      const f = setup(graded());
      const coord = actor("coordinator","examiner");
      coord.active.scope = "exams:manage";
      const can = () => f.view(coord,"exams").screen.forms.some(q=>q.id.startsWith("excludeGpa:"));
      expect(can()).toBe(false);
      const rules = f.state.academics!.entries.find(e => e.kind === "scheme")!;
      rules.data = {...rules.data,incomplete:"Approved exclusion"};
      f.send(coord,"exams","excludeGpa:",{reason});
      f.send(hod,"exams","reviewGpa:",{reason,decision:"Reject"});
      expect(f.table("exams","GPA exclusions")[0]).toContain("Rejected");
      f.send(coord,"exams","excludeGpa:",{reason});
      f.send(hod,"exams","reviewGpa:",approve);
      f.send(hod,"exams","result:",{usn:"S1",see:"10",attempt:"Regular",reason});
      expect(f.table("exams","GPA exclusions")[0]).toContain("Superseded");
      f.send(hod,"exams","withdrawResult:",{reason});
      expect(f.table("exams","GPA exclusions")[0]).toContain("Superseded");
      f.send(hod,"exams","result:",{usn:"S1",see:"10",attempt:"Regular",reason});
      f.send(hod,"exams","publishResult:",{reason});
      expect(f.report("exams/Academic progress",s).rows[0][5]).toBe("SYN301");
      expect(f.report("exams/GPA exclusions",s).rows[0]).toContain("Superseded");
    });
    it("validates examination semesters and keeps an earlier failure visible after clearing it",()=>{
      const f = setup(graded());
      const rules = f.state.academics!.entries.find(e => e.kind === "scheme")!;
      rules.data = {...rules.data,gpaPolicy:earnedGpa};
      const submit = (term:string,attempt:string,see="45") =>
        f.send(hod,"exams","result:",{usn:"S1",see,attempt,term,reason});
      expect(()=>submit("4","Regular")).toThrow();
      submit("3","Regular","10");
      f.send(hod,"exams","publishResult:",{reason});
      f.state.register!.people.find(p=>p.id==="S1")!.data.semester="4";
      expect(()=>submit("4","Revaluation")).toThrow(/Revaluations/);
      submit("4","Supplementary");
      expect(f.report("exams/Academic progress",s).rows).toHaveLength(1);
      f.send(hod,"exams","publishResult:",{reason});
      const rows = f.report("exams/Academic progress",s).rows;
      expect(rows.map(r=>r.slice(2,6))).toEqual([
        ["3","0.00","Unavailable","SYN301"],["4","9.00","9.00","—"]]);
      expect(transcript(f.view(hod,"exams"),"S1")).toMatchObject({cgpa:"9.00",failures:[],pending:false});
    });
    it("clears a backlog across offerings without granting other teachers transcript access",()=>{
      const f = results();
      const course = f.state.courses!.offers[0];
      const repeat = structuredClone(course);
      repeat.id = "later-offering";
      repeat.seats = repeat.seats.filter(s => s.student === "S1");
      repeat.seats[0].backlog = true;
      f.state.courses!.offers.unshift(repeat);
      const events = f.state.campus!.events;
      const pass = events.find(e=>e.kind==="result" && e.v.student==="S2")!;
      const approval = events.find(e=>e.kind==="publishResult" && e.ref===pass.id)!;
      events.push({...pass,id:"second",ref:repeat.id,v:{...pass.v,student:"S1"}},
        {...approval,id:"second-published",ref:"second"});
      const progress = f.report("exams/Academic progress",s).rows[0];
      expect(progress.slice(3,8)).toEqual(["9.00","9.00","—","4","4"]);
      expect(f.report("exams/Backlog history",s).rows.map(row=>row.at(-1))).toEqual(["Cleared"]);
      expect(transcript(f.view(hod,"exams"),"S1")).toMatchObject({cgpa:"9.00",failures:[]});
      expect(f.report("promotion",s).rows[0][9]).toBe("0");
      expect(()=>f.report("exams/CGPA calculation details",faculty)).toThrow();
    });
    it("X02 reconciles a failed attempt and revaluation with annual results and published progress", () => {
      const {
        send,
        report
      } = results();
      const summary = () => report("audits/Annual department comparison").rows.find(r => r[1] === "Academic results")![2];
      expect(summary()).toContain("1 / 2");
      expect(report("exams/Backlog history", s).rows[0].at(-1)).toBe("Active");
      send(hod, "exams", "result:", {
        usn: "S1",
        see: "45",
        attempt: "Revaluation",
        reason
      });
      expect(summary()).toContain("1 / 2");
      send(hod, "exams", "publishResult:", {
        reason
      });
      expect(summary()).toContain("2 / 2");
      expect(report("exams/Backlog history", s).rows[0].at(-1)).toBe("Cleared");
      expect(report("exams/Academic progress", s).rows[0][3]).toBe("9.00");
    });
    it("X03 carries actual attendance into award eligibility, verification and event reports", () => {
      const {
        state,
        at,
        letter,
        send,
        view
      } = event();
      expect(state.campus!.events.filter(e => e.kind === "issuedLetter")).toHaveLength(1);
      expect(verification(state, letter.v.id)?.status).toBe("Valid sample");
      expect(preview(state, hod, at, blank("activities/Event reports")).report.rows[0].slice(1, 3)).toEqual(["2", "1"]);
      expect(view(other, "documents", at).downloads.size).toBe(0);
      send(hod, "documents", "revokeLetter:", {
        reason
      }, at);
      expect(verification(state, letter.v.id)?.status).toBe("Revoked");
      expect(view(s, "documents", at).downloads.size).toBe(0);
    });
    it("X04 CALC-BUD-01 reconciles approved invoices to the ledger and annual report", () => {
      const {
        state,
        report,
        send
      } = setup(register().state);
      const year = send(hod, "budget", "fiscal", {
        year: "2026",
        amount: "10000",
        reason
      });
      const allocation = send(hod, "budget", "allocateBudget:" + year.id, {
        amount: "10000",
        category: "Computers",
        reason
      });
      const vendor = send(finance, "budget", "supplier", {
        name: "Supplier",
        reference: "V1",
        contact: "Test contact"
      });
      for (const amount of ["2300", "1700"]) {
        send(finance, "budget", "purchase:", {
          amount,
          vendor: vendor.id,
          type: "Laboratory",
          item: "Disk " + amount,
          reason
        }, n, proof);
        send(hod, "budget", "purchaseReview:", approve);
        send(finance, "budget", "purchaseOrder:", {
          number: "PO" + amount,
          date: day
        });
        send(finance, "budget", "invoice:", {
          amount,
          number: "I" + amount,
          date: day
        }, n, proof);
        send(hod, "budget", "invoiceReview:", approve);
      }
      expect(accountTotals(context(state, hod, n, "budget", day), allocation)).toEqual({
        spent: 400000,
        reserved: 0,
        available: 600000
      });
      expect(report("audits/Annual department comparison").rows.find(r => r[1] === "Budget utilization")![2]).toContain("4000.00");
      expect(() => report("budget/Yearly budget", s)).toThrow();
    });
    it("X05 CALC-INV-01 prevents over-issue and reconciles the lab report", () => {
      const {
        send,
        report
      } = setup(register().state);
      send(hod, "inventory", "lab", {
        code: "LAB1",
        name: "Systems",
        capacity: "40",
        staff: "lab"
      });
      send(lab, "inventory", "stock:", {
        code: "T1",
        name: "Toner",
        minimum: "1",
        quantity: "12"
      });
      const movement = (type: string, quantity: string) => send(lab, "inventory", "stockMovement:", {
        type,
        quantity,
        reason
      });
      movement("Consume", "4");
      movement("Receive", "1");
      expect(() => movement("Consume", "10")).toThrow(/stock/i);
      expect(report("inventory/Consumables", lab).rows[0][3]).toBe("9");
    });
    it("X06 CALC-SYL-01 uses approved hours for the course file and progress summary", () => {
      const f = topic(),
        offer = f.state.courses!.offers[0].id;
      const t = f.state.campus!.events.find(e => e.kind === "topic" && e.ref === offer)!;
      // Isolate rollup arithmetic with a synthetic verified 12-hour total.
      t.v.hours = "20";
      f.state.campus!.events.push({
        ...t,
        id: crypto.randomUUID(),
        kind: "diary",
        ref: t.id,
        v: {
          hours: "12",
          notes: "Test",
          slot: "Test"
        }
      });
      expect(f.report("diary/Syllabus progress").rows[0].slice(1)).toEqual(["20.00", "12.00", "8.00", "60.0%"]);
      expect(f.table("audits", "Lesson coverage")[0].slice(-2)).toEqual(["20", "12.00"]);
    });
    it("X07 CALC-ATT-05 excludes cancelled sessions and keeps approved leave separate", () => {
      const f = register(),
        {
          state,
          send
        } = setup(f.state);
      send(s, "leave", "apply", {
        type: "Leave",
        start: day,
        end: day,
        reason
      });
      send(hod, "leave", "decide:", approve);
      f.apply(f.op());
      const v = attendance(state, s, n),
        sheet = v.sheets.find(t => t.history.length)!;
      const second = structuredClone(sheet);
      second.history[0].marks.S1 = "PP";
      const cancelled = structuredClone(second);
      cancelled.kind = "Cancelled";
      const r = reports({
        ...v,
        sheets: [sheet, second, cancelled]
      }).summary[0];
      expect(r).toMatchObject({
        total: 4,
        present: 3,
        credited: 3,
        actual: "75.00%"
      });
    });
    it("X08 checks all eight role catalogues against their source permissions", () => {
      const {
        state
      } = setup(register().state);
      for (const a of [hod, actor("admin"), actor("coordinator"), s, teacher, mentor, lab, finance]) {
        for (const source of sources(a)) {
          const result = preview(state, a, n, blank(source.id));
          expect(result.report.rows.every(r => r.length === result.report.columns.length)).toBe(true);
          expect(JSON.stringify(result.report)).not.toContain("restricted");
          if (a.active.role === "admin") expect(["overview", "tasks"]).toContain(source.id);
          if (a.active.role === "student") expect(JSON.stringify(result.report)).not.toContain("S2");
          expect(source.id).not.toMatch(/counselling|identified survey|grievance/i);
        }
      }
    });
    it("X10 links a conducted lab to the teaching diary, course file and report", () => {
      const f = register(),
        {
          state,
          send,
          view,
          table,
          report
        } = setup(f.state);
      send(teacher, "diary", "topic:", {
        module: "Two",
        title: "Methods",
        co: "CO1",
        hours: "2",
        part: "P",
        due: day
      });
      send(hod, "diary", "planReview:", approve);
      f.apply(f.op());
      const slot = view(teacher, "diary").screen.forms.find(t => t.id.startsWith("diary:"))!.fields[0].options![0][0];
      send(teacher, "diary", "diary:", {
        slot,
        hours: "1.2",
        notes: "Practice session"
      });
      expect(state.campus!.events.some(e => e.kind === "diary")).toBe(true);
      expect(report("diary/Syllabus progress").rows[0].at(-1)).toBe("60.0%");
      expect(table("audits", "Lesson coverage")[0].at(-1)).toBe("1.20");
    });
    it("X09 restores a post-publication snapshot and processes its next scheduled run once", () => {
      const {
        state
      } = results();
      const spec = {
        ...blank("exams/Batch performance"),
        title: "Batch summary"
      };
      const ref = preview(state, hod, n, spec).report.reference;
      change(state, hod, n, {
        action: "save",
        spec,
        reference: ref
      });
      const page = home(state, hod, n);
      change(state, hod, n, {
        action: "schedule",
        template: page.templates[0].id,
        recipient: page.identity,
        format: "xlsx",
        start: day,
        cadence: "Daily"
      });
      const dir = mkdtempSync(join(tmpdir(), "siet-audit-"));
      try {
        mkdirSync(join(dir, "data/private"), {
          recursive: true
        });
        const bytes = Buffer.from(JSON.stringify(state));
        writeFileSync(join(dir, "data/private/identity-v2.json"), bytes);
        const run = (...args: string[]) => execFileSync(process.execPath, [resolve("scripts/snapshot.mjs"), ...args], {
          cwd: dir,
          env
        });
        const env = {
          ...process.env,
          SIET_BACKUP_PASSPHRASE: randomBytes(32).toString("hex")
        };
        run("backup", "sample.bin");
        run("restore", "sample.bin", "restored");
        const actual = readFileSync(join(dir, "restored/identity-v2.json"));
        expect(actual.equals(bytes)).toBe(true);
        const recovered = JSON.parse(actual.toString()) as State;
        tick(recovered, n + 86400000);
        tick(recovered, n + 86400001);
        expect(home(recovered, hod, n + 86400001).runs).toHaveLength(2);
        expect(preview(recovered, hod, n, spec).report.reference).toBe(ref);
      } finally {
        rmSync(dir, {
          recursive: true,
          force: true
        });
      }
    }, 20000);
  });
  describe("Release regressions", () => {
    it("R01 approved revised hours must match the compiled course file", () => {
      const f = topic();
      f.send(teacher, "diary", "revise:", {
        hours: "4",
        due: day,
        reason
      });
      f.send(hod, "diary", "revisionReview:", approve);
      expect(f.table("diary", "Lesson plan")[0][4]).toBe("4");
      expect(f.table("audits", "Lesson coverage")[0][4]).toBe("4");
    });
    it("R01 keeps the last approval through pending, rejected and later revisions", () => {
      const f = topic();
      const revise = (hours: string) =>
        f.send(teacher, "diary", "revise:", { hours, due: day, reason });
      const checkHours = (hours: string) => {
        expect(f.table("diary", "Lesson plan")[0][4]).toBe(hours);
        expect(f.table("audits", "Lesson coverage")[0][4]).toBe(hours);
        expect(f.report("diary/Syllabus progress").rows[0][1]).toBe(hours + ".00");
      };
      revise("4");
      checkHours("2");
      f.send(hod, "diary", "revisionReview:", approve);
      revise("7");
      checkHours("4");
      f.send(hod, "diary", "revisionReview:", { decision: "Reject", reason });
      checkHours("4");
      revise("5");
      f.send(hod, "diary", "revisionReview:", approve);
      checkHours("5");
      expect(f.table("diary", "Plan revision history")).toHaveLength(3);
    });
    it("R02 graduation must preserve historical batch counts", () => {
      const f = results();
      const count = () => f.report("exams/Batch performance").rows[0][1];
      expect(count()).toBe("2");
      const p = f.state.register!.people.find(p => p.id === "S1")!;
      p.data.semester = "8";
      p.data.status = "graduated";
      f.state.accounts.find(a => a.id === p.owner)!.disabled = true;
      expect(f.report("audits/Annual department comparison").rows.find(r => r[1] === "Academic results")![2]).toContain("1 / 2");
      expect(count()).toBe("2");
    });
    it("R02 preserves published revaluations and lab totals without restoring entry rights", () => {
      const f = results();
      const batch = () => f.table("exams", "Batch performance")[0].slice(1);
      const labTotals = () => f.table("exams", "Faculty subject performance")
        .find(row => row[3] === "G1")!.slice(4, 8);
      const scoped = f.view(teacher, "exams").screen.tables
        .find(t => t.title === "Batch performance")!;
      expect(scoped.rows[0].slice(1, 5)).toEqual(["1", "0", "1", "0"]);
      f.send(hod, "exams", "result:", {
        usn: "S1", see: "45", attempt: "Revaluation", reason
      });
      expect(batch()).toEqual(["2", "1", "1", "0", "50.00"]);
      f.send(hod, "exams", "publishResult:", { reason });
      const person = f.state.register!.people.find(p => p.id === "S1")!;
      person.data.status = "discontinued";
      expect(batch()).toEqual(["2", "2", "0", "0", "100.00"]);
      expect(labTotals()).toEqual(["1", "1", "1", "0"]);
      expect(() => f.send(hod, "exams", "import:", {
        rows: "S1,20", attempt: "Revaluation", reason
      })).toThrow(/out-of-scope/);
      expect(f.view(other, "exams").screen.tables.some(t => t.title === "Batch performance")).toBe(false);
      f.state.register!.people.find(p => p.id === "S2")!.data.status = "graduated";
      expect(batch()).toEqual(["2", "2", "0", "0", "100.00"]);
      expect(f.view(hod, "exams").screen.forms.some(t => t.id.startsWith("result:"))).toBe(false);
    });
    it("R03 revoked participation documents should not remain available as activity certificates", () => {
      const {
        send,
        view,
        letter,
        at,
        state
      } = event();
      send(hod, "documents", "revokeLetter:", {
        reason
      }, at);
      expect(verification(state, letter.v.id)?.status).toBe("Revoked");
      expect([...view(s, "activities", at).downloads.values()].filter(t => t.name.startsWith("participation-"))).toHaveLength(0);
    });
    it("R03 invalidates the existing link only for the revoked registration and keeps points", () => {
      const f = event(true);
      const activity = (a: Actor) => f.view(a, "activities", f.at);
      const id = [...activity(s).downloads.keys()][0];
      const otherId = [...activity(other).downloads.keys()][0];
      expect(activity(s).downloads.get(id)?.name).toMatch(/^participation-/);
      expect(otherId).toBeTruthy();
      expect(otherId).not.toBe(id);
      const letters = f.state.campus!.events.filter(e => e.kind === "issuedLetter");
      const revoked = letters.find(e => e.v.holder === "S1")!;
      f.send(hod, "documents", "revokeLetter:" + revoked.id, { reason }, f.at);
      for (const viewer of [s, hod, faculty]) {
        expect(activity(viewer).downloads.has(id)).toBe(false);
      }
      expect(activity(other).downloads.has(otherId)).toBe(true);
      expect(verification(f.state, letters.find(e => e.v.holder === "S2")!.v.id)?.status).toBe("Valid sample");
      const tables = activity(s).screen.tables;
      expect(tables.find(t => t.title === "Participation")!.rows[0].slice(-2)).toEqual(["3", "Revoked"]);
      expect(tables.find(t => t.title === "Verified activity points")!.rows[0][1]).toBe("3");
    });
  });
}
