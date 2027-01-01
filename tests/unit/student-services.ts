import { assessments, changeAssessment } from "@/server/assessments/service";
import { describe, it, expect } from "vitest";
import { build, update } from "@/server/campus/service";
import { projectScore } from "@/server/campus/project-marks";
import { preview } from "@/server/reports/sources";
import { blank } from "@/shared/reports";
import { track } from "@/server/campus/grievances";
import { overview } from "@/server/integration/overview";
import type { Actor } from "@/server/records/register";
import type { State } from "@/server/auth/policy";
import type { Role } from "@/server/auth/domain";
import type { Area, Upload } from "@/shared/campus";

export function studentServices(
  fixture: () => State,
  actor: (role: Role, id?: string) => Actor,
  now: number,
) {
  const day = "2026-10-01",
    future = "2026-10-02T15:00",
    later = now + 2 * 86400000,
    reason = "Approved for testing";
  const file = { name: "proof.txt", bytes: "YWJj" };
  const hod = actor("hod"),
    f = actor("faculty", "F1"),
    panel = actor("faculty", "F2"),
    outside = actor("faculty", "F4"),
    s = actor("student", "S1"),
    other = actor("student", "S2"),
    stranger = actor("student", "S3");
  function scope(id: string) {
    const a = actor("coordinator", id);
    a.active.scope = id;
    return a;
  }
  const jobs = scope("placements:manage"),
    reviewer = scope("grievances:academic"),
    escalation = scope("grievances:escalate");
  function setup() {
    const state = fixture();
    state.accounts = structuredClone(
      [
        hod,
        f,
        panel,
        outside,
        s,
        other,
        stranger,
        reviewer,
        escalation,
        jobs,
      ].map((a) => a.account),
    );
    const view = (a: Actor, area: Area, n = now) =>
      build(state, a, n, area, day);
    const text = (a: Actor, area: Area, n = now) =>
      JSON.stringify(view(a, area, n).screen);
    const send = (
      a: Actor,
      area: Area,
      prefix: string,
      values: Record<string, string>,
      n = now,
      files: Upload[] = [],
    ) => {
      const x = view(a, area, n),
        command = x.screen.forms.find((z) => z.id.startsWith(prefix))?.id;
      expect(command, "Action missing " + prefix).toBeTruthy();
      const next = structuredClone(state);
      update(
        next,
        a,
        n,
        {
          area,
          date: day,
          command,
          values,
          version: x.screen.version,
          key: crypto.randomUUID(),
        },
        files,
      );
      Object.assign(state, next);
      return state.campus!.events.at(-1)!;
    };
    return { state, send, text, view };
  }
  describe("Student services access and handover", () => {
    it("denies administrative, foreign and unscoped access", () => {
      const { view } = setup();
      for (const a of [
        actor("admin"),
        actor("office"),
        f,
        scope("placements:read"),
      ])
        expect(() => view(a, "careers")).toThrow();
      const foreign = actor("student", "S1");
      foreign.active.department = { id: "other", name: "Other", code: "OT" };
      expect(() => view(foreign, "activities")).toThrow();
      expect(() => view(jobs, "mentoring")).toThrow();
    });
    it("balances groups and never exposes notes to HOD, students or successor mentors", () => {
      const { state, send, text } = setup();
      function mentor(id: string) {
        const m = actor("mentor", "mentor" + id);
        m.account = state.accounts.find((t) => t.id === id)!;
        m.account.grants.push(m.active);
        return m;
      }
      const m = mentor("F1"),
        n = mentor("F2");
      send(hod, "mentoring", "balance", { reason });
      expect(text(m, "mentoring")).toContain("S1 ·");
      expect(text(m, "mentoring")).not.toContain("S2 ·");
      send(m, "mentoring", "counsel:S1", { note: "Restricted note" });
      send(m, "mentoring", "plan:S1", { goal: "Practice queues", due: day });
      expect(text(s, "mentoring")).toContain("Practice queues");
      expect(text(m, "mentoring")).toContain("Restricted note");
      for (const user of [s, hod, n])
        expect(text(user, "mentoring")).not.toContain("Restricted note");
      expect(JSON.stringify(overview(state, m, now))).not.toContain(
        "Restricted note",
      );
      send(s, "mentoring", "requestMeeting", { date: future, topic: "Review" });
      send(m, "mentoring", "appointment:", { decision: "Approve" });
      send(m, "mentoring", "summary:", { outcome: "Agreed follow-up" }, later);
      expect(text(s, "mentoring", later)).toContain("Agreed follow-up");
      state.register!.people[0].data.mentor = "F2";
      state.register!.mentoring!.push({
        student: "S1",
        grant: n.active.id,
        by: "hod",
        at: later,
        reason,
      });
      expect(text(m, "mentoring", later)).not.toContain("Restricted note");
      expect(text(n, "mentoring", later)).not.toContain("Restricted note");
    });
    const complaint = {
      category: "Academic",
      description: "Private description",
      priority: "Urgent",
    };
    it("isolates anonymous tracking credentials, including logs, and permits private follow-up", () => {
      const { state, send, text, view } = setup(),
        token = "ab".repeat(32);
      const ticket = send(s, "grievances", "anonymous", {
        ...complaint,
        token,
      });
      expect(ticket.by + ticket.person).toBe("");
      expect(JSON.stringify(state.campus)).not.toContain(token);
      expect(state.audit.at(-1)!.actor).toBe("anonymous");
      for (const a of [hod, other, s])
        expect(text(a, "grievances")).not.toContain("Private description");
      expect(text(reviewer, "grievances")).not.toContain("S1 ·");
      send(reviewer, "grievances", "respond:", {
        priority: "Normal",
        status: "Resolved",
        reply: "Private response",
      });
      const ctx = view(s, "grievances");
      expect(() => track(ctx, "bad")).toThrow();
      track(ctx, token);
      expect(JSON.stringify(ctx.screen)).toContain("Private response");
      send(s, "grievances", "anonymousReply", {
        token,
        action: "Reopen",
        rating: "3",
        reason,
      });
      send(reviewer, "grievances", "reopenDecision:", {
        decision: "Approve",
        reason,
      });
      expect(text(reviewer, "grievances")).toContain("Reopened");
    });
    it("routes on due date and restricts evidence to owner and assigned handler", () => {
      const { send, text, view } = setup();
      send(s, "grievances", "identified", complaint, now, [file]);
      expect(view(reviewer, "grievances").downloads.size).toBe(1);
      expect(view(other, "grievances").downloads.size).toBe(0);
      expect(view(reviewer, "grievances", later).downloads.size).toBe(0);
      expect(text(escalation, "grievances", later)).toContain("Escalated");
    });
    it("prevents duplicate votes and suppresses small groups", () => {
      const { state, send, text } = setup();
      const original = send(hod, "grievances", "survey", {
        type: "Department",
        question: "Useful?",
        until: day,
      });
      delete original.v.items; // Historical forms only stored the question.
      send(s, "grievances", "vote:", { rating: "4" });
      expect(state.campus!.ratings?.[original.id]).toEqual({ count: 1, sum: 4 });
      expect(text(s, "grievances")).not.toContain("Useful?");
      expect(text(hod, "grievances", later)).toContain("Withheld");
    });
    function prepareProject() {
      const { state, send, text, view } = setup();
      const c = assessments(state, hod, now).courses[0];
      changeAssessment(
        state,
        hod,
        {
          course: c.id,
          action: "configure",
          base: c.base,
          components: ["L", "L", "P"].map((part, i) => ({
            part,
            kind: i ? "Internal test" : "Project",
            name: "Test " + i,
            due: "2026-10-05",
            max: "50",
          })),
        },
        now,
      );
      const proposal = {
        type: "Mini",
        title: "Project Alpha",
        domain: "Systems",
        abstract: "Build a queue",
        members: "S2",
      };
      expect(() =>
        send(s, "projects", "project:", { ...proposal, members: "S3" }),
      ).toThrow();
      send(s, "projects", "project:", proposal);
      expect(text(hod, "projects")).not.toContain("Assign guide");
      send(other, "projects", "joinTeam:", { decision: "Accept" });
      send(hod, "projects", "guide:", { guide: "F1", reason });
      send(f, "projects", "proposalDecision:", { decision: "Approve", reason });
      send(
        s,
        "projects",
        "progress:",
        { kind: "Report", body: "Private report" },
        now,
        [file],
      );
      expect(view(other, "projects").downloads.size).toBe(1);
      expect(view(outside, "projects").downloads.size).toBe(0);
      expect(text(stranger, "projects")).not.toContain("Project Alpha");
      send(hod, "projects", "review:", {
        date: future,
        panel: "F2",
        rubric: "Accuracy",
        max: "20",
      });
      expect(text(panel, "projects")).not.toContain("Publish review");
      send(
        panel,
        "projects",
        "reviewMark:",
        { score: "16", body: "Good" },
        later,
      );
      expect(overview(state, hod, later).tasks).toContainEqual({
        label:"Project scores awaiting approval", count:1, path:"/app/campus?area=projects"
      });
      const approval = send(hod, "projects", "projectApproval:", { reason, index: "0" }, later);
      const edit = (who: Actor, action: string, fields: object) => {
        const course = assessments(state, who, later).courses[0];
        changeAssessment(state, who, {
          action, index: 0, course: course.id, base: course.base, reason, ...fields,
        }, later);
      };
      const tasks = (who: Actor) => overview(state, who, later).tasks.map(t => t.label);
      const form = () => view(f, "projects", later).screen.forms.find(t => t.id.startsWith("projectSync:"));
      return { state, send, text, view, form, edit, tasks, approval };
    }
    it("rounds scaled project marks once and respects fractional ceilings", () => {
      expect(projectScore([{score:"1.005", max:"10"}], "10")).toBe("1.01");
      expect(projectScore([{score:"1", max:"3"}, {score:"2", max:"7"}], "50")).toBe("15.48");
      expect(projectScore([{score:"1", max:"1"}], "2.9999")).toBe("2.9999");
      expect(projectScore([{score:"0", max:"12"}], "50")).toBe("0.00");
      expect(() => projectScore([{score:"2", max:"1"}], "50")).toThrow();
      expect(() => projectScore([{score:"0", max:"0"}], "50")).toThrow();
    });
    it("blocks a whole team for a draft and rejects stale transfers even after discard", () => {
      const {state,view,form,edit,tasks} = prepareProject();
      const screen = view(f, "projects", later).screen;
      const command = form()!.id;
      expect(tasks(f)).toContain("Project marks ready for IA");
      edit(f, "draft", {entries:{S2:{value:"12",attempt:"Regular"}}});
      expect(form()).toBeUndefined();
      expect(tasks(f)).toContain("Project IA checks");
      expect(tasks(panel)).not.toContain("Project IA checks");
      expect(JSON.stringify(view(s, "projects", later).screen)).not.toContain("Draft in IA");
      edit(f, "discard", {student:"S2"});
      expect(form()).toBeDefined();
      expect(() => update(state,f,later,{area:"projects",date:day,command,values:{reason},
        key:crypto.randomUUID(),version:screen.version})).toThrow(/changed/);
      expect(state.assessments![Object.keys(state.assessments!)[0]].components[0].rows.S1?.history ?? []).toEqual([]);
    });
    it("keeps an unresolved correction on an empty cell from being superseded by a team transfer", () => {
      const {edit,form,tasks,text} = prepareProject();
      edit(f,"request",{student:"S2",proposed:{value:"39",attempt:"Regular"}});
      expect(form()).toBeUndefined();
      expect(tasks(hod)).toContain("Project IA checks");
      expect(text(hod,"projects",later)).toContain("Correction pending");
      expect(text(s,"projects",later)).not.toContain("Correction pending");
    });
    it("preserves project approval and shows a later individual IA correction only to authorized roles", () => {
      const {state,send,edit,tasks,form,approval} = prepareProject();
      send(f, "projects", "projectSync:", {reason}, later);
      const report = (who: Actor) => preview(state,who,later,blank("projects/Project IA reconciliation")).report.rows;
      expect(tasks(f)).not.toContain("Project marks ready for IA");
      expect(report(hod)).toHaveLength(2);
      expect(report(s)).toHaveLength(1);
      expect(report(panel)).toHaveLength(0);
      expect(report(stranger)).toHaveLength(0);
      expect(() => report(scope("projects:manage"))).toThrow();
      edit(other,"request",{student:"S2",proposed:{value:"39",attempt:"Regular"}});
      const request = assessments(state,hod,later).courses[0].components[0].requests[0].id;
      edit(hod,"approve",{request});
      expect(form()).toBeUndefined();
      expect(tasks(hod)).toContain("Project IA checks");
      expect(tasks(f)).toContain("Project IA checks");
      expect(report(other)[0].slice(3)).toEqual(["40.00","50","39","Open","IA differs"]);
      expect(report(s)[0].slice(3)).toEqual(["40.00","50","40.00","Open","Matches approval"]);
      expect(approval.v.score).toBe("40.00");
    });
    it("requires team consent and guide approval, restricts documents, then records a panel score", () => {
      const {state,send,text} = prepareProject();
      expect(text(s, "projects", later)).toContain("40.00/50");
      send(f, "projects", "projectSync:", { reason }, later);
      const rows = assessments(state, f, later).courses[0].components[0].rows;
      for (const id of ["S1", "S2"])
        expect(rows[id].history.at(-1)?.value).toBe("40.00");
    });
    it("requires consent, checks eligibility, counts multiple offers once per student and keeps resumes private", () => {
      const { send, text, view } = setup();
      send(
        s,
        "careers",
        "profile",
        { skills: "Secret skill", interests: "Systems", share: "Yes" },
        now,
        [file],
      );
      expect(view(hod, "careers").downloads.size).toBe(0);
      expect(view(jobs, "careers").downloads.size).toBe(1);
      expect(text(other, "careers")).not.toContain("Secret skill");
      const company = send(jobs, "careers", "company", {
        name: "TestCo",
        url: "https://example.invalid",
      });
      const job = {
        company: company.id,
        type: "Job",
        role: "Designer",
        body: "Test",
        semester: "3",
        cgpa: "8",
        close: future,
        drive: "2026-10-03T15:00",
        venue: "Room",
      };
      send(jobs, "careers", "opening", job);
      expect(text(s, "careers")).not.toContain("Designer");
      send(jobs, "careers", "opening", {
        ...job,
        role: "Developer",
        cgpa: "0",
      });
      send(s, "careers", "applyJob:", { confirm: "Confirm" });
      for (const details of ["First", "Second"]) {
        send(s, "careers", "offer:", { date: day, details }, now, [file]);
        send(jobs, "careers", "offerReview:", { decision: "Approve", reason });
      }
      expect(
        view(hod, "careers")
          .screen.tables.find((t) => t.title === "Batch outcomes")!
          .rows[0].slice(2, 4),
      ).toEqual(["1", "2"]);
      send(s, "careers", "profile", {
        skills: "Private skill",
        interests: "Systems",
        share: "No",
      });
      expect(text(jobs, "careers")).not.toContain("Private skill");
    });
    it("requires approval, end date and accepted evidence for internship evaluation", () => {
      const { send, text } = setup();
      send(
        s,
        "careers",
        "internship",
        { org: "Lab", role: "Intern", start: day, end: "2026-10-02" },
        now,
        [file],
      );
      send(hod, "careers", "internDecision:", { decision: "Approve", reason });
      const update = { kind: "Certificate", notes: "Completed" };
      expect(() =>
        send(s, "careers", "internWork:", update, now, [file]),
      ).toThrow();
      send(s, "careers", "internWork:", update, later, [file]);
      send(
        jobs,
        "careers",
        "internEvaluation:",
        { score: "87", feedback: "Verified" },
        later,
      );
      expect(text(s, "careers", later)).toContain("87");
    });
    it("issues participation only for recorded attendance, keeps points and activity evidence scoped", () => {
      const { send, text, view } = setup();
      send(
        s,
        "activities",
        "achievement",
        { category: "Patent", title: "Proof", date: day, body: "Evidence" },
        now,
        [file],
      );
      expect(view(outside, "activities").downloads.size).toBe(0);
      send(f, "activities", "verifyAchievement:", {
        decision: "Approve",
        points: "5",
        reason,
      });
      const club = send(hod, "activities", "club", {
        name: "Robotics",
        description: "Systems",
        lead: "F1",
      });
      send(s, "activities", "member:", { accept: "Accept" });
      send(f, "activities", "event", {
        type: "Seminar",
        club: club.id,
        title: "Robotics day",
        body: "Test",
        date: future,
        place: "Hall",
        limit: "2",
        points: "3",
      });
      const a = send(s, "activities", "registerEvent:", { confirm: "Yes" }),
        b = send(other, "activities", "registerEvent:", { confirm: "Yes" });
      send(
        f,
        "activities",
        "presence:",
        { [a.id]: "Present", [b.id]: "Absent" },
        later,
      );
      send(hod, "activities", "issue:", { points: "3", reason }, later);
      expect(text(other, "activities", later)).not.toContain("participation-");
      expect(text(s, "activities", later)).toContain("participation-");
      expect(
        view(s, "activities", later).screen.tables.find(
          (t) => t.title === "Verified activity points",
        )!.rows[0][1],
      ).toBe("8");
    });
  });
}
