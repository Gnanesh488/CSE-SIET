import { randomUUID, createHash } from "node:crypto";
import {
  type Screen,
  type Input,
  type Area,
  type Upload,
  allowed,
  stamp,
} from "@/shared/campus";
import {
  type Actor,
  type Stored,
  requireThat as check,
} from "../records/register";
import { type State, current, CSE } from "../auth/policy";
import { type Fields } from "@/shared/records";
import { localDay } from "../academics/catalogue";
import { assessments } from "../assessments/service";
import { assigned } from "@/shared/courses";
import { forecast } from "@/shared/attendance";
export type Event = {
  id: string;
  kind: string;
  ref: string;
  at: number;
  by: string;
  person: string;
  v: Fields;
  files: Upload[];
};
export type Archive = {
  participation?: Record<string, string[]>;
  ratings?: Record<string, { count: number; sum: number }>;
  events: Event[];
  receipts: Record<string, string>;
};
export type Values = Fields;
export const hash = (x: unknown) =>
  createHash("sha256").update(JSON.stringify(x)).digest("hex");
export const field = (
  key: string,
  label: string,
  type = "text",
  initial = "",
  optional = false,
): Input => ({ key, label, type, initial, optional });
export const pick = (
  key: string,
  label: string,
  values: (string | [string, string])[],
  optional = false,
): Input => ({
  ...field(key, label, "select", "", optional),
  options: values.map((v) => (typeof v === "string" ? [v, v] : v)),
});
export const multi = (
  key: string,
  label: string,
  options: [string, string][],
  optional = false,
): Input => ({ ...pick(key, label, options, optional), type: "multiple" });
export const reason = field(
  "reason",
  "Reason or verification reference",
  "textarea",
);
export const files = field("files", "Attachments", "file", "", true);
export const choice = pick("decision", "Decision", ["Approve", "Reject"]);
export const pair = (p: Stored): [string, string] => [
  p.id,
  p.data.identifier + " · " + p.data.name,
];
export const time = (s: string) => Date.parse(s + ":00+05:30");
export const lines = (s: string) =>
  s
    .split(/\r?\n/)
    .map((v) => v.trim())
    .filter(Boolean);
export const overlap = (start: string, end: string, from: string, to: string) =>
  start <= to && end >= from;
