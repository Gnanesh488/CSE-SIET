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

import {
  timetable,
  personalNotices,
  changeSchedule,
  guardWeeks,
  weekOf,
} from "@/server/timetable/service";
import { duties, evaluate, cleanPlan } from "@/server/timetable/engine";
import {
  fresh,
  type Plan,
  type Slot,
  monday,
  timetableAccess,
} from "@/shared/timetable";
import { spreadsheet, importSlots } from "@/server/timetable/excel";
const scheduler = actor("coordinator", "scheduler");
scheduler.active.scope = "timetable:prepare";
const week = "2026-10-05";
function scheduled() {
  const f = setup(),
    id = f.offer();
  f.enrol(id);
  const state = f.state;
  const view = (who: Actor) => timetable(state, who, week, now);
  const run = (who: Actor, action: string, plan?: Plan, extra: Body = {}) =>
    changeSchedule(
      state,
      who,
      {
        week,
        revision: view(who).revision,
        action,
        plan,
        reason: "Reviewed",
        note: "Draft",
        ...extra,
      },
      now,
    );
  const slot = (index = 0, overrides: Partial<Slot> = {}): Slot => ({
    duty: id + "." + index,
    date: week,
    room: index ? "LAB1" : "C101",
    start: "09:00",
    end: "10:00",
    kind: "Regular",
    reason: "",
    ...overrides,
  });
  const refs = duties(state, week);
  const testPlan = (rows: Slot[], other: Partial<Plan> = {}) =>
    evaluate({ ...fresh(), ...other, rows }, week, refs);
  const generate = () => run(scheduler, "suggest", fresh())!.plan;
  return { f, state, id, view, run, refs, slot, testPlan, generate };
}
describe("P1.6 weekly planning and publication", () => {
  it("scopes the editor and rejects invalid date boundaries and stale versions", () => {
    const { run, slot } = scheduled();
    expect(monday("2027-01-03")).toBe("2026-12-28");
    expect(() => weekOf("2026-02-29", now)).toThrow();
    expect(timetableAccess(planner.active)).toBeNull();
    expect(
      timetableAccess({
        ...scheduler.active,
        department: { ...CSE, id: "other" },
      }),
    ).toBeNull();
    const plan = { ...fresh(), rows: [slot()] };
    expect(() => run(student, "save", plan)).toThrow();
    expect(() => run(hod, "save", plan)).toThrow();
    expect(() =>
      run(scheduler, "save", plan, { week: "2026-08-03" }),
    ).toThrow();
    run(scheduler, "save", plan);
    expect(() => run(scheduler, "save", plan, { revision: 0 })).toThrow(
      /Reload/,
    );
  });
  it.each([
    ["09:00", "11:15"],
    ["10:00", "12:15"],
    ["09:01", "10:00"],
  ])("preserves breaks and period boundaries %s–%s", (start, end) => {
    const { slot, testPlan } = scheduled();
    expect(() => testPlan([slot(0, { start, end })])).toThrow(/consecutive/);
  });
  it("checks room size, room type, availability, daily limits and weekly limits", () => {
    const { slot, testPlan } = scheduled();
    expect(() => testPlan([slot()], { rooms: "C101 classroom 1" })).toThrow(
      /capacity/,
    );
    expect(() => testPlan([slot(1, { room: "C101" })])).toThrow(/laboratory/);
    for (const block of [
      "Mon 09:30-10:30 room C101",
      "Mon 08:00-10:00 faculty F1",
    ])
      expect(() => testPlan([slot()], { blocks: block })).toThrow(
        /unavailable/,
      );
    expect(() => testPlan([slot(0, { end: "11:00" })], { limit: 1 })).toThrow(
      /Daily/,
    );
    expect(() =>
      testPlan([slot(1, { end: "11:00" }), slot(1, { date: "2026-10-06" })]),
    ).toThrow(/weekly/);
    expect(() =>
      cleanPlan({ ...fresh(), rows: [slot(0, { start: "31:00" })] }),
    ).toThrow();
  });
  it("distinguishes simultaneous labs from room, class, roster and faculty conflicts", () => {
    const { slot, testPlan, refs, id } = scheduled();
    const rooms = "C101 classroom 30\nLAB1 lab 25\nLAB2 lab 35";
    expect(() => testPlan([slot(1), slot(2)])).toThrow(/Room conflict/);
    expect(() => testPlan([slot(0), slot(1)])).toThrow(/Section/);
    const labs = [slot(1), slot(2, { room: "LAB2" })];
    expect(testPlan(labs, { rooms }).lessons).toHaveLength(2);
    const other = refs.get(id + ".2")!;
    other.section = "Other";
    other.students.add("S1");
    expect(() => testPlan(labs, { rooms })).toThrow(/student conflict/);
    other.staff.set(week, "F2");
    expect(() => testPlan(labs, { rooms })).toThrow(/Faculty conflict/);
  });
  it("uses calendar holidays and makeup days, and records cancelled hours separately", () => {
    const { slot, state } = scheduled();
    const w = "2026-11-02",
      refs = duties(state, w);
    const plan = { ...fresh(), rows: [slot(0, { date: w })] };
    expect(() => evaluate(plan, w, refs)).toThrow(/holiday/);
    plan.rows[0].kind = "Cancelled";
    plan.rows[0].reason = "Holiday";
    expect(evaluate(plan, w, refs).issues[0]).toMatch(/unplaced/);
    plan.rows = [
      slot(0, { date: "2026-11-07", kind: "Rescheduled", reason: "Makeup" }),
    ];
    expect(evaluate(plan, w, refs).lessons).toHaveLength(1);
  });
  it("generates bounded suggestions with full lab blocks and returns infeasible duties", () => {
    const { generate, view, run } = scheduled();
    const plan = generate();
    const labs = plan.rows.filter((x) => x.room === "LAB1");
    expect(labs).toHaveLength(2);
    expect(
      labs.map(
        (x) =>
          Date.parse(x.date + "T" + x.end + "Z") -
          Date.parse(x.date + "T" + x.start + "Z"),
      ),
    ).toEqual([7200000, 7200000]);
    expect(view(student).lessons).toHaveLength(0);
    expect(view(hod).revision).toBe(0);
    const partial = run(scheduler, "suggest", {
      ...fresh(),
      rooms: "C101 classroom 60",
    })!;
    expect(partial.issues).toHaveLength(2);
    run(scheduler, "submit", partial.plan);
    expect(() => run(hod, "publish")).toThrow(/acknowledge/);
    run(hod, "return");
    expect(view(student).published).toBe(0);
    run(scheduler, "submit", partial.plan);
    run(hod, "publish", undefined, { acceptShortfall: true });
    expect(view(student).published).toBe(4);
  });
  it("excludes private draft information and reveals only assigned lab or section sessions", () => {
    const { generate, run, view } = scheduled();
    const plan = generate();
    run(scheduler, "submit", plan);
    expect(() => run(actor("hod", "scheduler"), "publish")).toThrow();
    expect(() => run(scheduler, "save", plan)).toThrow();
    expect(view(student).versions).toEqual([]);
    run(hod, "publish");
    expect(view(student).lessons).toHaveLength(4);
    expect(view(student).lessons.map((x) => x.lab)).not.toContain("G2");
    expect(view(actor("faculty", "F3")).lessons).toHaveLength(1);
    expect(view(actor("faculty", "F4")).lessons).toHaveLength(0);
    plan.rows[0].kind = "Cancelled";
    plan.rows[0].reason = "Confidential explanation";
    run(scheduler, "submit", plan);
    expect(view(student).published).toBe(2);
    run(hod, "publish", undefined, { acceptShortfall: true });
    expect(view(student).lessons.some((x) => x.kind === "Cancelled")).toBe(
      true,
    );
    expect(JSON.stringify(view(student))).not.toContain("Confidential");
    expect(view(hod).versions[1].snapshot?.[0].kind).toBe("Regular");
  });
  it("revalidates before HOD publication and guards against double-booked substitutes", () => {
    const { state, generate, run, id, view } = scheduled();
    const plan = generate();
    plan.rooms += "\nLAB2 lab 30";
    const g1 = plan.rows.find((x) => x.duty === id + ".1")!;
    const g2 = plan.rows.find((x) => x.duty === id + ".2")!;
    Object.assign(g2, {
      room: "LAB2",
      date: g1.date,
      start: g1.start,
      end: g1.end,
    });
    run(scheduler, "submit", plan);
    const cover = {
      offer: id,
      index: 1,
      start: week,
      end: "2026-10-11",
      faculty: "F4",
    };
    state.courses!.covers.push(cover);
    expect(() => run(hod, "publish")).toThrow(/changed/);
    run(hod, "return");
    run(scheduler, "submit", plan);
    run(hod, "publish");
    expect(view(actor("faculty", "F4")).lessons).toHaveLength(1);
    state.courses!.covers[0].faculty = "F3";
    expect(() => guardWeeks(state, now)).toThrow(/conflict/);
  });
  it("notifies only affected people once per week and never for draft changes", () => {
    const { state, generate, run } = scheduled();
    const plan = generate();
    run(scheduler, "submit", plan);
    expect(personalNotices(state, student)).toEqual([]);
    run(hod, "publish");
    expect(personalNotices(state, student)).toHaveLength(1);
    expect(personalNotices(state, actor("faculty", "F4"))).toEqual([]);
    expect(personalNotices(state, actor("faculty", "F1"))[0].week).toBe(week);
    expect(personalNotices(state, actor("student", "S3"))).toEqual([]);
    plan.rows[0].kind = "Cancelled";
    plan.rows[0].reason = "Private";
    run(scheduler, "submit", plan);
    run(hod, "publish", undefined, { acceptShortfall: true });
    expect(personalNotices(state, student)).toEqual([
      { week, at: now, version: 4 },
    ]);
    expect(personalNotices(state, actor("student", "S2"))[0].version).toBe(2);
  });
  it("round-trips literal Excel plans and restricts planning downloads", async () => {
    const { run, generate, view } = scheduled(),
      plan = generate();
    run(scheduler, "save", plan);
    const buffer = await spreadsheet(view(scheduler), true);
    expect(await importSlots(Buffer.from(buffer))).toEqual(plan.rows);
    await expect(spreadsheet(view(student), true)).rejects.toThrow();
  });
});
