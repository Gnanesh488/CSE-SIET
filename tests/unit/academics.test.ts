import { it, describe, expect } from "vitest";
import {
  example,
  dayType,
  teachingDays,
  approved,
  type Kind,
} from "@/shared/academics";
import { validate } from "@/server/academics/validation";
import {
  changeCatalogue,
  showCatalogue,
  checkPreview,
  checkRecordWrites,
  localDay,
  annotate,
} from "@/server/academics/catalogue";
import type { Role } from "@/server/auth/domain";
import { CSE, type State } from "@/server/auth/policy";
import { project, type Actor } from "@/server/records/register";
import type { Report, Fields } from "@/shared/records";
const now = Date.parse("2026-12-28T12:00:00Z");
function actor(role: Role, id: string = role, scope?: string): Actor {
  const active = {
    id,
    role,
    scope,
    department:
      role === "admin"
        ? null
        : scope === "handover:send"
          ? { ...CSE, id: "synthetic-first-year" }
          : CSE,
  };
  return {
    account: {
      id,
      identifier: id,
      name: "Practice",
      hash: "",
      salt: "",
      grants: [active],
    },
    active,
  };
}
const hod = actor("hod"),
  prep = actor("coordinator", "prep", "academics:prepare"),
  student = actor("student"),
  sender = actor("office", "fy", "handover:send");
