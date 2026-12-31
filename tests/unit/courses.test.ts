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

import { attendance, record } from "@/server/attendance/service";
import { forecast, DAY, latest, reports } from "@/shared/attendance";
import { template, parseMarks, workbook } from "@/server/attendance/excel";
const periodTime = Date.parse("2026-10-05T10:01:00+05:30");
function registerFixture() {
  const f = scheduled();
  const plan = f.generate();
  f.run(scheduler, "submit", plan);
  f.run(hod, "publish");
  const teacher = actor("faculty", "F2");
  const view = (who = teacher, at = periodTime) => attendance(f.state, who, at);
  const sheet = () => view().sheets[0];
  const op = (marks: Record<string, string> = { S1: "PA" }) => ({
    action: "submit",
    base: sheet().base,
    session: sheet().id,
    key: crypto.randomUUID(),
    marks,
    reason: "Checked list",
  });
  const apply = (body: Body, who = teacher, at = periodTime) =>
    record(f.state, who, body, at);
  return { ...f, view, sheet, teacher, op, apply, plan };
}
describe("P1.7 attendance and reconciliation", () => {
  it("authorizes linked roles and hides all classmates and contact fields", () => {
    const { view, sheet } = registerFixture();
    expect(sheet().periods).toHaveLength(2);
    expect(sheet().roster.map((x) => x.id)).toEqual(["S1"]);
    expect(view(actor("faculty", "F4")).sheets).toEqual([]);
    expect(view(actor("student", "S3")).sheets).toEqual([]);
    expect(JSON.stringify(view(student))).not.toMatch(/S2|restricted/);
    for (const role of [
      "admin",
      "coordinator",
      "lab",
      "office",
      "mentor",
    ] as const)
      expect(() => view(actor(role))).toThrow();
  });
  it("rejects future, incomplete, unknown, unauthorized and forged records", () => {
    const { op, apply, sheet, teacher } = registerFixture();
    expect(() => apply(op(), teacher, sheet().opens - 1)).toThrow(/started/);
    for (const marks of [
      {},
      { S1: "P" },
      { S1: "PX" },
      { S2: "PP" },
      { S1: "PA", S2: "AA" },
    ])
      expect(() => apply(op(marks as Record<string, string>))).toThrow();
    for (const a of [student, hod, actor("faculty", "F1")])
      expect(() => apply(op(), a)).toThrow();
  });
  it("accepts exactly one copy and preserves server time during retry after locking", () => {
    const { op, apply, sheet, teacher, view } = registerFixture(),
      first = op();
    expect(apply(first)).toBe("applied");
    expect(apply(first, teacher, periodTime + DAY)).toBe("duplicate");
    expect(() => apply({ ...first, marks: { S1: "PP" } })).toThrow(
      /already used/,
    );
    expect(() => apply({ ...first, key: crypto.randomUUID() })).toThrow(
      /Conflict/,
    );
    expect(sheet().history).toHaveLength(1);
    expect(reports(view(student)).summary[0]).toMatchObject({
      total: 2,
      present: 1,
      percent: "50.00%",
      status: "Shortage",
    });
    expect(reports(view(student)).absences).toHaveLength(1);
  });
  it("anchors edits to first submission and routes locked changes through independent review", () => {
    const { op, apply, sheet, teacher, view } = registerFixture();
    apply(op());
    apply(op({ S1: "AA" }), teacher, periodTime + DAY - 1);
    const deadline = periodTime + DAY;
    expect(sheet().due).toBe(deadline);
    expect(() => apply(op(), teacher, deadline)).toThrow(/Locked/);
    apply({ ...op(), action: "request" }, teacher, deadline);
    const decision = {
      ...op(),
      ticket: view(hod).tickets[0].id,
      action: "approve",
    };
    expect(() => apply(decision, actor("hod", "F2"), deadline)).toThrow(
      /independent/,
    );
    apply(decision, hod, deadline);
    expect(latest(sheet())).toEqual({ S1: "PA" });
    expect(sheet().history).toHaveLength(3);
    expect(
      view(student)
        .sheets.find((s) => s.id === sheet().id)!
        .history.at(-1)?.reason,
    ).toBe("");
  });
  it("restricts discrepancy claims to one's own marks and preserves rejected records", () => {
    const { op, apply, sheet, view } = registerFixture();
    apply(op());
    expect(() =>
      apply({ ...op({ S2: "AA" }), action: "request" }, student),
    ).toThrow();
    apply({ ...op({ S1: "PP" }), action: "request" }, student);
    expect(view().tickets).toHaveLength(0);
    apply({ ...op(), action: "reject", ticket: view(hod).tickets[0].id }, hod);
    expect(view(student).tickets[0].status).toBe("Rejected");
    expect(latest(sheet())).toEqual({ S1: "PA" });
  });
  it("blocks stale timetable and roster changes, and protects conducted periods", () => {
    const { op, apply, run, plan, state, sheet } = registerFixture();
    const old = op();
    run(scheduler, "submit", plan);
    run(hod, "publish");
    expect(() => apply(old)).toThrow(/Conflict/);
    const second = op();
    state.register!.people.find((p) => p.id === "S1")!.data.status = "inactive";
    expect(() => apply(second)).toThrow();
    state.register!.people.find((p) => p.id === "S1")!.data.status = "active";
    apply(op());
    run(scheduler, "submit", {
      ...plan,
      rows: plan.rows.filter((x) => x.duty !== sheet().duty),
    });
    expect(() =>
      run(hod, "publish", undefined, { acceptShortfall: true }),
    ).toThrow(/conducted/);
  });
  it("requires approval for missed submissions and excludes unrecorded lessons", () => {
    const { op, apply, sheet, teacher, view } = registerFixture();
    expect(reports(view()).summary[0].status).toBe("No classes");
    const due = sheet().due;
    expect(() => apply(op(), teacher, due)).toThrow(/Locked/);
    apply({ ...op(), action: "request" }, teacher, due);
    expect(sheet().history).toHaveLength(0);
    apply(
      { ...op(), action: "approve", ticket: view(hod).tickets[0].id },
      hod,
      due,
    );
    expect(sheet().history).toHaveLength(1);
  });
  it("validates versioned Excel templates and exports actuals", async () => {
    const { op, apply, sheet, view } = registerFixture();
    apply(op());
    const bytes = Buffer.from(await template(sheet()));
    expect(await parseMarks(sheet(), bytes)).toEqual({ S1: "PA" });
    apply(op({ S1: "PP" }));
    await expect(parseMarks(sheet(), bytes)).rejects.toThrow(/latest template/);
    expect(
      (
        await workbook(view(student), {
          from: "",
          to: "",
          offer: "",
          student: "",
        })
      ).byteLength,
    ).toBeGreaterThan(500);
  });
  it("keeps scheme-approved credit separate and requires HOD review", () => {
    const { op, apply, state, sheet, view } = registerFixture();
    const scheme = state.academics!.entries.find((e) => e.id === "scheme")!;
    scheme.data = {
      ...scheme.data,
      adjustment: "Separately approved adjustment",
    };
    apply(op());
    const credit = () => ({
      ...op({ S1: "PP" }),
      action: "request",
      adjustment: true,
      reason: "OD decision reference A1",
    });
    expect(() => apply({ ...credit(), marks: { S1: "AA" } })).toThrow(
      /presence/,
    );
    expect(() => apply(credit(), student)).toThrow();
    apply(credit());
    expect(reports(view(student)).summary[0].credited).toBe(1);
    apply({ ...op(), action: "approve", ticket: view(hod).tickets[0].id }, hod);
    expect(latest(sheet())).toEqual({ S1: "PA" });
    expect(reports(view(student)).summary[0]).toMatchObject({
      actual: "50.00%",
      percent: "100.00%",
      credited: 2,
      present: 1,
    });
    expect(reports(view(student)).absences).toHaveLength(1);
  });
  it("rejects adjustments under actual-only rules and late offline writes after approval", () => {
    const { op, apply, teacher, sheet, view } = registerFixture();
    const due = sheet().due;
    apply({ ...op(), action: "request" }, teacher, due);
    apply(
      { ...op(), action: "approve", ticket: view(hod).tickets[0].id },
      hod,
      due,
    );
    expect(() =>
      apply(
        { ...op({ S1: "PP" }), action: "request", adjustment: true },
        teacher,
        due + 1,
      ),
    ).toThrow();
    expect(() => apply(op({ S1: "PP" }), teacher, due + 1)).toThrow(/Locked/);
  });
  it("calculates strict, inclusive, unreachable, and empty cases without rounded comparisons", () => {
    const rule = {
      comparison: "At least",
      threshold: "80",
      adjustment: "Actual only",
    };
    expect(forecast(rule, 0, 0, 0)).toMatchObject({
      percent: "—",
      status: "No classes",
      allowable: null,
    });
    expect(forecast(rule, 4, 5, 5)).toMatchObject({ allowable: 1, needed: 0 });
    expect(
      forecast({ ...rule, comparison: "Strictly above" }, 4, 5, 5),
    ).toMatchObject({ allowable: 0, needed: 1, status: "Shortage" });
    expect(forecast({ ...rule, threshold: "100" }, 4, 5, 7).needed).toBeNull();
    expect(forecast(rule, 2, 4, 2)).toMatchObject({
      needed: 6,
      allowable: null,
    });
    expect(() => forecast(rule, 5, 4, 2)).toThrow();
  });
});

