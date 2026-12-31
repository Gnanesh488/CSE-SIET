import { randomUUID } from "node:crypto";
import { parse } from "csv-parse/sync";
import { approved } from "@/shared/academics";
import {
  subjectChoices,
  subjectFields,
  labNames,
  type RequestData,
  type Subject,
  type Duty,
  type Seat,
  type Offering,
  type CourseState,
} from "@/shared/courses";
import type { Fields } from "@/shared/records";
import type { State } from "../auth/policy";
import { plain } from "../academics/validation";
import { RecordError, requireThat as check } from "../records/register";
type Input = Record<string, unknown>;
function obj(x: unknown): Input {
  check(x && typeof x === "object" && !Array.isArray(x), "Expected a record.");
  return x as Input;
}
function list(x: unknown, limit = 100, minimum = 1) {
  check(
    Array.isArray(x) && x.length >= minimum && x.length <= limit,
    "Check row count. Maximum " + limit + ".",
  );
  return x.map(obj);
}
function code(x: unknown, optional = false) {
  const s = plain(x, 32).toUpperCase();
  check(
    (optional && !s) || /^[A-Z0-9][A-Z0-9._-]*$/.test(s),
    "Use short alphanumeric codes.",
  );
  return s;
}
function date(x: unknown) {
  check(
    typeof x === "string" &&
      /^\d{4}-\d\d-\d\d$/.test(x) &&
      Number.isFinite(Date.parse(x)) &&
      new Date(x).toISOString().slice(0, 10) === x,
    "Check substitution dates.",
  );
  return x;
}
function source(state: State, kind: string, id: unknown) {
  const row = state.academics?.entries.find(
    (e) => e.id === id && e.kind === kind && e.status === "approved",
  );
  check(row, "Select an approved " + kind + ".");
  return row;
}
export function person(state: State, id: unknown, kind: "student" | "faculty") {
  const p = state.register?.people.find(
    (p) =>
      !p.archived &&
      p.kind === kind &&
      p.id === id &&
      p.data.status === "active",
  );
  check(
    p && (kind === "faculty" || +p.data.semester >= 3),
    "An active departmental " + kind + " record is required.",
  );
  return p;
}
function subject(state: State, scheme: unknown, input: unknown): Subject {
  const reg = source(state, "scheme", scheme);
  const x = obj(input),
    d: Fields = {};
  check(
    Object.keys(x).every((k) => Object.hasOwn(subjectFields, k)),
    "Unexpected subject field.",
  );
  for (const [k, title] of Object.entries(subjectFields)) {
    const multi = ["syllabus", "references", "outcomes", "mapping"].includes(k);
    const v = plain(x[k] ?? "", multi ? 4000 : 160, multi);
    check(
      v || ["group", "prerequisites", "references", "mapping"].includes(k),
      title + " is required.",
    );
    if (subjectChoices[k])
      check(subjectChoices[k].includes(v), "Invalid " + title + ".");
    d[k] = v;
  }
  d.code = code(d.code);
  d.department = code(d.department);
  d.group = code(d.group, true);
  check(
    Boolean(d.group) === d.classification.endsWith("lective"),
    "Enter a group only for elective subjects.",
  );
  for (const k of [
    "credits",
    "L",
    "T",
    "P",
    "ia",
    "see",
    "iaMin",
    "seeMin",
    "minimum",
  ]) {
    check(
      /^(0|[1-9]\d{0,2})(\.\d{1,2})?$/.test(d[k]),
      "Check numeric field " + k + ".",
    );
    if (["L", "T", "P", "credits"].includes(k))
      check(
        +d[k] <= 40 && Number.isInteger(+d[k] * 4),
        "Use quarter-hour or quarter-credit units up to 40.",
      );
  }
  const lectures = +d.L + +d.T;
  check(
    d.category === "Theory"
      ? lectures > 0 && +d.P === 0
      : d.category === "Laboratory"
        ? lectures === 0 && +d.P > 0
        : lectures > 0 && +d.P > 0,
    "Match L-T-P hours to the subject category.",
  );
  check(
    +d.ia > 0 &&
      +d.iaMin <= +d.ia &&
      +d.seeMin <= +d.see &&
      +d.minimum <= Math.round((+d.ia + +d.see) * 100) / 100,
    "Check subject marks against the maxima.",
  );
  const cos = new Set<string>();
  for (const line of d.outcomes.split("\n")) {
    const m = /^(CO[1-9]\d*):\s*\S/.exec(line.trim());
    check(m && !cos.has(m[1]), "Enter unique outcomes as CO1: Description.");
    cos.add(m[1]);
  }
  const pairs = new Set<string>();
  if (d.mapping)
    for (const line of d.mapping.split("\n")) {
      const m = /^(CO\d+),(PS?O[1-9]\d*),([1-9]\d?)$/.exec(line.trim());
      check(
        m && cos.has(m[1]) && !pairs.has(m[1] + m[2]),
        "Use unique outcome mappings such as CO1,PO1,3.",
      );
      pairs.add(m[1] + m[2]);
    }
  d.prerequisites = d.prerequisites
    ? d.prerequisites
        .split(",")
        .map((s) => code(s))
        .join(",")
    : "";
  return {
    id: randomUUID(),
    scheme: reg.id,
    schemeLabel: reg.code + " v" + reg.version,
    data: d,
  };
}
function subjects(state: State, b: Input) {
  let rows = b.rows;
  if (typeof b.csv === "string") {
    try {
      const [header, ...data] = parse(b.csv, {
        bom: true,
        skip_empty_lines: true,
        max_record_size: 20000,
        trim: true,
      }) as string[][];
      check(
        JSON.stringify(header) === JSON.stringify(Object.keys(subjectFields)),
        "Use the subject CSV template headers.",
      );
      rows = data.map((r) =>
        Object.fromEntries(header.map((k, i) => [k, r[i]])),
      );
    } catch (e) {
      if (e instanceof RecordError) throw e;
      throw new RecordError("Check CSV quoting and column counts.");
    }
  }
  return list(rows, 50).map((row, i) => {
    try {
      return subject(state, b.scheme, row);
    } catch (e) {
      if (e instanceof RecordError)
        throw new RecordError("Subject " + (i + 1) + " · " + e.message);
      throw e;
    }
  });
}
function duties(raw: unknown): Duty[] {
  return list(raw, 60).map((d) => {
    check(
      d.part === "L" || d.part === "T" || d.part === "P",
      "Choose L, T or P.",
    );
    check(
      typeof d.hours === "number" &&
        d.hours > 0 &&
        d.hours <= 40 &&
        Number.isInteger(4 * d.hours),
      "Use positive quarter hours.",
    );
    return {
      faculty: plain(d.faculty),
      part: d.part,
      lab: code(d.lab, true),
      hours: d.hours,
    };
  });
}
function seats(raw: unknown): Seat[] {
  return list(raw, 500).map((s) => {
    check(typeof s.backlog === "boolean", "Specify the enrolment type.");
    return {
      student: plain(s.student),
      lab: code(s.lab, true),
      backlog: s.backlog,
    };
  });
}
export function proposed(state: State, c: CourseState, b: Input): RequestData {
  if (b.kind === "subjects") return { kind: b.kind, items: subjects(state, b) };
  if (b.kind === "allocation") {
    const s = c.subjects.find((s) => s.id === b.subject);
    check(s, "Select a published subject.");
    const term = +s.data.semester % 2 ? "odd" : "even";
    const y = source(state, "year", b.year),
      batch = source(state, "batch", b.batch);
    check(
      Array.isArray(b.sections) && b.sections.length && b.sections.length <= 30,
      "Choose 1 to 30 sections.",
    );
    const assignments = duties(b.duties);
    return {
      kind: b.kind,
      items: b.sections.map((section) => ({
        id: randomUUID(),
        subject: s.id,
        year: y.id,
        yearLabel: y.code + " v" + y.version,
        batch: batch.id,
        batchLabel: batch.code,
        section: code(section),
        start: y.data[term + "Start"],
        end: y.data[term + "End"],
        duties: assignments,
        seats: [],
      })),
    };
  }
  if (b.kind === "enrolment")
    return { kind: b.kind, offer: plain(b.offer), seats: seats(b.seats) };
  if (b.kind === "substitution") {
    check(
      typeof b.index === "number" && Number.isInteger(b.index) && b.index >= 0,
      "Select a teaching duty.",
    );
    return {
      kind: b.kind,
      cover: {
        offer: plain(b.offer),
        index: b.index,
        faculty: plain(b.faculty),
        start: date(b.start),
        end: date(b.end),
      },
    };
  }
  check(b.kind === "archive" || b.kind === "close", "Unknown request.");
  return { kind: b.kind, target: plain(b.target) };
}
function validateDuties(state: State, o: Offering, s: Subject) {
  const unique = new Set<string>();
  for (const d of o.duties) {
    const p = person(state, d.faculty, "faculty");
    check(
      p.data.joined <= o.start,
      "Faculty joining date is after the term starts.",
    );
    check(
      (d.part === "P") === Boolean(d.lab),
      "Use a lab batch code only for practical duties.",
    );
    const key = JSON.stringify([d.faculty, d.part, d.lab]);
    check(!unique.has(key), "Duplicate faculty duty.");
    unique.add(key);
  }
  const sum = (part: string, lab = "") =>
    o.duties.reduce(
      (n, d) => n + (d.part === part && d.lab === lab ? d.hours : 0),
      0,
    );
  const labs = labNames(o);
  check(
    sum("L") === +s.data.L &&
      sum("T") === +s.data.T &&
      (+s.data.P
        ? labs.length > 0 && labs.every((l) => sum("P", l) === +s.data.P)
        : !labs.length),
    "Split L and T exactly across faculty. Each lab batch needs the full P hours.",
  );
}
export function fits(
  state: State,
  c: CourseState,
  o: Offering,
  student: string,
  backlog: boolean,
  today: string,
  index?: ReadonlyMap<string, import("../records/register").Stored>,
) {
  const p = index ? index.get(student) : state.register?.people.find(x=>x.id===student);
  if (!p || p.id !== student || p.kind !== "student" || p.archived ||
      p.data.status !== "active" || +p.data.semester < 3) return false;
  const d = p.data;
  const s = c.subjects.find((s) => s.id === o.subject)!;
  const b = source(state, "batch", o.batch),
    reg = source(state, "scheme", s.scheme);
  if (o.closed || o.end < today || d.scheme.toUpperCase() !== reg.code)
    return false;
  if (backlog) {
    if (+d.semester <= +s.data.semester || reg.data.registration === "Disabled")
      return false;
    const home = approved(state.academics!.entries, "batch", d.batch, today);
    if (home?.data.scheme !== s.scheme) return false;
  } else if (
    d.batch.toUpperCase() !== b.code ||
    d.year !== b.data.year ||
    d.section !== o.section ||
    d.semester !== s.data.semester
  )
    return false;
  return true;
}
export function eligible(
  state: State,
  c: CourseState,
  o: Offering,
  student: string,
  backlog: boolean,
  today: string,
) {
  if (!fits(state, c, o, student, backlog, today)) return false;
  const s = c.subjects.find((x) => x.id === o.subject)!;
  return !c.offers.some((other) => {
    if (
      other.closed ||
      other.end < o.start ||
      other.start > o.end ||
      !other.seats.some(
        (x) =>
          x.student === student &&
          (other.id === o.id ||
            fits(state, c, other, student, x.backlog, today)),
      )
    )
      return false;
    const peer = c.subjects.find((x) => x.id === other.subject)!;
    return (
      peer.data.code === s.data.code ||
      (!backlog && !!s.data.group && s.data.group === peer.data.group)
    );
  });
}
function overlaps(
  a: { start: string; end: string },
  b: { start: string; end: string },
) {
  return a.start <= b.end && b.start <= a.end;
}
export function apply(
  state: State,
  c: CourseState,
  data: RequestData,
  today: string,
) {
  if (data.kind === "subjects") {
    for (const s of data.items) {
      source(state, "scheme", s.scheme);
      check(
        !c.subjects.some(
          (x) => x.scheme === s.scheme && x.data.code === s.data.code,
        ),
        "Duplicate subject code in this scheme.",
      );
      const codes = s.data.prerequisites ? s.data.prerequisites.split(",") : [];
      check(
        new Set(codes).size === codes.length &&
          codes.every((key) =>
            c.subjects.some(
              (x) =>
                x.scheme === s.scheme &&
                x.data.code === key &&
                !x.archived &&
                +x.data.semester < +s.data.semester,
            ),
          ),
        "Prerequisites must be unique earlier subjects in this scheme.",
      );
      c.subjects.push(structuredClone(s));
    }
  } else if (data.kind === "allocation") {
    for (const o of data.items) {
      const s = c.subjects.find((x) => x.id === o.subject && !x.archived),
        y = source(state, "year", o.year),
        b = source(state, "batch", o.batch);
      const entries = state.academics!.entries;
      check(
        s &&
          b.data.scheme === s.scheme &&
          b.data.sections.split(",").includes(o.section) &&
          approved(entries, "year", y.code)?.id === y.id &&
          approved(entries, "batch", b.code, o.start)?.id === b.id,
        "Check the approved year, scheme, batch version and section for this term.",
      );
      check(o.end >= today, "This term has ended.");
      check(
        !c.offers.some(
          (x) =>
            !x.closed &&
            x.subject === o.subject &&
            x.batchLabel === o.batchLabel &&
            x.section === o.section &&
            overlaps(x, o),
        ),
        "This subject is already allocated for that section and term.",
      );
      validateDuties(state, o, s);
      c.offers.push(structuredClone(o));
    }
  } else if (data.kind === "enrolment") {
    const o = c.offers.find((x) => x.id === data.offer && !x.closed);
    check(o, "Offering unavailable.");
    const labs = labNames(o);
    for (const seat of data.seats) {
      check(
        eligible(state, c, o, seat.student, seat.backlog, today),
        "Check active status, section, batch, semester, backlog policy and duplicate or conflicting enrolments.",
      );
      check(
        labs.length ? labs.includes(seat.lab) : !seat.lab,
        "Choose a matching lab batch.",
      );
      o.seats.push({ ...seat });
    }
  } else if (data.kind === "substitution") {
    const cover = data.cover,
      o = c.offers.find((x) => x.id === cover.offer && !x.closed);
    check(
      o &&
        o.start <= cover.start &&
        o.end >= cover.end &&
        cover.start <= cover.end &&
        cover.start >= today,
      "Substitution must fall within the term and cannot be backdated.",
    );
    const duty = o.duties[cover.index];
    check(
      duty &&
        duty.faculty !== cover.faculty &&
        person(state, cover.faculty, "faculty").data.joined <= cover.start,
      "Choose a different available faculty member.",
    );
    check(
      !c.covers.some(
        (x) =>
          x.index === cover.index && x.offer === o.id && overlaps(x, cover),
      ),
      "This duty already has substitute coverage.",
    );
    c.covers.push({ ...cover });
  } else if (data.kind === "archive") {
    const s = c.subjects.find((x) => x.id === data.target && !x.archived);
    check(
      s &&
        !c.offers.some(
          (o) => o.subject === s.id && !o.closed && o.end >= today,
        ),
      "Close current offerings before archiving.",
    );
    s.archived = true;
  } else {
    const o = c.offers.find((x) => x.id === data.target && !x.closed);
    check(o, "Offering already closed or unavailable.");
    o.closed = true;
  }
}
