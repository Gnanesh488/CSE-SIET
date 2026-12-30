import { describe, it, expect } from "vitest";
import type { State } from "@/server/auth/policy";
import type { Actor } from "@/server/records/register";
import type { Role } from "@/server/auth/domain";
import type { Area, Upload } from "@/shared/campus";
import { build, update } from "@/server/campus/service";
import { calculateCO, matrix, combine } from "@/server/campus/attainment";
import { evidenceZip } from "@/server/campus/evidence";
import JSZip from "jszip";
export function quality(fixture: () => State, actor: (role: Role, id?: string) => Actor, now: number) {
  const hod = actor("hod"),
    f = actor("faculty", "F1"),
    second = actor("faculty", "F2"),
    s = actor("student", "S1"),
    other = actor("student", "S2"),
    nba = actor("coordinator", "NBA"),
    naac = actor("coordinator", "NAAC");
  nba.active.scope = "nba:coordinate";
  naac.active.scope = "naac:coordinate";
  const proof = [{
      name: "proof.txt",
      bytes: "YWJj"
    }],
    reason = "Checked for testing",
    yes = {
      decision: "Approve",
      reason
    },
    day = "2026-10-01",
    later = now + 86400000;
  function setup() {
    const state = fixture();
    state.accounts = structuredClone([hod, f, second, s, other, nba, naac].map(a => a.account));
    const view = (a: Actor, area: Area, n = now) => build(state, a, n, area, day);
    const text = (a: Actor, area: Area, n = now) => JSON.stringify(view(a, area, n).screen);
    const send = (a: Actor, area: Area, prefix: string, values: Record<string, string>, n = now, files: Upload[] = []) => {
      const {
        screen
      } = view(a, area, n);
      const command = screen.forms.find(t => t.id.startsWith(prefix))?.id;
      expect(command, "Missing action " + prefix).toBeTruthy();
      const next = structuredClone(state);
      update(next, a, n, {
        area,
        command,
        values,
        key: crypto.randomUUID(),
        version: screen.version,
        date: day
      }, files);
      Object.assign(state, next);
      return state.campus!.events.at(-1)!;
    };
    return {
      state,
      view,
      text,
      send
    };
  }
  const program = {
    scheme: "scheme",
    vision: "Innovation",
    mission: "Teach",
    peo: "PEO1: Foundations",
    program: "PO1: Competence\nPSO1: Practice",
    peoMap: "PEO1,PO1,3",
    scale: "3",
    method: "Threshold",
    pass: "50",
    target: "60",
    levels: "40,60,80",
    direct: "100"
  };
  const mapping = {
    outcomes: "CO1: Implement a stack\nCO2: Compare",
    CO1: "Apply",
    CO2: "Analyze",
    mapping: "CO1,PO1,3\nCO2,PO1,1\nCO2,PSO1,2",
    items: "CO1,IA question,Q1,10\nCO2,Lab experiment,L1,20",
    reason
  };
  const verify = {
    verify: "Confirmed",
    reason
  };
  function course() {
    const ctx = setup();
    const {
      send
    } = ctx;
    send(hod, "outcomes", "defineProgram", program);
    send(hod, "outcomes", "programReview:", yes);
    const plan = send(f, "outcomes", "outcomePlan:", mapping);
    send(hod, "outcomes", "mappingReview:", yes);
    return {
      ...ctx,
      score: "outcomeScore:" + plan.id + ":"
    };
  }
  describe("P5 quality", () => {
    it("propagates incomplete marks and respects exemptions, absences and survey weights", () => {
      const item = {
        label: "Q1",
        kind: "IA question",
        co: "CO1",
        max: 10,
        source: ""
      };
      const run = (values: string[], method = "Threshold") => calculateCO(values.map((v, id) => ({
        id: String(id),
        marks: [v]
      })), [item], {
        ...program,
        method
      }, null);
      expect(run(["5", "Absent", "Exempted"])).toMatchObject({
        actual: 50,
        eligible: 2,
        gap: "10.00",
        level: "1"
      });
      expect(run(["8", "4"], "Class mean").actual).toBe(60);
      expect(run(["8", "Pending"]).actual).toBeNull();
      expect(run(["Exempted"]).actual).toBeNull();
      expect(combine(50, 80, 80)).toBe(56);
      expect(combine(70, null, 75)).toBeNull();
      expect(() => matrix("CO1,PO1,2\nCO1,PO1,3", ["CO1"], ["PO1"], 3)).toThrow();
    });
    it("blocks partial rosters, publishes weighted PO values and keeps corrected versions", () => {
      const {
        send,
        text,
        score,
        state
      } = course();
      expect(() => send(f, "outcomes", score + "0", {
        scores: "S1,11",
        reason
      })).toThrow();
      send(f, "outcomes", score + "0", {
        scores: "S1,8\nS2,4",
        reason
      });
      expect(text(hod, "outcomes")).not.toContain("lockOutcomes:");
      send(f, "outcomes", score + "1", {
        scores: "S1,16\nS2,10",
        reason
      });
      const locked = send(hod, "outcomes", "lockOutcomes:", verify);
      expect(JSON.parse(locked.v.snapshot).rows[0].actual).toBe(50);
      expect(text(hod, "outcomes")).toContain("62.50%");
      expect(text(f, "outcomes")).not.toContain(score);
      expect(text(s, "outcomes")).not.toContain("S2 ·");
      send(hod, "outcomes", "amendAttainment:", {
        reason
      });
      send(f, "outcomes", score + "0", {
        scores: "S2,7",
        reason
      });
      const revised = send(hod, "outcomes", "lockOutcomes:", verify);
      expect(JSON.parse(revised.v.snapshot).rows[0].actual).toBe(100);
      expect(state.campus!.events.filter(t => t.kind === "attainmentLock")).toHaveLength(2);
    });
    it("withholds small anonymous cohorts and prevents a second rating", () => {
      const {
        send,
        text
      } = course();
      send(hod, "outcomes", "outcomeSurvey:", {
        kind: "Course end",
        co: "CO1",
        question: "Was this clear?",
        scale: "5",
        privacy: "Anonymous",
        until: day
      });
      const vote = send(s, "outcomes", "privateRating:", {
        rating: "4"
      });
      expect(vote.by).not.toBe("S1");
      expect(text(s, "outcomes")).not.toContain("privateRating:");
      expect(text(hod, "outcomes", later)).toContain("excludeSurvey:");
    });
    it("requires supporting counts for external surveys and normalizes after closing", () => {
      const {
        send,
        text
      } = course();
      send(hod, "outcomes", "outcomeSurvey:", {
        kind: "Employer",
        co: "CO1",
        question: "Ready for work?",
        scale: "5",
        privacy: "Anonymous",
        until: day
      });
      expect(() => send(hod, "outcomes", "externalRatings:", {
        histogram: "0,0,0,4,0",
        reason
      }, now, proof)).toThrow();
      send(hod, "outcomes", "externalRatings:", {
        histogram: "0,0,0,5,0",
        reason
      }, now, proof);
      expect(text(hod, "outcomes", later)).toContain("80.00%");
    });
    it("includes additional material only after course file review", async () => {
      const {
        send,
        view
      } = setup();
      send(hod, "audits", "courseChecklist:", {
        required: "Syllabus\nManual appendix",
        reason
      });
      send(f, "audits", "courseAttachment:", {
        item: "Manual appendix",
        reason
      }, now, proof);
      const checklist = () => view(hod, "audits").screen.tables.find(t => t.title === "Course file checklist")!.rows[0];
      expect(checklist().at(-1)).toContain("Manual appendix");
      send(hod, "audits", "courseEvidenceReview:", yes);
      expect(checklist().at(-1)).not.toContain("Manual appendix");
      const x = view(hod, "audits");
      const bundle = await JSZip.loadAsync(await evidenceZip(x.screen, x.downloads));
      expect(await bundle.file("report.json")?.async("string")).not.toContain("Individual performance");
    });
    it("captures course statistics and hides budget summaries from coordinators", () => {
      const {
        send,
        text
      } = setup();
      send(hod, "nba", "criterion", {
        year: "year",
        edition: "review",
        criterion: "A",
        metric: "1",
        title: "Teaching",
        report: "SAR",
        required: "Course summary",
        due: day,
        grant: nba.active.id
      });
      send(nba, "nba", "captureEvidence:", {
        source: "Curriculum",
        summary: "Semester 3"
      });
      expect(text(nba, "nba")).not.toContain("Budget utilization");
      expect(text(hod, "nba")).toContain("Semester 3");
      send(hod, "nba", "evidenceDecision:", yes);
      expect(text(nba, "nba")).toContain("criterionDraft:");
    });
    for (const [area, coordinator, report] of [["nba", nba, "SAR"], ["naac", naac, "AQAR and SSR"]] as const) {
      it("gates " + area + " evidence, report sign-off and bulk downloads", async () => {
        const {
          send,
          text,
          view
        } = setup();
        const bundle = () => {
          const x = view(coordinator, area);
          return evidenceZip(x.screen, x.downloads);
        };
        expect(() => view(actor("admin"), area)).toThrow();
        expect(() => view(area === "nba" ? naac : nba, area)).toThrow();
        send(hod, area, "criterion", {
          year: "year",
          edition: "test",
          criterion: "A",
          metric: "A1",
          title: "Academic records",
          report,
          required: "Sample document",
          due: day,
          grant: coordinator.active.id
        });
        send(coordinator, area, "submitEvidence:", {
          summary: "Test exhibit"
        }, now, proof);
        expect(text(coordinator, area)).not.toContain("criterionDraft:");
        await expect(bundle()).rejects.toThrow();
        send(hod, area, "evidenceDecision:", yes);
        send(coordinator, area, "criterionDraft:", {
          narrative: "Verified sample",
          reference: "Exhibit A"
        });
        send(hod, area, "reportReview:", yes);
        const zip = await JSZip.loadAsync(await bundle());
        expect(await zip.file("evidence/0001-proof.txt")?.async("string")).toBe("abc");
        expect(await zip.file("manifest.json")?.async("string")).toContain("proof.txt");
        expect(text(coordinator, area)).not.toContain("submitEvidence:");
      });
    }
    it("separates faculty records and checks duplicate DOI submissions", () => {
      const {
        send,
        text
      } = setup();
      const work = {
        year: "year",
        type: "Journal",
        title: "Sample publication",
        organization: "SIET Journal",
        date: day,
        doi: "10.1234/test",
        details: "Lead author"
      };
      send(f, "development", "facultyWork", work, now, proof);
      expect(text(second, "development")).not.toContain(work.title);
      expect(() => send(f, "development", "facultyWork", {
        ...work,
        title: "Other"
      }, now, proof)).toThrow();
      send(hod, "development", "facultyDecision:", yes);
      expect(text(f, "development")).toContain("Approve");
    });
    it("requires completed corrective work before closing an audit", () => {
      const {
        send,
        text
      } = setup();
      send(hod, "audits", "qualityAudit", {
        year: "year",
        type: "Internal",
        date: day,
        reviewer: "Review panel",
        checklist: "Check roster"
      });
      send(hod, "audits", "finding:", {
        result: "Finding",
        notes: "Roster missing"
      });
      send(hod, "audits", "qualityAction:", {
        owner: "F1",
        plan: "Update roster",
        due: day
      });
      expect(text(hod, "audits")).not.toContain("closeAudit:");
      send(f, "audits", "qualityUpdate:", {
        status: "Submitted",
        body: "Updated roster"
      }, now, proof);
      send(hod, "audits", "qualityReview:", yes);
      send(hod, "audits", "closeAudit:", {
        reason
      });
      expect(text(hod, "audits")).not.toContain("closeAudit:");
    });
  });
}
