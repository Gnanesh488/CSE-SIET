import { describe, it, expect } from "vitest";
import {
  sample,
  workload,
  subjectFields,
  courseAccess,
} from "@/shared/courses";
import { example } from "@/shared/academics";
import {
  courseView,
  changeCourses,
  protectReferences,
} from "@/server/courses/service";
import { empty, type Actor } from "@/server/records/register";
import type { Role } from "@/server/auth/domain";
import { CSE, type State } from "@/server/auth/policy";
function actor(role: Role, id: string = role): Actor {
  const active = {
    id,
    role,
    department: role === "admin" ? null : CSE,
    scope: role === "coordinator" ? "courses:prepare" : undefined,
  };
  return {
    active,
    account: {
      identifier: id,
      id,
      name: id,
      hash: "",
      salt: "",
      grants: [active],
    },
  };
}
const planner = actor("coordinator"),
  hod = actor("hod"),
  student = actor("student", "S1");
const now = Date.parse("2026-10-01T09:00:00Z");
type Body = Record<string, unknown>;
function setup() {
  const register = empty();
  for (const id of ["S1", "S2", "S3", "F1", "F2", "F3", "F4"]) {
    const learner = id.startsWith("S");
    register.people.push({
      kind: learner ? "student" : "faculty",
      id,
      owner: id,
      data: {
        name: id,
        identifier: id,
        status: "active",
        joined: "2020-01-01",
        semester: id === "S3" ? "5" : "3",
        batch: "TEST-2024",
        scheme: "TEST-24",
        section: "A",
        year: "2024",
      },
      contact: { email: "restricted" },
      revision: 1,
      history: [],
    });
  }
  const state: State = {
    register,
    accounts: [],
    audit: [],
    academics: {
      revision: 6,
      entries: (["year", "scheme", "batch"] as const).map((kind) => ({
        kind,
        id: kind,
        code: example[kind].code,
        version: 1,
        status: "approved",
        at: now,
        data:
          kind === "batch"
            ? { ...example.batch, scheme: "scheme" }
            : example[kind],
      })),
    },
  };
  function run(by: Actor, body: Body) {
    const copy = structuredClone(state);
    changeCourses(
      copy,
      by,
      {
        revision: state.courses?.revision ?? 0,
        action: "submit",
        note: "Verified",
        ...body,
      },
      now,
    );
    Object.assign(state, copy);
    return state.courses!.requests.at(-1)!.id;
  }
  const accept = (id: string) =>
    run(hod, { action: "approve", reason: "Checked", id });
  function publish(input: Body, by = planner) {
    accept(run(by, input));
  }
  function subject(patch: Body = {}) {
    publish({
      kind: "subjects",
      scheme: "scheme",
      rows: [{ ...sample, ...patch }],
    });
    return state.courses!.subjects.at(-1)!.id;
  }
  const duties = [
    { part: "L", lab: "", hours: 3, faculty: "F1" },
    { part: "P", lab: "G1", hours: 2, faculty: "F2" },
    { part: "P", lab: "G2", hours: 2, faculty: "F3" },
  ];
  const allocation = (id: string) => ({
    kind: "allocation",
    subject: id,
    year: "year",
    batch: "batch",
    sections: ["A"],
    duties,
  });
  function offer(id = subject()) {
    publish(allocation(id));
    return state.courses!.offers.at(-1)!.id;
  }
  const enrol = (id: string) =>
    publish({
      kind: "enrolment",
      offer: id,
      seats: [
        { student: "S1", lab: "G1", backlog: false },
        { student: "S2", lab: "G2", backlog: false },
      ],
    });
  return {
    state,
    run,
    accept,
    publish,
    subject,
    offer,
    allocation,
    duties,
    enrol,
    view: (a: Actor, time = now) => courseView(state, a, time),
  };
}
describe("CSE course publication and access", () => {
  it("restricts grants, self-review, stale writes and rejected requests", () => {
    const f = setup();
    expect(courseAccess({ ...planner.active, scope: "other" })).toBeNull();
    expect(
      courseAccess({ ...hod.active, department: { ...CSE, id: "elsewhere" } }),
    ).toBeNull();
    const body = { kind: "subjects", scheme: "scheme", rows: [sample] };
    for (const a of [
      student,
      actor("faculty"),
      actor("admin"),
      actor("mentor"),
    ])
      expect(() => f.run(a, body)).toThrow();
    const id = f.run(hod, body);
    expect(() => f.accept(id)).toThrow(/independent/);
    expect(() => f.run(planner, { ...body, revision: 0 })).toThrow(/changed/);
    f.run(actor("hod", "HOD2"), { action: "reject", reason: "Revise", id });
    expect(f.view(student).subjects).toEqual([]);
    expect(() => f.accept(id)).toThrow();
  });
  it.each([
    { iaMin: "51" },
    { category: "Theory" },
    { credits: "4.1" },
    { mapping: "CO3,PO4,2" },
    { group: "NO" },
    { prerequisites: "Missing" },
    { L: "-1" },
    { outcomes: "CO1: A\nCO1: B" },
  ])("rejects inconsistent subjects %s", (patch) => {
    expect(() => setup().subject(patch)).toThrow();
  });
  it("publishes CSV subjects atomically with in-order prerequisites", () => {
    const f = setup(),
      keys = Object.keys(subjectFields);
    const row = (d: Record<string, string>) =>
      keys.map((k) => '"' + d[k] + '"').join(",");
    const csv = [
      keys.join(","),
      row(sample),
      row({
        ...sample,
        code: "SYN401",
        semester: "4",
        prerequisites: "SYN301",
      }),
    ].join("\n");
    const batch = { kind: "subjects", scheme: "scheme", csv };
    expect(() =>
      f.run(planner, { ...batch, csv: csv + "\n" + row(sample) }),
    ).toThrow(/Duplicate/);
    expect(f.view(hod).subjects).toHaveLength(0);
    f.publish(batch);
    expect(f.view(student).subjects).toHaveLength(2);
    expect(() => f.subject()).toThrow(/Duplicate/);
  });
  it("checks all sections, split hours and staff on approval", () => {
    const f = setup(),
      base = f.allocation(f.subject());
    expect(() => f.run(planner, { ...base, sections: ["A", "C"] })).toThrow();
    expect(() =>
      f.run(planner, { ...base, duties: f.duties.slice(1) }),
    ).toThrow(/Split/);
    expect(() =>
      f.run(planner, { ...base, duties: [...f.duties, f.duties[0]] }),
    ).toThrow(/Duplicate/);
    const id = f.run(planner, base);
    expect(() => f.run(planner, base)).toThrow(/already/);
    const person = f.state.register!.people.find((p) => p.id === "F1")!;
    person.data.status = "departed";
    expect(() => f.accept(id)).toThrow(/active/);
    expect(f.view(hod).offers).toHaveLength(0);
  });
  it("computes weekly teaching shares for two sections without double counting", () => {
    const f = setup(),
      base = f.allocation(f.subject());
    const duties = [
      { ...f.duties[0], hours: 1 },
      { ...f.duties[0], hours: 2, faculty: "F4" },
      ...f.duties.slice(1),
    ];
    f.publish({ ...base, sections: ["A", "B"], duties });
    expect(workload(f.view(hod), "2026-10-01").map((x) => x.total)).toEqual([
      2, 4, 4, 4,
    ]);
    expect(workload(f.view(hod), "2027-02-01")).toEqual([]);
  });
  it("limits student, faculty, substitute and administrator projections", () => {
    const f = setup(),
      offer = f.offer();
    f.enrol(offer);
    const see = (id: string, t = now) =>
      f.view(actor("faculty", id), t).students.map((x) => x.id);
    expect(see("F2")).toEqual(["S1"]);
    expect(see("F1")).toEqual(["S1", "S2"]);
    expect(see("F2", now + 100 * 86400000)).toEqual([]);
    const sub = {
      kind: "substitution",
      offer,
      index: 1,
      faculty: "F4",
      start: "2026-10-01",
      end: "2026-10-02",
    };
    f.publish(sub);
    expect(see("F2")).toEqual([]);
    expect(see("F4")).toEqual(["S1"]);
    expect(see("F4", now + 2 * 86400000)).toEqual([]);
    expect(see("F2", now + 2 * 86400000)).toEqual(["S1"]);
    expect(() => f.publish(sub)).toThrow(/coverage/);
    expect(JSON.stringify(f.view(student))).not.toContain("S2");
    expect(JSON.stringify(f.view(hod))).not.toContain("restricted");
    expect(f.view(actor("admin")).offers).toHaveLength(0);
    const next = structuredClone(f.state);
    next.register!.people[0].archived = true;
    expect(() => protectReferences(f.state, next)).toThrow();
  });
  it("removes stale roster access on section changes and allows a new assignment", () => {
    const f = setup(),
      subject = f.subject();
    f.publish({ ...f.allocation(subject), sections: ["A", "B"] });
    const [a, b] = f.state.courses!.offers;
    f.enrol(a.id);
    f.state.register!.people[0].data.section = "B";
    expect(f.view(actor("faculty", "F1")).students.map((p) => p.id)).toEqual([
      "S2",
    ]);
    expect(f.view(student).offers).toHaveLength(0);
    f.publish({
      kind: "enrolment",
      offer: b.id,
      seats: [{ student: "S1", lab: "G1", backlog: false }],
    });
    expect(f.view(student).offers.map((x) => x.id)).toEqual([b.id]);
    expect(f.view(hod).offers[0].seats).toHaveLength(2);
  });
  it("checks electives against the signed-in owner and rejects conflicts", () => {
    const f = setup();
    const create = (code: string) =>
      f.offer(
        f.subject({ code, classification: "Open elective", group: "OE" }),
      );
    const a = create("OE1"),
      b = create("OE2");
    expect(f.view(student).choices).toHaveLength(2);
    f.publish(
      { kind: "elective", offer: a, student: "S2", lab: "G1" },
      student,
    );
    expect(f.view(student).offers[0].seats[0].student).toBe("S1");
    expect(() =>
      f.publish({ kind: "elective", offer: b, lab: "G1" }, student),
    ).toThrow();
    expect(f.view(student).choices).toHaveLength(0);
  });
  it("enforces backlog policy, lab membership, closure and archives", () => {
    const f = setup(),
      offer = f.offer(),
      target = f.state.courses!.subjects[0].id;
    const add = (lab: string, backlog = true) =>
      f.publish({
        kind: "enrolment",
        offer,
        seats: [{ student: "S3", lab, backlog }],
      });
    expect(() => add("G1", false)).toThrow();
    expect(() => add("G4")).toThrow();
    f.state.academics!.entries[1].data = {
      ...example.scheme,
      registration: "Disabled",
    };
    expect(() => add("G1")).toThrow();
    f.state.academics!.entries[1].data = example.scheme;
    add("G1");
    expect(() => f.publish({ kind: "archive", target })).toThrow();
    f.publish({ kind: "close", target: offer });
    f.publish({ kind: "archive", target });
    expect(f.view(hod).offers[0].seats).toHaveLength(1);
    expect(f.view(student).subjects[0].archived).toBe(true);
  });
});