import { assessments, changeAssessment } from "@/server/assessments/service";
import {
  calculate,
  current as grade,
  statistics,
  type Rules,
} from "@/shared/assessments";
import {
  template as markFile,
  parseMarks as markPreview,
  workbook as scoreExport,
} from "@/server/assessments/excel";
const lecturer = actor("faculty", "F1"),
  labTeacher = actor("faculty", "F2"),
  examiner = actor("coordinator", "EC");
examiner.active.scope = "assessments:review";
const score = (value: string, attempt = "Regular") => ({ value, attempt });
const pair = (left: string, right = "20") => ({
  S1: score(left),
  S2: score(right),
});
function assessmentFixture() {
  const { state } = scheduled();
  const read = (a = hod, time = now) => assessments(state, a, time).courses[0];
  const run = (a: Actor, action: string, patch: Body = {}, time = now) => {
    const next = structuredClone(state),
      course = read(a, time);
    changeAssessment(
      next,
      a,
      {
        course: course?.id,
        base: course?.base,
        index: 0,
        verified: true,
        reason: "Verified paper",
        action,
        ...patch,
      },
      time,
    );
    Object.assign(state, next);
  };
  const components = ["L", "L", "P"].map((part, i) => ({
    name: "Test " + (i + 1),
    kind: "Internal test",
    part,
    due: "2026-10-02",
    max: "50",
  }));
  const configure = () => run(hod, "configure", { components });
  return { read, run, state, components, configure };
}
describe("P1.8 exact scheme calculations", () => {
  const rule: Rules = {
    maximum: "50",
    minimum: "20",
    method: "Average",
    pattern: "",
    count: 3,
    round: "Half up",
    scale: 2,
    scheme: "Synthetic",
  };
  const compute = (values: string[], extra: Partial<Rules> = {}) =>
    calculate(
      { ...rule, ...extra },
      values.map((value, i) => ({ value, max: ["100", "50", "10"][i] })),
    );
  it("normalizes before ranking, averaging and weighting", () => {
    expect(compute(["70", "40", "9"])?.score).toBe("40.00");
    expect(
      compute(["70", "40", "9"], { method: "Best of N", pattern: "2" })?.score,
    ).toBe("42.50");
    expect(
      compute(["70", "40", "9"], { method: "Weighted", pattern: "40,30,30" })
        ?.score,
    ).toBe("39.50");
  });
  it("does not turn incomplete marks into zero or hide missing best-of attempts", () => {
    for (const v of ["Pending", "", "-1", "101", "1e2"])
      expect(
        compute([v, "40", "9"], { method: "Best of N", pattern: "2" }),
      ).toBeNull();
    expect(compute(["0", "Absent", "0"])).toEqual({
      score: "0.00",
      eligible: false,
    });
    expect(
      compute(["Exempted", "20", "4"], {
        method: "Weighted",
        pattern: "40,30,30",
      }),
    ).toEqual({ score: "20.00", eligible: true });
    expect(
      compute(["Exempted", "Exempted", "9"], {
        method: "Best of N",
        pattern: "2",
      }),
    ).toBeNull();
  });
  it.each([
    ["Half up", "3"],
    ["Half even", "2"],
    ["Truncate", "2"],
    ["Floor", "2"],
    ["Ceiling", "3"],
  ])("applies %s at the final step", (round, expected) => {
    expect(compute(["5", "2.5", "0.5"], { round, scale: 0 })?.score).toBe(
      expected,
    );
  });
});
describe("P1.8 controlled internal assessment registers", () => {
  it("limits department, coordinator, course and laboratory scope", () => {
    const { read, run, components, configure } = assessmentFixture();
    for (const a of [
      planner,
      scheduler,
      actor("admin"),
      actor("office"),
      actor("mentor"),
    ])
      expect(() => read(a)).toThrow();
    expect(read(actor("faculty", "F4"))).toBeUndefined();
    expect(() => run(lecturer, "configure", { components })).toThrow();
    expect(() =>
      run(hod, "configure", { components: components.slice(1) }),
    ).toThrow();
    configure();
    expect(read(examiner).components).toHaveLength(3);
    expect(read(lecturer).components).toHaveLength(2);
    expect(read(labTeacher).students.map((p) => p.id)).toEqual(["S1"]);
    expect(() =>
      run(labTeacher, "submit", { index: 2, entries: pair("50") }),
    ).toThrow();
    expect(() =>
      run(lecturer, "submit", { index: 2, entries: pair("50") }),
    ).toThrow();
  });
  it("hides drafts and scopes submissions, exports and private history", async () => {
    const { read, run, configure, state } = assessmentFixture();
    configure();
    run(lecturer, "draft", { entries: pair("35", "47") });
    expect(read(lecturer).components[0].rows.S1.draft?.value).toBe("35");
    expect(read(student).components[0].rows.S1.draft).toBeUndefined();
    expect(read(student).components[0].rows.S2).toBeUndefined();
    expect(() =>
      run(lecturer, "submit", { entries: pair("35", "47"), verified: false }),
    ).toThrow();
    run(lecturer, "submit", { entries: pair("35", "47") });
    expect(grade(read(student).components[0], "S1")).toMatchObject({
      value: "35",
      by: "",
      reason: "",
    });
    expect(statistics(read(student)).count).toBe(0);
    expect(() =>
      run(student, "request", { student: "S2", proposed: score("33") }),
    ).toThrow();
    expect(
      (await scoreExport(assessments(state, student, now))).byteLength,
    ).toBeGreaterThan(1500);
  });
  it("rejects partial bulk commits, invalid score syntax and conflicting writes", () => {
    const { read, run, configure } = assessmentFixture();
    configure();
    const base = read(lecturer).base;
    for (const bad of ["-1", "", " 1", "0x10", "50.001", "NaN", "1e2"])
      expect(() =>
        run(lecturer, "submit", { entries: pair("48", bad) }),
      ).toThrow();
    expect(read().components[0].rows.S1.history).toHaveLength(0);
    run(lecturer, "submit", { entries: pair("50", "0") });
    expect(() =>
      run(lecturer, "submit", { entries: pair("44", "21"), base }),
    ).toThrow(/changed/);
  });
  it("does not move the 48-hour window on correction and enforces each deadline", () => {
    const { run, configure } = assessmentFixture();
    configure();
    run(lecturer, "submit", { entries: { S1: score("11") } });
    run(
      lecturer,
      "submit",
      { entries: { S1: score("12") } },
      now + 2 * DAY - 1,
    );
    expect(() =>
      run(lecturer, "submit", { entries: { S1: score("15") } }, now + 2 * DAY),
    ).toThrow(/locked/);
    expect(() =>
      run(lecturer, "submit", { entries: { S2: score("22") } }, now + 2 * DAY),
    ).toThrow(/overdue/);
  });
  it("requires complete, independently verified scores, protects published revisions and supports discrepancies", () => {
    const { run, read, configure } = assessmentFixture();
    configure();
    run(lecturer, "submit", { entries: pair("Pending", "0") });
    expect(() => run(hod, "lock")).toThrow(/pending/);
    run(lecturer, "submit", { entries: { S1: score("36") } });
    expect(() => run(actor("hod", "F1"), "lock")).toThrow(/different/);
    expect(() => run(hod, "publish")).toThrow();
    run(examiner, "lock");
    expect(() => run(lecturer, "submit", { entries: pair("37") })).toThrow();
    run(hod, "publish");
    run(student, "request", { student: "S1", proposed: score("39") });
    const request = read().components[0].requests[0].id;
    expect(() => run(actor("hod", "S1"), "approve", { request })).toThrow(
      /independent/,
    );
    run(examiner, "approve", { request });
    const c = read(student).components[0];
    expect(c.stage).toBe("Published");
    expect(c.rows.S1.history.map((h) => h.value)).toEqual([
      "Pending",
      "36",
      "39",
    ]);
    expect(() => run(hod, "approve", { request })).toThrow();
  });
  it("preserves zero and absence, makeup and improvement attempts", () => {
    const { run, read, configure } = assessmentFixture();
    configure();
    run(lecturer, "submit", { entries: pair("Absent", "0") });
    expect(() =>
      run(lecturer, "submit", { entries: { S2: score("15", "Makeup") } }),
    ).toThrow();
    run(lecturer, "submit", { entries: { S1: score("15", "Makeup") } });
    expect(() =>
      run(lecturer, "submit", { entries: { S1: score("14", "Improvement") } }),
    ).toThrow();
    run(lecturer, "submit", { entries: { S1: score("16", "Improvement") } });
    expect(read().components[0].rows.S1.history).toHaveLength(3);
  });
  it("binds the Excel preview to the exact component and revision", async () => {
    const { run, read, configure } = assessmentFixture();
    configure();
    run(lecturer, "draft", { entries: pair("0", "Absent") });
    const c = read(lecturer),
      buffer = Buffer.from(await markFile(c, c.components[0]));
    expect(await markPreview(c, c.components[0], buffer)).toEqual(
      pair("0", "Absent"),
    );
    await expect(markPreview(c, c.components[1], buffer)).rejects.toThrow();
    run(lecturer, "submit", { entries: pair("0", "Absent") });
    const live = read(lecturer);
    await expect(
      markPreview(live, live.components[0], buffer),
    ).rejects.toThrow();
  });
  it("keeps approved late entries under review and allows removal of a stale draft", () => {
    const { run, read, configure } = assessmentFixture();
    configure();
    run(lecturer, "draft", { entries: { S1: score("20") } });
    const late = now + 3 * DAY;
    run(lecturer, "discard", { student: "S1" }, late);
    expect(read(lecturer, late).components[0].rows.S1.draft).toBeUndefined();
    run(lecturer, "request", { student: "S1", proposed: score("25") }, late);
    const request = read().components[0].requests[0].id;
    run(examiner, "approve", { request }, late);
    expect(() =>
      run(lecturer, "submit", { entries: { S1: score("27") } }, late + 1),
    ).toThrow(/locked/);
  });
});

