import { describe, it, expect } from "vitest";
import type { State } from "@/server/auth/policy";
import type { Actor } from "@/server/records/register";
import type { Role } from "@/server/auth/domain";
import type { Area, Upload } from "@/shared/campus";
import { build, update } from "@/server/campus/service";
import { overview } from "@/server/integration/overview";
import { verification } from "@/server/campus/documents";
import { renderLetter } from "@/server/campus/letter-pdf";
import { PDFDocument } from "pdf-lib";

export function administration(
  fixture: () => State,
  actor: (role: Role, id?: string) => Actor,
  now: number,
) {
  const hod = actor("hod"),
    f = actor("faculty", "F1"),
    second = actor("faculty", "F2"),
    s = actor("student", "S1"),
    other = actor("student", "S2"),
    lab = actor("lab"),
    office = actor("office", "finance"),
    docs = actor("office", "clerk"),
    stores = actor("office", "stores");
  office.active.scope = "budget:manage";
  docs.active.scope = "documents:manage";
  stores.active.scope = "inventory:manage";
  const proof = [{ name: "proof.txt", bytes: "YWJj" }],
    reason = "Checked for testing",
    yes = { decision: "Approve", reason },
    day = "2026-10-01",
    start = "2026-10-02T09:00",
    end = "2026-10-02T12:00",
    later = now + 86400000;
  const header = {
    heading: "SIET sample",
    signatory: "Head of department",
    seal: "CSE sample",
    Participation: "Automatic",
    Achievement: "Automatic",
    reason,
  };
  function setup() {
    const state = fixture();
    state.accounts = structuredClone(
      [hod, f, second, s, other, lab, office, docs, stores].map(
        (a) => a.account,
      ),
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
      const { screen } = view(a, area, n);
      const command = screen.forms.find((t) => t.id.startsWith(prefix))?.id;
      expect(command, "Missing action " + prefix).toBeTruthy();
      const next = structuredClone(state);
      update(
        next,
        a,
        n,
        {
          area,
          command,
          values,
          key: crypto.randomUUID(),
          version: screen.version,
          date: day,
        },
        files,
      );
      Object.assign(state, next);
      return state.campus!.events.at(-1)!;
    };
    return { state, view, text, send };
  }
  describe("P4 administration", () => {
    it("scopes finance grants, departmental roles, and publication", () => {
      const { view, text } = setup();
      for (const a of [actor("admin"), docs, f, s, lab, stores])
        expect(() => view(a, "budget")).toThrow();
      const expiring = actor("office", "budget");
      expiring.active.scope = "budget:manage";
      expiring.active.expires = now;
      expect(() => view(expiring, "budget")).toThrow();
      const c = actor("coordinator");
      expect(text(c, "notices")).not.toContain("publishCircular");
      c.active.scope = "notices:publish";
      expect(text(c, "notices")).toContain("publishCircular");
      expect(text(office, "documents")).not.toContain(
        "Add document for approval",
      );
      expect(() => view(s, "meetings")).toThrow();
    });
    it("holds scheduled notices and attachments until release, prevents duplicate acknowledgements and archives", () => {
      const { view, text, send, state } = setup();
      const mid = Date.parse("2026-10-02T04:00Z");
      send(
        hod,
        "notices",
        "publishCircular",
        {
          title: "Sample notice",
          body: "Private update",
          source: "Department",
          role: "student",
          priority: "Urgent",
          start,
          end,
          ack: "Mandatory",
        },
        now,
        proof,
      );
      expect(view(s, "notices").downloads.size).toBe(0);
      expect(text(f, "notices", mid)).not.toContain("Private update");
      expect(view(s, "notices", mid).downloads.size).toBe(1);
      expect(JSON.stringify(overview(state, s, mid))).toContain(
        "Mandatory acknowledgements",
      );
      send(s, "notices", "readCircular:", { confirm: "Confirm" }, mid);
      expect(text(s, "notices", mid)).not.toContain("readCircular:");
      expect(text(other, "notices", later)).toContain("Circular archive");
      expect(text(other, "notices", later)).not.toContain("readCircular:");
    });
    it("links invitation, calendar and approved minutes to reviewed action items", () => {
      const { state, view, send, text } = setup();
      const info = {
        title: "Confidential review",
        agenda: "Review syllabus",
        start,
        end,
        invites: "F1",
        secretary: "F1",
        venue: "C101",
      };
      const meeting = send(hod, "meetings", "scheduleMeeting", info);
      expect(() => send(hod, "meetings", "scheduleMeeting", info)).toThrow(
        /booked/,
      );
      expect(text(f, "calendar")).toContain(info.title);
      expect(text(second, "calendar")).not.toContain(info.title);
      expect(text(f, "meetings")).not.toContain("minutes:");
      send(
        f,
        "meetings",
        "minutes:",
        { present: "F1", notes: "Draft action" },
        later,
        proof,
      );
      expect(view(second, "meetings", later).downloads.size).toBe(0);
      send(hod, "meetings", "minutesReview:", yes, later);
      send(
        hod,
        "tasks",
        "assignTask",
        {
          title: "Review items",
          body: "Inspect notes",
          owners: "F1,F2",
          priority: "High",
          due: "2026-10-02",
          repeat: "Weekly",
          count: "2",
          meeting: meeting.id,
        },
        later,
      );
      expect(view(f, "tasks", later).all("deptTask")).toHaveLength(4);
      expect(text(f, "meetings", later)).toContain("Review items");
      send(
        f,
        "tasks",
        "workUpdate:",
        { status: "Submitted", body: "Ready" },
        later,
        proof,
      );
      expect(view(second, "tasks", later).downloads.size).toBe(0);
      send(hod, "tasks", "workReview:", yes, later);
      expect(text(f, "tasks", later)).toContain("Completed");
      expect(
        JSON.stringify(overview(state, second, later + 86400000)),
      ).toContain("Overdue department tasks");
    });
    it("handles month ends, reassignment and department milestones", () => {
      const { send, text, view } = setup();
      send(hod, "tasks", "assignTask", {
        title: "Monthly return",
        body: "Check",
        owners: "F1",
        priority: "Normal",
        due: "2027-01-31",
        repeat: "Monthly",
        count: "3",
      });
      expect(
        view(f, "tasks")
          .all("deptTask")
          .map((t) => t.v.due),
      ).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
      send(hod, "tasks", "reassignTask:", { owner: "F2", reason });
      expect(text(f, "tasks")).not.toContain("2027-01-31");
      expect(text(second, "tasks")).toContain("2027-01-31");
      send(hod, "calendar", "academicDate", {
        kind: "Milestone",
        title: "Project day",
        date: start,
      });
      expect(text(s, "calendar")).toContain("Project day");
    });
    it("prevents overcommitment and duplicates, books final spend in paise and releases the difference", () => {
      const { view, send, text } = setup();
      const year = send(hod, "budget", "fiscal", {
        year: "2026",
        amount: "100.10",
        reason,
      });
      send(hod, "budget", "allocateBudget:" + year.id, {
        amount: "100.10",
        category: "Computers",
        reason,
      });
      expect(text(hod, "budget")).not.toContain("allocateBudget:");
      const vendor = send(office, "budget", "supplier", {
        name: "Supplier",
        reference: "V1",
        contact: "Test contact",
      });
      const p = {
        amount: "60.05",
        vendor: vendor.id,
        type: "Laboratory",
        item: "Disk",
        reason,
      };
      send(office, "budget", "purchase:", p, now, proof);
      send(office, "budget", "purchase:", { ...p, item: "Mouse" }, now, proof);
      send(hod, "budget", "purchaseReview:", yes);
      expect(() => send(hod, "budget", "purchaseReview:", yes)).toThrow(
        /Funds/,
      );
      expect(text(office, "budget")).toContain("40.05");
      send(office, "budget", "purchaseOrder:", { number: "PO1", date: day });
      const bill = { amount: "50.05", number: "I1", date: day };
      expect(() =>
        send(
          office,
          "budget",
          "invoice:",
          { ...bill, amount: "60.06" },
          now,
          proof,
        ),
      ).toThrow(/limit/);
      send(office, "budget", "invoice:", bill, now, proof);
      send(hod, "budget", "invoiceReview:", yes);
      const report = view(hod, "budget").screen.tables.find(
        (t) => t.title === "Category utilization",
      );
      expect(report?.rows[0].slice(3, 6)).toEqual(["0.00", "50.05", "50.05"]);
      const vendor2 = send(
        office,
        "budget",
        "purchase:",
        { ...p, amount: "20" },
        now,
        proof,
      );
      send(hod, "budget", "purchaseReview:" + vendor2.id, yes);
      send(office, "budget", "purchaseOrder:", { number: "PO2", date: day });
      expect(() =>
        send(
          office,
          "budget",
          "invoice:",
          { ...bill, amount: "20" },
          now,
          proof,
        ),
      ).toThrow(/Duplicate/);
    });
    it("limits loans, faults, transfers and disposal to accountable laboratory staff", () => {
      const { view, send, text, state } = setup();
      send(hod, "inventory", "lab", {
        code: "LAB1",
        name: "Systems",
        capacity: "40",
        staff: "lab",
      });
      const dest = send(hod, "inventory", "lab", {
        code: "LAB2",
        name: "Networks",
        capacity: "40",
        staff: "F1",
      });
      const device = {
        code: "PC1",
        name: "Workstation",
        type: "Computer",
        spec: "32 GB",
        date: day,
        purchase: "PO1",
        condition: "Working",
        expiry: day,
      };
      send(lab, "inventory", "asset:", device, now, proof);
      expect(() => send(lab, "inventory", "asset:", device)).toThrow(/unique/);
      expect(view(f, "inventory").downloads.size).toBe(0);
      send(lab, "inventory", "issueAsset:", {
        borrower: "F1",
        due: day,
        reason,
      });
      expect(text(stores, "inventory")).not.toContain("transferAsset:");
      expect(JSON.stringify(overview(state, lab, later))).toContain(
        "Outstanding loans",
      );
      send(lab, "inventory", "fault:", { reason });
      send(lab, "inventory", "returnAsset:", { condition: "Working", reason });
      expect(text(lab, "inventory")).not.toContain("issueAsset:");
      send(lab, "inventory", "repair:", { condition: "Working", reason });
      send(stores, "inventory", "transferAsset:", { lab: dest.id, reason });
      expect(text(lab, "inventory")).not.toContain("Workstation");
      expect(view(f, "inventory").downloads.size).toBe(1);
      send(f, "inventory", "dispose:", { reason });
      send(hod, "inventory", "disposalReview:", yes);
      expect(text(f, "inventory")).toContain("Disposed");
      expect(text(f, "inventory")).not.toContain("issueAsset:");
    });
    it("prevents negative stock and double counting utilization", () => {
      const { send, state } = setup();
      send(hod, "inventory", "lab", {
        code: "LAB1",
        name: "Systems",
        capacity: "40",
        staff: "lab",
      });
      send(lab, "inventory", "stock:", {
        code: "T1",
        name: "Toner",
        minimum: "1",
        quantity: "2",
      });
      expect(() =>
        send(lab, "inventory", "stockMovement:", {
          quantity: "3",
          type: "Consume",
          reason,
        }),
      ).toThrow(/stock/);
      send(lab, "inventory", "stockMovement:", {
        quantity: "1",
        type: "Consume",
        reason,
      });
      expect(JSON.stringify(overview(state, lab, now))).toContain("Low stock");
      const usage = { hours: "16", seats: "40", reason, date: day };
      send(lab, "inventory", "usage:", usage);
      expect(() => send(lab, "inventory", "usage:", usage)).toThrow(/capacity/);
    });
    it("restricts confidential versions and hides pending or rejected revisions", () => {
      const { view, send } = setup();
      const doc = {
        title: "Sample",
        year: "2026-27",
        category: "Policy",
        summary: "Sample document",
        audience: "Confidential",
      };
      send(docs, "documents", "document", doc, now, proof);
      send(hod, "documents", "documentReview:", yes);
      expect(view(office, "documents").downloads.size).toBe(0);
      send(
        docs,
        "documents",
        "document",
        { ...doc, audience: "Department" },
        now,
        proof,
      );
      expect(view(s, "documents").downloads.size).toBe(0);
      send(hod, "documents", "documentReview:", yes);
      const item = view(s, "documents").all("document")[1];
      send(
        docs,
        "documents",
        "revisionDoc:" + item.id,
        { summary: "Replacement" },
        now,
        proof,
      );
      expect(view(s, "documents").downloads.size).toBe(1);
      send(hod, "documents", "documentReview:", yes);
      expect(view(s, "documents").downloads.size).toBe(2);
    });
    it("renders a QR PDF, reveals only minimal status and disables revoked downloads", async () => {
      const { send, state, view } = setup();
      send(hod, "documents", "letterhead", header);
      send(s, "documents", "requestLetter", {
        type: "Recommendation letter",
        purpose: "Sample",
      });
      expect(view(docs, "documents").screen.tables).toHaveLength(0);
      send(hod, "documents", "letterDecision:", {
        ...yes,
        body: "Recommended for the synthetic programme.",
      });
      const cert = Array.from(view(s, "documents").downloads.values())[0]
        .certificate!;
      expect(view(other, "documents").downloads.size).toBe(0);
      const pdf = await renderLetter(cert, "http://127.0.0.1:3000");
      expect((await PDFDocument.load(pdf.bytes)).getPageCount()).toBe(1);
      expect(verification(state, cert.id)).toEqual({
        status: "Valid sample",
        number: cert.number,
        type: cert.type,
        date: day,
      });
      send(hod, "documents", "revokeLetter:", { reason });
      expect(view(s, "documents").downloads.size).toBe(0);
      expect(verification(state, cert.id)?.status).toBe("Revoked");
      expect(verification(state, "fake")).toBeNull();
    });
    it("automatically issues verified awards only with a policy and handles authorized batch issuance", () => {
      const { send, view } = setup();
      send(hod, "documents", "letterhead", header);
      send(
        s,
        "activities",
        "achievement",
        { category: "Patent", title: "Sample", body: "Description", date: day },
        now,
        proof,
      );
      expect(view(s, "documents").downloads.size).toBe(0);
      send(hod, "activities", "verifyAchievement:", { ...yes, points: "5" });
      expect(view(s, "documents").downloads.size).toBe(1);
      send(hod, "documents", "bulkLetters", {
        holders: "S1,S2",
        type: "Participation certificate",
        body: "Participated in the test event.",
        reason,
      });
      expect(view(s, "documents").downloads.size).toBe(2);
      expect(view(other, "documents").downloads.size).toBe(1);
    });
  });
}
