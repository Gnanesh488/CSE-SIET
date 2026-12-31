import { describe, it, expect } from "vitest";
import { PDFDocument } from "pdf-lib";
import JSZip from "jszip";
import ExcelJS from "exceljs";
import type { Actor } from "@/server/records/register";
import type { Role } from "@/server/auth/domain";
import type { State } from "@/server/auth/policy";
import { home, change, tick, nextDay, workspace, generateBatch, reportTasks } from "@/server/reports/service";
import { dashboardReader } from "@/server/integration/overview";
import { render, calendarFile } from "@/server/reports/files";
import { preview, sources } from "@/server/reports/sources";
import { blank, type Spec } from "@/shared/reports";
export function reporting(fixture: () => State, actor: (role: Role, id?: string) => Actor, n: number) {
  const h = actor("hod"),
    s = actor("student", "S1"),
    faculty = actor("faculty", "F2"),
    reviewer = actor("coordinator", "C1"),
    admin = actor("admin");
  reviewer.active.scope = "reports:review";
  const day = "2026-10-05",
    tomorrow = n + 86400000;
  const spec = {
    ...blank("attendance"),
    title: "Test attendance"
  };
  function setup() {
    const state = fixture();
    state.accounts = structuredClone([h, s, faculty, reviewer, admin].map(a => a.account));
    const save = (who = h, t: Spec = spec) => {
      const p = preview(state, who, n, t);
      change(state, who, n, {
        action: "save",
        spec: t,
        reference: p.report.reference
      });
      return home(state, who, n).templates[0];
    };
    const schedule = (template: string, recipient = h, cadence = "Daily") => ({
      action: "schedule",
      template,
      start: day,
      format: "xlsx",
      cadence,
      recipient: home(state, recipient, n).identity
    });
    return {
      state,
      save,
      schedule
    };
  }
  describe("P6 reports and automation", () => {
    it("builds a single role summary and preserves preview and home output across roles", () => {
      const {state} = setup();
      const read = dashboardReader();
      let reads = 0;
      for (const who of [h, s, admin, reviewer, faculty]) {
        for (const source of ["overview", "tasks"]) {
          const input = blank(source);
          const result = workspace(state, who, n, input, (db, user, now) => {
            reads++;
            return read(db, user, now);
          });
          expect(result.home).toEqual(home(state, who, n));
          expect(result.preview).toEqual(preview(state, who, n, input));
        }
      }
      expect(reads).toBe(10);
    });
    it("checks every selected template owner and grant before bulk generation", () => {
      const {state, save} = setup();
      const one = save(), two = save(h, {...spec, title: "Second report"}), other = save(s);
      for (const ids of [[one.id, other.id], [one.id, one.id], [], [one.id, "missing"]]) {
        expect(() => generateBatch(state, h, n, {ids, format:"pdf"})).toThrow();
      }
      expect(state.reporting!.runs).toHaveLength(0);
      const batch = generateBatch(state, h, n, {ids:[two.id, one.id], format:"pdf"});
      expect(batch.map(r => r.title)).toEqual(["Second report", spec.title]);
      expect(batch[1].report).toEqual(preview(state, h, n, one.spec).report);
      expect(reportTasks(state, h, n)).toEqual([]);
    });
    it("scopes schedule counts to the exact grant and IST day without job details", () => {
      const {state, save, schedule} = setup();
      change(state, h, n, schedule(save().id));
      const expected = [{label:"Scheduled reports received today", path:"/app/reports?tab=history", count:1}];
      expect(reportTasks(state, h, n)).toEqual(expected);
      const midnight = Date.parse(day + "T00:00:00+05:30") + 86400000;
      expect(reportTasks(state, h, midnight - 1)).toEqual(expected);
      expect(reportTasks(state, h, midnight)).toEqual([]);
      const other = actor("hod", "OTHER");
      other.account.id = h.account.id;
      expect(reportTasks(state, other, n)).toEqual([]);
      expect(reportTasks(state, admin, n)).toEqual([]);
      const expired = structuredClone(h);
      expired.active.expires = n;
      expect(() => reportTasks(state, expired, n)).toThrow();
      expect(state.reporting!.runs).toHaveLength(1);
    });
    it("uses the active grant and refuses unknown sources and sensitive columns", () => {
      const {
        state
      } = setup();
      expect(sources(admin).map(r => r.id)).toEqual(["overview", "tasks"]);
      for (const a of [admin, s, reviewer, h]) expect(() => preview(state, a, n, blank("mentoring/Private counselling notes"))).toThrow();
      expect(() => preview(state, admin, n, spec)).toThrow();
      expect(() => preview(state, s, n, {
        ...spec,
        columns: ["Email"]
      })).toThrow();
      expect(() => preview(state, s, n, {
        ...spec,
        signature: true
      })).toThrow();
      expect(JSON.stringify(home(state, admin, n))).not.toContain("S1");
      expect(() => preview(state, h, n, {
        ...spec,
        from: "2026-02-31"
      })).toThrow();
    });
    it("projects the selected fields, matches dates and does not disclose another student's records", () => {
      const {
        state
      } = setup();
      const p = preview(state, s, n, {
        ...spec,
        period: "Today",
        columns: ["Date", "USN", "Present", "Absent"],
        filters: [["USN", "S1"]]
      });
      expect(p.report.rows).toContainEqual([day, "S1", "1", "1"]);
      expect(p.report.totals.join()).toContain("Present · Total 1");
      expect(JSON.stringify(p)).not.toContain("restricted");
      expect(preview(state, s, n, {
        ...spec,
        query: "S2"
      }).report.rows).toHaveLength(0);
      expect(preview(state, faculty, n, {
        ...spec,
        to: "2026-10-04"
      }).report.rows).toHaveLength(0);
    });
    it("keeps promotion advisory and marks unreported grades as incomplete", () => {
      const {
        state
      } = setup();
      const report = preview(state, s, n, blank("promotion")).report;
      expect(report.rows).toHaveLength(1);
      expect(report.rows[0].at(-1)).toBe("Incomplete");
      expect(report.warnings.join()).toContain("Advisory");
    });
    it("rejects stale previews, versions templates and regenerates a saved snapshot", () => {
      const {
        state,
        save
      } = setup();
      const t = save();
      expect(save(h, {
        ...spec,
        header: "New"
      }).version).toBe(2);
      expect(t.version).toBe(1);
      const p = preview(state, h, n, spec);
      const request = {
        action: "generate",
        spec,
        format: "xlsx",
        reference: p.report.reference
      };
      expect(() => change(state, h, n, {
        ...request,
        reference: "stale"
      })).toThrow();
      const run = change(state, h, n, request)!;
      const get = {
        action: "regenerate",
        id: run.id,
        format: "docx"
      };
      expect(() => change(state, s, n, get)).toThrow();
      expect(change(state, h, tomorrow, get)?.report).toEqual(p.report);
      expect(home(state, h, n).runs[0].version).toBe("v1");
    });
    it("revalidates scoped historical rows when a student loses their record", () => {
      const {
        state
      } = setup();
      const p = preview(state, s, n, spec);
      const saved = change(state, s, n, {
        action: "generate",
        spec,
        format: "csv",
        reference: p.report.reference
      })!;
      state.register!.people.find(t => t.id === "S1")!.archived = true;
      expect(() => change(state, s, n, {
        action: "regenerate",
        id: saved.id,
        format: "pdf"
      })).toThrow();
    });
    it("schedules exactly once per due date and stops after grant revocation", () => {
      const {
          state,
          save,
          schedule
        } = setup(),
        job = schedule(save().id);
      change(state, h, n, job);
      expect(() => change(state, h, n, job)).toThrow();
      tick(state, n + 60000);
      expect(home(state, h, n).runs).toHaveLength(1);
      tick(state, tomorrow);
      expect(home(state, h, tomorrow).runs).toHaveLength(2);
      state.accounts[0].grants[0].revoked = tomorrow;
      tick(state, tomorrow + 86400000);
      expect(state.reporting!.jobs[0].status).toBe("Stopped");
      expect(state.reporting!.runs).toHaveLength(2);
    });
    it("stops a scheduled job when its owner requires a new password",()=>{
      const {state,save,schedule}=setup();
      change(state,h,n,schedule(save().id));
      const count = state.reporting!.runs.length;
      state.accounts[0].temporary = true;
      tick(state,tomorrow);
      expect(state.reporting!.jobs[0].status).toBe("Stopped");
      expect(state.reporting!.runs).toHaveLength(count);
    });
    it("requires coordinator review when configured and generates with the recipient's own role", () => {
      const {
        state,
        save,
        schedule
      } = setup();
      change(state, h, n, {
        action: "policy",
        chain: true
      });
      const job = schedule(save().id, s, "Once");
      change(state, h, n, job);
      expect(reportTasks(state, reviewer, n)).toEqual([
        {label:"Report approvals", path:"/app/reports?tab=schedules", count:1}
      ]);
      expect(reportTasks(state, h, n)).toEqual([]);
      const review = home(state, reviewer, n).reviews[0];
      expect(home(state, s, n).runs).toHaveLength(0);
      const body = {
        action: "review",
        id: review.id,
        approve: true,
        reason: "Reviewed delivery"
      };
      expect(() => change(state, h, n, body)).toThrow();
      change(state, reviewer, n, body);
      expect(reportTasks(state, reviewer, n)).toEqual([]);
      expect(reportTasks(state, h, n)).toEqual([]);
      expect(reportTasks(state, s, n)[0].count).toBe(1);
      expect(home(state, h, n).runs).toHaveLength(0);
      expect(home(state, s, n).runs).toHaveLength(1);
      expect(state.reporting!.runs[0].report.scope).toBe("CSE / student");
      expect(JSON.stringify(state.reporting!.runs[0].report.rows)).not.toContain("S2");
      expect(home(state, h, n).jobs[0].status).toBe("Completed");
    });
    it("retries missing data, alerts the owner and respects stop", () => {
      const {
        state,
        save,
        schedule
      } = setup();
      change(state, h, n, schedule(save(h, {
        ...spec,
        query: "unknown-value"
      }).id));
      tick(state, n + 60000);
      tick(state, n + 180000);
      const h1 = home(state, h, n);
      expect(h1.jobs[0].status).toBe("Failed");
      expect(reportTasks(state, h, n)).toEqual([
        {label:"Scheduled reports need attention", path:"/app/reports?tab=schedules", count:1}
      ]);
      expect(reportTasks(state, s, n)).toEqual([]);
      expect(h1.tasks.some(t => t.path === "#schedules")).toBe(true);
      change(state, h, n, {
        action: "stop",
        id: h1.jobs[0].id
      });
      tick(state, tomorrow);
      expect(home(state, h, tomorrow).jobs[0].status).toBe("Stopped");
      expect(reportTasks(state, h, tomorrow)).toEqual([]);
    });
    it("preserves end-of-month timing and coalesces missed dates", () => {
      const t = {
        cadence: "Monthly" as const,
        start: "2026-01-31"
      };
      expect(nextDay(t, t.start)).toBe("2026-02-28");
      expect(nextDay(t, "2026-02-28")).toBe("2026-03-31");
      expect(nextDay({
        ...t,
        cadence: "Weekly"
      }, "2026-10-02")).toBe("2026-10-03");
    });
    it("keeps pins and notification preferences scoped to each grant", () => {
      const {
        state
      } = setup();
      const body = {
        action: "preferences",
        pinned: ["attendance"],
        quiet: true,
        alerts: false,
        dark: true
      };
      change(state, h, n, body);
      expect(home(state, h, n).preferences.dark).toBe(true);
      expect(home(state, s, n).preferences.dark).toBe(false);
      expect(() => change(state, admin, n, body)).toThrow();
    });
    it("writes a readable PDF, XLSX, CSV and OOXML document in the ZIP", async () => {
      const {
        state
      } = setup();
      const r = preview(state, h, n, spec).report;
      r.rows[0][0] = '=2+3';
      r.header = "Test <department> & proof";
      const z = await JSZip.loadAsync(await render(r, "zip"));
      expect(await z.file("report.csv")!.async("string")).toContain("'=2+3");
      const doc = await JSZip.loadAsync(await z.file("report.docx")!.async("nodebuffer"));
      expect(await doc.file("word/document.xml")!.async("string")).toContain("Test &lt;department&gt; &amp; proof");
      expect(await doc.file("word/document.xml")!.async("string")).toContain(">Row</w:t>");
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(await z.file("report.xlsx")!.async("arraybuffer"));
      expect(book.worksheets[0].getCell("A2").value).toBe("=2+3");
      const pdf = await PDFDocument.load(await z.file("report.pdf")!.async("nodebuffer"));
      expect(pdf.getTitle()).toBe(spec.title);
      expect(pdf.getPageCount()).toBeGreaterThan(1);
    });
    it("exports local calendar events as UTC and escapes user text", () => {
      const v = calendarFile([{
        title: "Lab, A\nSecond",
        kind: "Event",
        when: "2026-10-05T10:00"
      }], n).toString();
      expect(v).toContain("DTSTART:20261005T043000Z");
      expect(v).toContain("SUMMARY:Lab\\, A\\nSecond");
    });
  });
}