import { campusCases } from "./campus";
campusCases(
  () => {
    const fixture = registerFixture();
    return {
      state: fixture.state,
      id: fixture.id,
      recordAttendance: () => fixture.apply(fixture.op()),
    };
  },
  actor,
  now,
  periodTime,
);

import {
  build as buildCampus,
  update as updateCampus,
} from "@/server/campus/service";
import type { Area } from "@/shared/campus";
describe("P2 marks integration", () => {
  it("posts to the linked component, preserves locks and releases the result after review", () => {
    const { run, read, state, components } = assessmentFixture();
    components[0].kind = "Assignment";
    run(hod, "configure", { components });
    function write(
      who: Actor,
      area: Area,
      prefix: string,
      values: Record<string, string>,
    ) {
      const { screen } = buildCampus(state, who, now, area);
      const command = screen.forms.find((z) => z.id.startsWith(prefix))?.id;
      expect(command).toBeTruthy();
      const next = structuredClone(state);
      updateCampus(next, who, now, {
        key: crypto.randomUUID(),
        date: screen.date,
        version: screen.version,
        command,
        area,
        values,
      });
      Object.assign(state, next);
    }
    write(lecturer, "learning", "assignment:", {
      lab: "*",
      title: "Task one",
      mode: "Individual",
      body: "Answer",
      rubric: "Accuracy",
      max: "50",
      component: "0",
      due: "2026-10-02T11:00",
    });
    write(student, "learning", "submit:", { body: "Answer one" });
    write(actor("student", "S2"), "learning", "submit:", {
      body: "Answer two",
    });
    write(lecturer, "learning", "batch:", {
      marks: "S1,40\nS2,36",
      feedback: "Reviewed",
    });
    expect(read(student).components[0].rows.S1.history[0].value).toBe("40");
    run(lecturer, "submit", { index: 1, entries: pair("40", "30") });
    run(labTeacher, "submit", { index: 2, entries: { S1: score("40") } });
    run(actor("faculty", "F3"), "submit", {
      index: 2,
      entries: { S2: score("40") },
    });
    for (let index = 0; index < 3; index++) {
      run(examiner, "lock", { index });
      run(hod, "publish", { index });
    }
    expect(buildCampus(state, lecturer, now, "learning").screen.forms.some((form) =>
      form.id.startsWith("grade:") || form.id.startsWith("batch:"))).toBe(false);
    const attempt = "Regular",
      reason = "Official test example";
    write(hod, "exams", "import:", { rows: "S1,10\nS2,45", attempt, reason });
    const academic = () =>
      JSON.stringify(buildCampus(state, student, now, "exams").screen);
    expect(academic()).not.toContain("Fail");
    write(hod, "exams", "publishResult:", { reason });
    expect(academic()).toContain("Fail");
    write(hod, "exams", "result:", {
      usn: "S1",
      see: "45",
      attempt: "Revaluation",
      reason,
    });
    write(hod, "exams", "publishResult:", { reason });
    expect(academic()).toContain("9.00");
    expect(academic()).toContain("Revaluation");
    expect(academic()).not.toContain("S2 ·");

    // P5 must consume the published assignment and the effective SEE result.
    write(hod, "outcomes", "defineProgram", {
      scheme: "scheme", vision: "Learning", mission: "Teach",
      peo: "PEO1: Apply skills", program: "PO1: Knowledge\nPSO1: Practice",
      peoMap: "PEO1,PO1,3", scale: "3", method: "Class mean",
      pass: "50", target: "60", levels: "40,60,80", direct: "100",
    });
    const approve = { decision: "Approve", reason };
    write(hod, "outcomes", "programReview:", approve);
    write(lecturer, "outcomes", "outcomePlan:", {
      outcomes: "CO1: Implement\nCO2: Compare", CO1: "Apply", CO2: "Analyze",
      mapping: "CO1,PO1,3\nCO2,PSO1,2",
      items: "CO1,Component,Task one,1\nCO2,SEE,Final,total", reason,
    });
    write(hod, "outcomes", "mappingReview:", approve);
    const pending = buildCampus(state, hod, now, "outcomes").screen;
    expect(pending.forms.some(f => f.id.startsWith("lockOutcomes:"))).toBe(false);
    write(hod, "exams", "publishResult:", { reason });
    write(hod, "outcomes", "lockOutcomes:", { verify: "Confirmed", reason });
    const snapshot = JSON.parse(state.campus!.events.at(-1)!.v.snapshot);
    expect(snapshot.inputs).toEqual([["40", "45"], ["36", "45"]]);
    expect(snapshot.rows[0].actual).toBeCloseTo(76);
    const own = buildCampus(state, student, now, "outcomes").screen.tables
      .find(t => t.title === "Student CO performance")!;
    expect(own.rows).toHaveLength(2);
    expect(own.rows.map(r => r[3])).toEqual(["80.00%", "90.00%"]);
  });
});
import { studentServices } from "./student-services";
studentServices(() => scheduled().state, actor, now);
import { administration } from "./administration";
administration(() => scheduled().state, actor, now);
import { quality } from "./quality";
quality(() => scheduled().state, actor, now);
import { reporting } from "./reporting";
reporting(() => {
  const f = registerFixture();
  f.apply(f.op());
  return f.state;
}, actor, periodTime);

