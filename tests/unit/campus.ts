import { it, expect, describe } from "vitest";
import { build, update } from "@/server/campus/service";
import { grade, gpa } from "@/server/campus/exams";
import { similarity } from "@/server/campus/learning";
import { attachments } from "@/server/campus/files";
import { enqueue, processDeliveries } from "@/server/campus/parents";
import type { Actor } from "@/server/records/register";
import type { State } from "@/server/auth/policy";
import type { Area } from "@/shared/campus";
import type { Role } from "@/server/auth/domain";
import { sample } from "@/shared/courses";
import { example } from "@/shared/academics";

export function campusCases(
  fixture: () => { state: State; recordAttendance: () => void; id: string },
  actor: (role: Role, id?: string) => Actor,
  now: number,
  periodTime: number,
) {
  const hod = actor("hod"),
    f = actor("faculty", "F1"),
    lab = actor("faculty", "F2"),
    sub = actor("faculty", "F4"),
    student = actor("student", "S1"),
    other = actor("student", "S2");
  const reason = "Verified demo",
    day = "2026-10-05";
  function setup() {
    const t = fixture();
    const view = (a: Actor, area: Area, n = now) =>
      build(t.state, a, n, area, day);
    const send = (
      a: Actor,
      area: Area,
      prefix: string,
      values: Record<string, string>,
      n = now,
    ) => {
      const x = view(a, area, n),
        command = x.screen.forms.find((z) => z.id.startsWith(prefix))?.id;
      expect(command, "missing action " + prefix).toBeTruthy();
      const b = {
        key: crypto.randomUUID(),
        command,
        values,
        date: day,
        version: x.screen.version,
        area,
      };
      const next = structuredClone(t.state);
      update(next, a, n, b);
      Object.assign(t.state, next);
      return b;
    };
    return {
      ...t,
      view,
      send,
      text: (a: Actor, area: Area, n = now) =>
        JSON.stringify(view(a, area, n).screen),
    };
  }
  describe("P2 academic services", () => {
    it("limits a class teacher to mentor-verified requests and hides medical details", () => {
      const { state, send, text } = setup();
      const mentor = actor("mentor", "M1");
      mentor.account = { ...sub.account, grants: [sub.active, mentor.active] };
      state.accounts.push(mentor.account);
      state.register!.people[0].data.mentor = "F4";
      state.register!.mentoring = [
        { student: "S1", grant: "M1", at: now, by: "hod", reason },
      ];
      send(hod, "leave", "classDelegate:", {
        teacher: "F1",
        days: "1",
        until: day,
        reason,
      });
      send(student, "leave", "apply", {
        type: "Medical",
        start: day,
        end: day,
        reason: "Medical certificate private",
      });
      expect(text(f, "leave")).not.toContain("Decide verified application");
      send(mentor, "leave", "verify:", { reason });
      expect(text(f, "leave")).toContain("Decide verified application");
      expect(text(f, "leave")).not.toContain("Medical certificate private");
      expect(text(lab, "leave")).not.toContain("Decide verified application");
      send(f, "leave", "decide:", { decision: "Approve", reason });
      expect(text(student, "leave")).toContain("Approve");
    });
    it("keeps a rejected lesson revision from changing approved hours", () => {
      const { send, text } = setup();
      send(lab, "diary", "topic:", {
        module: "One",
        title: "Trees",
        co: "CO1",
        hours: "2",
        part: "P",
        due: day,
      });
      send(hod, "diary", "planReview:", { decision: "Approve", reason });
      send(lab, "diary", "revise:", { hours: "3", due: day, reason });
      send(hod, "diary", "revisionReview:", { decision: "Reject", reason });
      expect(text(student, "diary")).toContain("2.00");
      expect(text(student, "diary")).not.toContain("3.00");
      send(lab, "diary", "revise:", { hours: "3", due: day, reason });
      send(hod, "diary", "revisionReview:", { decision: "Approve", reason });
      expect(text(student, "diary")).toContain("3.00");
    });
    it("computes credit averages without rounding the term subtotals", () => {
      const rows = [
        { credits: "3", points: "8" },
        { credits: "4", points: "9" },
        { credits: "2", points: "7" },
      ];
      expect(gpa(rows, example.scheme)).toBe("8.22");
      expect(
        gpa([...rows, { credits: "8", points: "8.625" }], example.scheme),
      ).toBe("8.41");
      expect(gpa([...rows, undefined], example.scheme)).toBe("Incomplete");
      expect(grade(sample, example.scheme.bands, "40", "45").grade).toBe("A");
      expect(grade(sample, example.scheme.bands, "45", "19").outcome).toBe(
        "Fail",
      );
      expect(() => grade(sample, example.scheme.bands, "40", "51")).toThrow();
    });
    it("rejects unrelated roles, foreign departments and expired grants", () => {
      const { view } = setup();
      for (const a of [
        actor("admin"),
        actor("office"),
        actor("lab"),
        actor("coordinator"),
        actor("mentor"),
      ])
        expect(() => view(a, "exams")).toThrow();
      const temp = actor("hod");
      temp.active.expires = now;
      expect(() => view(temp, "leave")).toThrow();
      temp.active.department = { id: "other", name: "Other", code: "OTHER" };
      delete temp.active.expires;
      expect(() => view(temp, "exams")).toThrow();
    });
    it("deduplicates retries and refuses altered payloads and stale decisions", () => {
      const { send, state, view } = setup();
      const b = send(student, "leave", "apply", {
        type: "On duty",
        start: day,
        end: day,
        reason,
      });
      update(state, student, now, b);
      expect(state.campus?.events).toHaveLength(1);
      expect(() => update(state, student, now, { ...b, values: {} })).toThrow();
      const prior = view(hod, "leave").screen;
      send(hod, "leave", "decide:", { decision: "Approve", reason });
      expect(() =>
        update(state, hod, now, {
          key: crypto.randomUUID(),
          command: prior.forms.find((f) => f.id.startsWith("decide:"))?.id,
          date: day,
          area: "leave",
          version: prior.version,
          values: { decision: "Reject", reason },
        }),
      ).toThrow();
      expect(state.attendance).toBeUndefined();
    });
    function family() {
      const t = setup();
      t.state.register!.people[0].contact = {guardian:"Synthetic",guardianPhone:"9999999999"};
      t.send(hod,"parents","consent:",{
        phone:"9999999999",language:"English",Email:"No",SMS:"Yes",WhatsApp:"Yes",
        "In-app":"No",Push:"No",Attendance:"Yes",Assessments:"No",
        "University results":"No",Leave:"Yes",Announcements:"Yes",reason,
      });
      t.send(hod,"parents","notice",{student:"*",category:"Meeting",body:"Synthetic meeting"});
      return t;
    }
    it("retries individual channels with backoff, stops after three failures and requires HOD review",()=>{
      const {state,send,text} = family();
      expect(processDeliveries(state,now,"SMS")).toEqual({simulated:1,deferred:1,exhausted:0});
      expect(processDeliveries(state,now+59999,"")).toEqual({simulated:0,deferred:0,exhausted:0});
      expect(processDeliveries(state,now+60000,"sms").deferred).toBe(1);
      expect(processDeliveries(state,now+179999,"").simulated).toBe(0);
      expect(processDeliveries(state,now+180000,"SMS").exhausted).toBe(1);
      expect(processDeliveries(state,now+500000,"").simulated).toBe(0);
      expect(text(hod,"parents")).toContain("Needs review");
      expect(text(student,"parents")).not.toContain("retryDelivery:");
      send(hod,"parents","retryDelivery:",{reason},now+510000);
      expect(processDeliveries(state,now+520000,"").simulated).toBe(1);
      expect(processDeliveries(state,now+530000,"").simulated).toBe(0);
      expect(state.campus!.events.filter(e=>e.kind==="delivery")).toHaveLength(5);
    });
    it("rechecks guardian identity, consent and the source before retrying",()=>{
      for (const change of ["phone","withdrawal","source","inactive"]) {
        const {state,send,text} = family();
        expect(processDeliveries(state,now,"SMS, WhatsApp").deferred).toBe(2);
        if(change==="phone") state.register!.people[0].contact!.guardianPhone="0000000000";
        if(change==="withdrawal") send(student,"parents","revoke:",{reason});
        if(change==="source") state.campus!.events.find(e=>e.kind==="notice")!.v.body="Revised";
        if(change==="inactive") state.register!.people[0].data.status="graduated";
        expect(processDeliveries(state,now+60000,"").simulated).toBe(0);
        if(change!=="inactive") expect(text(hod,"parents")).toContain("Suppressed");
      }
    });
    it("limits a worker tick to fifty simulated attempts without replaying successes",()=>{
      const {state} = family();
      const notice = state.campus!.events.find(e=>e.kind==="notice")!;
      for(let i=0;i<26;i++) state.campus!.events.push({...notice,id:"test-"+i});
      enqueue(state,now);
      expect(processDeliveries(state,now,"").simulated).toBe(50);
      expect(processDeliveries(state,now,"").simulated).toBe(4);
      expect(processDeliveries(state,now,"").simulated).toBe(0);
    });
    it("links verified guardian preferences, deduplicates events and suppresses after revocation", () => {
      const { send, state, text } = setup();
      state.register!.people[0].contact = {
        guardian: "Test parent",
        guardianPhone: "9999999999",
      };
      const preferences = {
        phone: "9999999999",
        language: "Kannada",
        Email: "No",
        SMS: "Yes",
        WhatsApp: "No",
        "In-app": "No",
        Push: "No",
        Attendance: "Yes",
        Assessments: "Yes",
        "University results": "Yes",
        Leave: "Yes",
        Announcements: "Yes",
        reason,
      };
      expect(() =>
        send(hod, "parents", "consent:", {
          ...preferences,
          phone: "1111111111",
        }),
      ).toThrow();
      send(hod, "parents", "consent:", preferences);
      send(student, "leave", "apply", {
        type: "Leave",
        start: day,
        end: day,
        reason,
      });
      send(hod, "leave", "decide:", { decision: "Approve", reason });
      enqueue(state, now);
      expect(
        state.campus!.events.filter((e) => e.kind === "message"),
      ).toHaveLength(1);
      expect(text(other, "parents")).not.toContain("Application approved");
      send(student, "parents", "revoke:", { reason });
      expect(text(hod, "parents")).toContain("Suppressed");
    });
    it("prevents class clashes, enforces acceptance and updates the live duty", () => {
      const { view, send, state } = setup();
      const form = view(hod, "workload").screen.forms.find(
        (q) =>
          q.id.startsWith("cover:") &&
          q.fields[0].options?.some(([id]) => id === "F4"),
      )!;
      send(hod, "workload", form.id, { sub: "F4", type: "Standard", reason });
      expect(() =>
        send(hod, "workload", "coverDecision:", {
          decision: "Approve",
          reason,
        }),
      ).toThrow();
      send(sub, "workload", "accept:", { decision: "Accept", reason });
      send(hod, "workload", "coverDecision:", { decision: "Approve", reason });
      expect(state.courses?.covers[0].faculty).toBe("F4");
      expect(
        view(sub, "workload")
          .lessons()
          .some((l) => l.teacher === "F4"),
      ).toBe(true);
    });
    it("checks allowances, teaching conflicts and cancellation balances", () => {
      const { send, text } = setup();
      send(hod, "leave", "allowance", {
        person: "F2",
        days: "2",
        category: "Annual",
        reason,
      });
      send(lab, "leave", "apply", {
        type: "Annual",
        start: day,
        end: day,
        reason,
      });
      expect(() =>
        send(hod, "leave", "decide:", { decision: "Approve", reason }),
      ).toThrow();
      send(hod, "leave", "decide:", { decision: "Reject", reason });
      send(lab, "leave", "apply", {
        type: "Annual",
        start: "2026-10-17",
        end: "2026-10-18",
        reason,
      });
      send(hod, "leave", "decide:", { decision: "Approve", reason });
      send(lab, "leave", "cancel:", { reason });
      send(hod, "leave", "cancelDecision:", { decision: "Approve", reason });
      expect(text(lab, "leave")).toContain("Cancelled");
    });
    it("keeps scheduled notes, solutions and lab submissions scoped", () => {
      const { send, text, view } = setup();
      send(lab, "learning", "material:", {
        lab: "G1",
        category: "Notes",
        module: "One",
        title: "Restricted stack",
        body: "Worked case",
        share: "Author",
        release: day + "T08:00",
      });
      expect(text(student, "learning")).not.toContain("Restricted stack");
      expect(text(student, "learning", periodTime)).toContain(
        "Restricted stack",
      );
      expect(text(other, "learning", periodTime)).not.toContain(
        "Restricted stack",
      );
      send(lab, "learning", "quiz:", {
        lab: "G1",
        title: "Practice",
        questions: "Next item?|First|Last|B",
        due: day + "T12:00",
      });
      expect(text(student, "learning")).not.toContain("Last|B");
      send(student, "learning", "attempt:", { q0: "B" });
      expect(text(student, "learning")).toContain("1/1");
      expect(
        view(other, "learning").screen.forms.some((q) =>
          q.id.startsWith("attempt:"),
        ),
      ).toBe(false);
    });
    it("handles group submissions, feedback, deadlines and individual score privacy", () => {
      const { send, text, view } = setup();
      send(f, "learning", "assignment:", {
        lab: "*",
        title: "Stacks",
        mode: "Group",
        body: "Show steps",
        rubric: "Correctness",
        max: "10",
        teams: "S1,S2",
        due: day + "T10:00",
      });
      send(student, "learning", "submit:", { body: "Version one" });
      send(other, "learning", "submit:", { body: "Version two" });
      expect(text(student, "learning")).toContain("Version two");
      expect(
        view(student, "learning", periodTime).screen.forms.some((z) =>
          z.id.startsWith("submit:"),
        ),
      ).toBe(false);
      send(f, "learning", "grade:", {
        student: "S1",
        score: "9",
        feedback: "Individual note",
      });
      expect(text(student, "learning")).toContain("Individual note");
      expect(text(other, "learning")).not.toContain("Individual note");
      expect(similarity("a b c", "c b a")).toBe(100);
    });
    it("ties syllabus progress to an approved plan and a conducted session", () => {
      const { send, view, recordAttendance } = setup();
      send(lab, "diary", "topic:", {
        module: "One",
        title: "Stacks",
        co: "CO1",
        hours: "2",
        part: "P",
        due: day,
      });
      send(hod, "diary", "planReview:", { decision: "Approve", reason });
      expect(
        view(lab, "diary", periodTime).screen.forms.some((v) =>
          v.id.startsWith("diary:"),
        ),
      ).toBe(false);
      recordAttendance();
      const slot = view(lab, "diary", periodTime).screen.forms.find((v) =>
        v.id.startsWith("diary:"),
      )!.fields[0].options![0][0];
      send(
        lab,
        "diary",
        "diary:",
        { slot, hours: "1.2", notes: "Lab practice" },
        periodTime,
      );
      expect(JSON.stringify(view(hod, "diary", periodTime).screen)).toContain(
        "60.0%",
      );
      expect(() =>
        send(
          lab,
          "diary",
          "diary:",
          { slot, hours: "1", notes: "Extra" },
          periodTime,
        ),
      ).toThrow();
    });
    it("publishes seats without other USNs, rejects clashes and blocks SEE without IA", () => {
      const { send, text } = setup();
      const v = {
        type: "University",
        start: day + "T18:00",
        end: day + "T19:00",
        capacity: "4",
        room: "Hall",
        staff: "F4",
      };
      send(hod, "exams", "schedule:", v);
      expect(text(student, "exams")).not.toContain("Hall");
      send(hod, "exams", "publishExam:", { reason });
      expect(text(student, "exams")).toContain("Hall");
      expect(text(student, "exams")).not.toContain("S2 ·");
      send(hod, "exams", "schedule:", v);
      expect(() => send(hod, "exams", "publishExam:", { reason })).toThrow();
      expect(() =>
        send(hod, "exams", "result:", {
          usn: "S1",
          attempt: "Regular",
          see: "31",
          reason,
        }),
      ).toThrow();
    });
    it("rejects disguised or oversize files", async () => {
      await expect(
        attachments([{ name: "demo.pdf", bytes: "YWJj" }]),
      ).rejects.toThrow();
      await expect(
        attachments([{ name: "../bad.txt", bytes: "YWJj" }]),
      ).rejects.toThrow();
      await expect(
        attachments([
          { name: "test.txt", bytes: Buffer.alloc(524289).toString("base64") },
        ]),
      ).rejects.toThrow();
      expect(
        await attachments([{ name: "demo.txt", bytes: "YWJj" }]),
      ).toHaveLength(1);
    });
  });
}