function fixture() {
  const state: State = { accounts: [], audit: [] };
  function apply(who: Actor, input: Record<string, unknown>) {
    const copy = structuredClone(state);
    changeCatalogue(
      copy,
      who,
      { revision: state.academics?.revision ?? 0, ...input },
      now,
    );
    Object.assign(state, copy);
    return state.academics!.entries.at(-1)!;
  }
  const submit = (kind: Kind, data = example[kind], who = prep) =>
    apply(who, { action: "submit", kind, data });
  const decide = (id: string, action = "approve") =>
    apply(hod, { action, id, reason: "Verified sample" });
  const scheme = () => decide(submit("scheme").id);
  function batch() {
    const s = scheme();
    return decide(submit("batch", { ...example.batch, scheme: s.id }).id);
  }
  return { state, apply, submit, decide, scheme, batch };
}
describe("calendar and academic controls", () => {
  it("counts both terms, breaks, extra work and holidays in local dates", () => {
    const year = validate("year", example.year, []);
    expect(dayType(year, "2026-11-02")).toBe("Holiday");
    expect(dayType(year, "2026-11-07")).toBe("Extra working day");
    expect(dayType(year, "2026-11-08")).toBe("Weekly break");
    expect(teachingDays(year, "odd")).toBe(95);
    expect(teachingDays(year, "even")).toBe(90);
    expect(localDay(Date.parse("2026-12-31T18:30:00Z"))).toBe("2027-01-01");
  });
  it.each([
    { end: "2027-02-29" },
    { evenStart: "2026-12-18" },
    { holidays: "2027-08-10" },
    { week: "Mon,Mon" },
    { extra: "2026-11-02" },
    { extra: "2026-11-03" },
  ])("rejects invalid calendar %s", (patch) => {
    expect(() => validate("year", { ...example.year, ...patch }, [])).toThrow();
  });
  it.each([
    { threshold: "101" },
    { threshold: "100", comparison: "Strictly above" },
    { threshold: "3e2" },
    { pass0: "60" },
    { overall1: "101" },
    { pattern0: "4" },
    { pattern2: "30,20,40" },
    { pattern2: "0,50,50" },
    { bands: "10,A,9,pass" },
    { targets: "2,3" },
    { backlogs: "-1" },
    { scale: "7" },
    { official: "true" },
  ])("rejects invalid rule %s", (patch) => {
    expect(() =>
      validate("scheme", { ...example.scheme, ...patch }, []),
    ).toThrow();
  });
  it("blocks stale edits, overlapping calendars and self-review across roles", () => {
    const f = fixture();
    const proposal = f.submit("year");
    expect(() =>
      f.apply(actor("hod", "prep"), {
        action: "approve",
        id: proposal.id,
        reason: "test",
      }),
    ).toThrow(/different HOD/);
    expect(() =>
      f.apply(hod, { revision: 0, action: "approve", id: proposal.id }),
    ).toThrow(/changed/);
    expect(() => f.submit("year")).toThrow(/awaiting/);
    expect(() =>
      f.apply(student, { action: "approve", id: proposal.id }),
    ).toThrow();
    expect(() =>
      f.submit("year", example.year, actor("coordinator")),
    ).toThrow();
    expect(showCatalogue(f.state, student, now).entries).toHaveLength(0);
    f.decide(proposal.id);
    expect(() => f.submit("year", { ...example.year, code: "SECOND" })).toThrow(
      /already covers/,
    );
    expect(() => f.decide(proposal.id)).toThrow();
    expect(showCatalogue(f.state, student, now).entries[0]).not.toHaveProperty(
      "decision",
    );
  });
  it("keeps older assignments pinned despite effective dates and rejected revisions", () => {
    const f = fixture(),
      batch = f.batch();
    const changed = {
      ...example.scheme,
      effective: "2025-01-01",
      threshold: "77",
    };
    f.decide(f.submit("scheme", changed).id, "reject");
    const next = f.decide(f.submit("scheme", changed).id);
    expect(next.version).toBe(3);
    expect(
      approved(f.state.academics!.entries, "scheme", "TEST-24", "2024-12-31")
        ?.id,
    ).toBe(batch.data.scheme);
    expect(approved(f.state.academics!.entries, "scheme", "TEST-24")?.id).toBe(
      next.id,
    );
    expect(batch.data.scheme).not.toBe(next.id);
    expect(() =>
      f.submit("batch", { ...example.batch, scheme: next.id }),
    ).toThrow();
    expect(() =>
      f.submit("batch", {
        ...example.batch,
        sections: "A,a",
        scheme: batch.data.scheme,
      }),
    ).toThrow();
    expect(f.state.audit).toHaveLength(8);
  });
  it("restricts handovers and creates exactly one matched CSE student after approval", () => {
    const f = fixture();
    expect(() => f.submit("handover")).toThrow();
    const handover = f.submit("handover", example.handover, sender);
    expect(() => f.decide(handover.id)).toThrow(/matching batch/);
    expect(f.state.register).toBeUndefined();
    for (const other of [
      prep,
      actor("admin"),
      student,
      actor("office", "other", "handover:send"),
    ])
      expect(showCatalogue(f.state, other, now).entries).toHaveLength(0);
    const b = f.batch();
    f.decide(handover.id);
    expect(f.state.register?.people).toHaveLength(1);
    expect(f.state.register?.people[0].data.semester).toBe("3");
    expect(
      annotate(project(f.state.register!, hod), f.state, now).people[0]
        .assignment,
    ).toContain("TEST-24 v1");
    expect(() => f.submit("handover", example.handover, sender)).toThrow(
      /already/,
    );
    const conflict = f.submit("batch", {
      ...b.data,
      effective: "2026-03-01",
      sections: "B",
    });
    expect(() => f.decide(conflict.id)).toThrow(/conflict/);
    expect(showCatalogue(f.state, sender, now).entries).toHaveLength(1);
  });
  it("checks import previews, first year and changes against the assigned version", () => {
    const f = fixture();
    f.batch();
    f.decide(f.submit("handover", example.handover, sender).id);
    const d = f.state.register!.people[0].data;
    const preview: Report = {
      errors: [],
      rows: [
        { ...d, semester: "1" },
        { ...d, scheme: "Other" },
        { ...d, section: "Q" },
        d,
      ],
    };
    checkPreview(preview, f.state, now);
    expect(preview.errors.map((e) => e.row)).toEqual([2, 3, 4]);
    const after = structuredClone(f.state);
    const person = after.register!.people[0];
    person.revision++;
    const change = (patch: Fields) => {
      person.data = { ...d, ...patch };
      checkRecordWrites(f.state, after, now);
    };
    expect(() => change({ year: "2023" })).toThrow(/assigned/);
    expect(() => change({ section: "B" })).not.toThrow();
    expect(() => change({ batch: "unassigned" })).toThrow(/assigned/);
    person.data = { ...d, semester: "2" };
    expect(project(after.register!, hod).people).toHaveLength(0);
  });
});