// Reuse the same approved course, timetable, register and IA fixtures for the release audit.
import { crossPhase } from "./cross-phase";
crossPhase(actor, registerFixture, () => {
  const {state, configure, run} = assessmentFixture();
  configure();
  for (const index of [0, 1]) run(lecturer, "submit", {index, entries: pair("40", "40")});
  run(labTeacher, "submit", {index: 2, entries: {S1: score("40")}});
  run(actor("faculty","F3"), "submit", {index: 2, entries: {S2: score("40")}});
  for (const index of [0, 1, 2]) {
    run(examiner, "lock", {index});
    run(hod, "publish", {index});
  }
  return state;
}, periodTime);
import { alerts as campusAlerts } from "@/server/campus/alerts";
import { preview as reportPreview } from "@/server/reports/sources";
import { blank as reportSpec } from "@/shared/reports";

describe("Assignment register and IA corrections", () => {
  const second = actor("student", "S2");
  const task = {
    lab: "*", title: "Queue lab", mode: "Individual", body: "Show your work",
    rubric: "Correctness", max: "50", component: "0", due: "2026-10-02T11:00",
  };
  function prepare() {
    const fixture = assessmentFixture();
    const { state, components, run } = fixture;
    components[0].kind = "Assignment";
    run(hod, "configure", { components });
    const view = (a: Actor, at = now) => buildCampus(state, a, at, "learning").screen;
    function write(who: Actor, prefix: string, values: Record<string, string>, at = now, screen = view(who, at)) {
      const command = screen.forms.find((f) => f.id.startsWith(prefix))?.id;
      if (!command) throw Error("Unavailable action " + prefix);
      const next = structuredClone(state);
      updateCampus(next, who, at, {
        area: "learning", command, key: crypto.randomUUID(), values,
        date: screen.date, version: screen.version,
      });
      Object.assign(state, next);
    }
    const count = (who: Actor, label: string) => {
      let value = 0;
      campusAlerts(state, who, now, (name, n) => { if (label === name) value = n; });
      return value;
    };
    const report = (who: Actor, name: string) =>
      reportPreview(state, who, now, reportSpec("learning/" + name)).report.rows;
    return { ...fixture, view, write, count, report };
  }
  function received() {
    const f = prepare();
    f.write(lecturer, "assignment:", task);
    f.write(student, "submit:", { body: "Practice copy" });
    f.write(second, "submit:", { body: "Second copy" });
    return f;
  }
  const graded = () => {
    const f = received();
    f.write(lecturer, "batch:", { marks: "S1,40\nS2,36", feedback: "Initial feedback" });
    return f;
  };
  it("updates the current score and mean after a published IA correction without rewriting the prior review", () => {
    const { run, read, view, write, report, count } = graded();
    run(examiner, "lock");
    run(hod, "publish");
    run(student, "request", { student: "S1", proposed: score("45") });
    expect(count(lecturer, "Assignment IA and feedback reviews")).toBe(1);
    run(hod, "approve", { request: read().components[0].requests[0].id });
    expect(view(student).coursework?.[0]).toMatchObject({ mark: "45", status: "IA updated", stage: "Published" });
    expect(report(hod, "Assignment performance")[0][4]).toBe("40.50");
    expect(report(student, "Submission register")).toHaveLength(1);
    expect(report(student, "Submission register")[0][3]).toBe("45");
    expect(() => report(student, "Assignment performance")).toThrow(/unavailable/);
    const snapshot = structuredClone(read().components);
    write(lecturer, "confirmIA:", { student: "S1", feedback: "Rechecked steps", score: "2" });
    expect(read().components).toEqual(snapshot);
    expect(count(lecturer, "Assignment IA and feedback reviews")).toBe(0);
    const reviews = view(student).tables.find((t) => t.title === "Marks and feedback")!.rows;
    expect(reviews.map((r) => [r[2], r[5]])).toEqual([["40/50", "History"], ["45/50", "Current"]]);
    expect(reviews[0][6]).toBe(reviews[1][6]);
    expect(reviews[0][6]).not.toBe("—");
    expect(JSON.stringify(view(second))).not.toContain("Rechecked steps");
    expect(view(lecturer).forms.some((f) => /^(grade|confirmIA|batch):/.test(f.id))).toBe(false);
  });
  it("keeps drafts and pending disputes intact and rejects stale and mixed bulk reviews", () => {
    const { run, read, write, view, state } = graded();
    const prior = view(lecturer);
    run(lecturer, "draft", { entries: { S1: score("49") } });
    expect(view(student).coursework?.[0].mark).toBe("40");
    expect(JSON.stringify(view(student).coursework)).not.toContain('"49"');
    expect(() => write(lecturer, "grade:", { student: "S1", score: "42", feedback: "Test" }, now, prior)).toThrow(/page changed/);
    const before = structuredClone(state);
    expect(() => write(lecturer, "batch:", { marks: "S2,41\nS1,43", feedback: "Test" })).toThrow(/IA review/);
    expect(state).toEqual(before);
    run(lecturer, "discard", { student: "S1" });
    run(student, "request", { student: "S1", proposed: score("41") });
    expect(() => write(lecturer, "grade:", { student: "S1", score: "42", feedback: "Test" })).toThrow();
    expect(read().components[0].requests[0].status).toBe("Pending");
    expect(() => write(lecturer, "batch:", { marks: "S2,36.00", feedback: "Test" })).toThrow(/unchanged/);
  });
  it("removes superseded scores from the mean for non-numeric IA statuses", () => {
    const { run, report, view } = graded();
    run(lecturer, "submit", { entries: { S1: score("Absent") } });
    expect(report(hod, "Assignment performance")[0][4]).toBe("36.00");
    expect(view(student).coursework?.[0]).toMatchObject({ mark: "Absent", status: "IA review needed" });
    expect(view(lecturer).forms.some((f) => f.id.startsWith("confirmIA:"))).toBe(false);
  });
  it("tracks each student's evaluation and shares deadlines with the assigned class", () => {
    const { write, count, view } = prepare();
    write(lecturer, "assignment:", { ...task, mode: "Group", teams: "S1,S2" });
    expect(count(student, "Assignments due within 48 hours")).toBe(1);
    write(student, "submit:", { body: "joint solution" });
    expect(count(second, "Assignments due within 48 hours")).toBe(0);
    expect(count(lecturer, "Assignment evaluations due")).toBe(2);
    expect(count(labTeacher, "Assignment evaluations due")).toBe(0);
    write(lecturer, "grade:", { student: "S1", score: "0", feedback: "Individual" });
    expect(count(lecturer, "Assignment evaluations due")).toBe(1);
    expect(view(second).coursework?.[0]).toMatchObject({ expected: 1, evaluated: 0, submitted: 1 });
    expect(view(student).coursework?.[0].mark).toBe("0");
  });
  it("blocks late physical receipts while allowing delayed entry of an on-time receipt", () => {
    const { write, view } = prepare();
    expect(() => write(lecturer, "assignment:", { ...task, mode: "Lab record" })).toThrow(/IA type/);
    write(lecturer, "assignment:", task);
    const later = Date.parse("2026-10-02T12:00:00+05:30");
    expect(() => write(lecturer, "physical:", { at: task.due, reason: "Received" }, later)).toThrow(/deadline/);
    write(lecturer, "physical:", { at: "2026-10-02T10:59", reason: "Received" }, later);
    expect(view(lecturer, later).coursework?.[0]).toMatchObject({ submitted: 1, waiting: 1, closed: true });
    expect(view(second, later).coursework?.[0].status).toBe("Missing");
  });
  it("rounds the descriptive mean once and rejects a stale grading command after locking", () => {
    const { run, report, write, view } = received();
    write(lecturer, "batch:", { marks: "S1,1.01\nS2,1", feedback: "Decimals" });
    expect(report(hod, "Assignment performance")[0][4]).toBe("1.01");
    const prior = view(lecturer);
    run(examiner, "lock");
    const values = { student: "S1", score: "2", feedback: "Changed" };
    expect(() => write(lecturer, "grade:", values, now, prior)).toThrow(/page changed/);
    expect(report(student, "Submission register")[0][3]).toBe("1.01");
  });
  it("rejects a stale acknowledgement after an independent IA update", () => {
    const { run, write, view } = received();
    run(lecturer, "submit", { entries: { S1: score("30") } });
    const prior = view(lecturer);
    expect(prior.coursework?.[0].review).toBe(1);
    run(lecturer, "submit", { entries: { S1: score("31") } });
    expect(() => write(lecturer, "confirmIA:", { student: "S1", feedback: "Reviewed" }, now, prior)).toThrow(/page changed/);
    expect(view(student).coursework?.[0].mark).toBe("31");
  });
});