export function amount(x: string, max = 10000, min = 0) {
  check(
    /^(0|[1-9]\d{0,5})(\.\d{1,4})?$/.test(x) && +x >= min && +x <= max,
    "Enter a number between " + min + " and " + max + ".",
  );
  return +x;
}
export function context(
  state: State,
  a: Actor,
  now: number,
  area: Area,
  anchor: string,
) {
  const areas = allowed(a.active);
  check(areas.includes(area));
  const today = localDay(now),
    role = a.active.role,
    hod = role === "hod",
    faculty = role === "faculty",
    student = role === "student",
    manager = hod || role === "coordinator";
  const people = state.register?.people ?? [],
    live = people.filter((p) => !p.archived && p.data.status === "active");
  const staff = live.filter((p) => p.kind === "faculty"),
    students = live.filter(
      (p) => p.kind === "student" && +p.data.semester >= 3,
    );
  const me = (student ? students : staff).find((p) => p.owner === a.account.id);
  const self = me?.id ?? "",
    uid = a.account.id;
  const name = (id: string) => {
    const p = people.find((p) => p.id === id);
    return p ? pair(p)[1] : "Unavailable";
  };
  const mentor = (p: Stored) => {
    const grant = state.register?.mentoring?.findLast(
      (e) => e.student === p.id,
    )?.grant;
    const m = staff.find((f) => f.data.identifier === p.data.mentor && f.owner);
    const acc = m && state.accounts.find((u) => u.id === m.owner);
    if (!acc) return;
    const gs = current(acc, now).filter((g) => g.department?.id === CSE.id);
    if (
      gs.some((g) => g.role === "faculty") &&
      gs.some((g) => g.role === "mentor" && g.id === grant)
    )
      return { m, grant };
  };
  const offers = state.courses?.offers ?? [],
    courses =
      hod || student || faculty ? assessments(state, a, now).courses : [];
  const catalog = offers.flatMap((o) => {
    const s = state.courses!.subjects.find((s) => s.id === o.subject);
    const rules = state.academics?.entries.find(
      (r) => r.id === s?.scheme,
    )?.data;
    if (!s || !rules) return [];
    const c = courses.find((x) => x.id === o.id);
    const seats = o.seats.filter(
      (seat) => manager || c?.students.some((p) => p.id === seat.student),
    );
    if (!manager && !c) return [];
    const roster = seats.flatMap((seat) =>
      students.filter((p) => p.id === seat.student),
    );
    const duties = o.duties.filter(
      (_, i) => assigned(o, i, state.courses!.covers, today) === self,
    );
    return [
      {
        o,
        s,
        rules,
        c,
        // Scoped offering seats survive graduation. Use the active roster for entry.
        enrollments: seats,
        roster,
        duties,
        label: [s.data.code, s.data.name, o.yearLabel, o.section].join(" · "),
      },
    ];
  });
  const events = state.campus?.events ?? [];
  // Index each workspace view locally. Commands may append during the same view.
  const byKind = new Map<string, Event[]>();
  const byReference = new Map<string, Map<string, Event[]>>();
  let indexed = 0;
  function matches(kind: string, ref?: string) {
    while (indexed < events.length) {
      const event = events[indexed++];
      if (!byKind.has(event.kind)) {
        byKind.set(event.kind, []);
        byReference.set(event.kind, new Map());
      }
      byKind.get(event.kind)!.push(event);
      const refs = byReference.get(event.kind)!;
      if (!refs.has(event.ref)) refs.set(event.ref, []);
      refs.get(event.ref)!.push(event);
    }
    return ref === undefined ? byKind.get(kind) : byReference.get(kind)?.get(ref);
  }
  const all = (kind: string, ref?: string) => matches(kind, ref)?.slice() ?? [];
  const last = (kind: string, ref: string) => matches(kind, ref)?.at(-1);
  const screen: Screen = {
    area,
    areas,
    date: anchor,
    version: "",
    tables: [],
    forms: [],
    tips: [],
  };
  const downloads = new Map<string, Upload>();
  function row(
    title: string,
    columns: string,
    cells: (string | number)[],
    source?: Event,
  ) {
    let t = screen.tables.find((t) => t.title === title);
    if (!t) {
      t = { title, columns: columns.split("|"), rows: [], links: [] };
      screen.tables.push(t);
    }
    t.rows.push(cells.map(String));
    t.links.push(
      (source?.files ?? []).map((f, i) => {
        const id = source!.id + "." + i;
        downloads.set(id, f);
        return { id, name: f.name };
      }),
    );
  }
  const commands = new Map<string, (v: Values, u: Upload[]) => void>();
  function form(
    id: string,
    title: string,
    fields: Input[],
    run: (v: Values, u: Upload[]) => void,
    group = "Department",
  ) {
    check(!commands.has(id), "Duplicate operation.");
    screen.forms.push({ id, title, fields, group });
    commands.set(id, run);
  }
  function add(
    kind: string,
    ref: string,
    v: Fields,
    attachments: Upload[] = [],
  ) {
    const archive = (state.campus ??= { events, receipts: {} });
    const e: Event = {
      id: randomUUID(),
      by: uid,
      at: now,
      person: self,
      kind,
      ref,
      v,
      files: attachments,
    };
    archive.events.push(e);
    return e;
  }
  function attendance(offer: string, id: string) {
    let attended = 0,
      count = 0,
      actual = 0;
    const records = Object.values(state.attendance?.records ?? {}).filter(
      (r) => r.meeting.offer === offer && r.history.at(-1)?.marks[id],
    );
    for (const r of records) {
      const h = r.history.at(-1)!,
        m = h.marks[id];
      count += m.length;
      actual += m.split("P").length - 1;
      attended += (h.adjusted?.[id] ?? m).split("P").length - 1;
    }
    return {
      ...(records.length
        ? forecast(records[0].meeting, attended, count, 0)
        : { status: "No classes", percent: "—" }),
      count,
      actual,
    };
  }
  function lessons() {
    return Object.values(state.calendar?.weeks ?? {})
      .flatMap(
        (history) =>
          history.findLast((h) => h.status === "published")?.snapshot ?? [],
      )
      .filter((l) => l.kind !== "Cancelled")
      .map((l) => {
        const [offer, i] = l.duty.split("."),
          o = offers.find((o) => o.id === offer);
        const teacher = o?.duties[+i]
          ? assigned(o, +i, state.courses!.covers, l.date)
          : "";
        return {
          ...l,
          offer,
          index: +i,
          teacher,
          slot: [l.duty, l.date, l.start].join("/"),
        };
      });
  }
  if (!me && !manager && role !== "office" && role !== "lab")
    screen.tips.push(
      "A linked, active CSE record is required. Contact the HOD.",
    );
  return {
    state,
    a,
    now,
    role,
    area,
    anchor,
    today,
    hod,
    faculty,
    student,
    manager,
    people,
    staff,
    students,
    me,
    self,
    uid,
    name,
    mentor,
    offers,
    catalog,
    events,
    all,
    last,
    screen,
    downloads,
    row,
    commands,
    form,
    add,
    attendance,
    lessons,
  };
}
export type Context = ReturnType<typeof context>;
export type Course = Context["catalog"][number];
export function inputs(fields: Input[], values: unknown, uploads: Upload[]) {
  check(values && typeof values === "object");
  const v: Values = {};
  for (const f of fields) {
    if (f.type === "file") {
      check(f.optional || uploads.length, "Attach the required document.");
      continue;
    }
    let raw = Object.hasOwn(values, f.key) ? (values as Values)[f.key] : "";
    check(typeof raw === "string");
    raw = raw.trim();
    if (f.type === "multiple") {
      const parts = raw ? raw.split(",") : [];
      check(
        (parts.length || f.optional) &&
          parts.length <= 250 &&
          new Set(parts).size === parts.length &&
          parts.every((part) => f.options?.some(([id]) => id === part)),
        f.key === "periods" ? "Select at least one listed absence, once per period." : "Check recipients or select at most 250.",
      );
      v[f.key] = raw;
      continue;
    }
    check(
      (raw || f.optional) &&
        raw.length <= (f.type === "textarea" ? 16000 : 360) &&
        !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(raw),
      "Check " + f.label + ".",
    );
    if (raw) {
      if (f.options)
        check(
          f.options.some(([id]) => raw === id),
          "Invalid selection. Refresh and check " + f.label + ".",
        );
      if (f.type === "date")
        check(
          /^\d{4}-\d\d-\d\d$/.test(raw) &&
            Number.isFinite(Date.parse(raw)) &&
            new Date(raw).toISOString().slice(0, 10) === raw,
          "Invalid date.",
        );
      if (f.type === "datetime-local")
        check(
          /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(raw) &&
            Number.isFinite(time(raw)) &&
            stamp(time(raw)) === raw.replace("T", " "),
          "Invalid local date or time.",
        );
      if (f.type === "time") check(/^([01]\d|2[0-3]):[0-5]\d$/.test(raw));
      if (f.type === "number") amount(raw, 99999);
      if (f.type === "url")
        check(
          /^https:\/\/[^/\s]+/i.test(raw) &&
            URL.canParse(raw) &&
            !new URL(raw).username,
          "Use an HTTPS link without credentials.",
        );
    }
    v[f.key] = raw;
  }
  check(!uploads.length || fields.some((f) => f.type === "file"));
  return v;
}
