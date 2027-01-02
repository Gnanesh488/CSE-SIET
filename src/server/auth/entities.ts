import { createHmac } from "node:crypto";
import type { State } from "./policy";

// Each declared collection becomes independently sealed child rows. The
// parent retains the original keys and order, including empty collections.
// An unlisted field remains part of its owning row, so no fields are dropped.
type Node = { kind: string; children?: Record<string, Node>; entries?: Node };
const node = (kind: string, children?: Record<string, Node>): Node => ({ kind, children });
const each = (kind: string, children?: Record<string, Node>): Node => ({
  kind, entries: node(kind, children),
});
const schema = node("workspace", {
  accounts: each("account", { grants: each("grant") }),
  audit: each("audit"),
  register: node("register", {
    people: each("person", { history: each("profile_revision"), pending: node("profile_request") }),
    batches: each("import_batch"), events: each("register_event"), mentoring: each("mentor_assignment"),
  }),
  academics: node("academics", { entries: each("edition", { decision: node("academic_decision") }) }),
  courses: node("courses", {
    subjects: each("subject"),
    offers: each("offering", { duties: each("duty"), seats: each("enrollment") }),
    covers: each("substitution"), requests: each("course_request"),
  }),
  calendar: node("calendar", {
    weeks: { kind: "week", entries: each("version", {
      plan: node("plan", { rows: each("slot") }), snapshot: each("lesson"),
    }) },
    notices: each("notices"),
  }),
  attendance: node("attendance", {
    records: each("register_sheet", {
      meeting: node("meeting", { roster: each("pupil") }),
      history: each("attendance_revision", { marks: each("mark"), adjusted: each("credit") }),
    }),
    tickets: each("correction"), receipts: each("attendance_receipt"),
  }),
  assessments: each("gradebook", {
    components: each("component", {
      rows: each("cell", { history: each("score_revision") }),
      requests: each("score_request"), events: each("assessment_event"),
    }),
  }),
  campus: node("campus", {
    events: each("campus_event", { files: each("attachment") }),
    receipts: each("campus_receipt"), participation: each("participation"), ratings: each("rating"),
  }),
  reporting: node("reporting", {
    plans: each("template"), jobs: each("schedule"), runs: each("snapshot"), prefs: each("preference"),
  }),
});

// Keep the hosted demo's encrypted manifest small. Ordinary linked snapshots
// retain their original format. Group append-only histories by stable position,
// keeping uploads individually addressable by the private bucket adapter.
const compact = node("workspace", {
  accounts: each("account"), audit: each("audit_page"),
  register: node("register",{people:each("person")}),
  academics: node("academics"), courses:node("courses"), calendar:node("calendar"),
  attendance:node("attendance",{records:each("register_sheet")}),
  assessments:each("gradebook"), reporting:node("reporting",{runs:each("snapshot")}),
  campus:node("campus",{events:each("event_page",{files:each("attachment")})}),
});
function pages<T>(items: T[]) {
  const result:T[][] = [];
  for(let i=0;i<items.length;i+=64) result.push(items.slice(i,i+64));
  return result;
}
function pack(state: State) {
  const events=pages(state.campus?.events ?? []).map(batch=>({
    entries:batch.map(({files,...event})=>({...event,count:files.length})),
    files:batch.flatMap(e=>e.files),
  }));
  return {...state, format:"cse-v1", audit:pages(state.audit),
    campus:state.campus && {...state.campus,events}};
}
function unpack(packed: ReturnType<typeof pack>): State {
  const {format,audit,campus,...rest}=packed;
  if(format!=="cse-v1") throw Error("Unexpected workspace format.");
  const events=campus?.events.flatMap(({entries,files})=>{
    let start=0;
    const restored=entries.map(({count,...entry})=>{
      if(!Number.isSafeInteger(count)||count<0) throw Error("Invalid attachment count.");
      const end=start+count;
      const event={...entry,files:files.slice(start,end)};
      start=end;
      return event;
    });
    if(start!==files.length) throw Error("Unmatched attachments.");
    return restored;
  });
  return {...rest,audit:audit.flat(),campus:campus && {...campus,events:events!}};
}

type Row = Record<string, unknown>;
function transform(value: unknown, spec: Node, map: (item: unknown, child: Node, key: string) => unknown) {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    if (!spec.entries) return value;
    return value.map((item, i) => map(item, spec.entries!, String(i)));
  }
  return Object.fromEntries(Object.entries(value).map(([k, v]) => {
    const child = spec.entries ?? (spec.children && Object.hasOwn(spec.children, k) ? spec.children[k] : undefined);
    return [k, child && v != null ? map(v, child, k) : v];
  }));
}
export function splitState(state: State, secret: Buffer) {
  const rows: Record<string, string> = {};
  function visit(value: unknown, spec: Node, parent: string, key: string): string {
    const id = createHmac("sha256", secret)
      .update(JSON.stringify(["siet-row-v1", parent, spec.kind, key])).digest("hex");
    const ref = [spec.kind, parent, id].join(":");
    const mapped = transform(value, spec, (item, child, k) => {
      const stable = item && typeof item === "object" && (item as Row).id;
      return visit(item, child, id, typeof stable === "string" && stable ? "id/" + stable : "key/" + k);
    });
    if (Object.hasOwn(rows, ref)) throw Error("Duplicate entity identity.");
    rows[ref] = JSON.stringify(mapped);
    return ref;
  }
  const hosted=state.audit.some(e=>e.action==="demo.hosted" && e.subject==="CSE");
  if(hosted) visit(pack(state),compact,"-","root");
  else visit(state,schema,"-","root");
  return rows;
}
export function joinState(rows: Record<string, string>): State {
  const ids = Object.keys(rows);
  const used = new Set<string>();
  function visit(ref: unknown, spec: Node, parent: string): unknown {
    if (typeof ref !== "string" || !ref.startsWith(spec.kind + ":" + parent + ":") ||
        !Object.hasOwn(rows, ref) || used.has(ref)) throw Error("Invalid entity relationship.");
    used.add(ref);
    const id = ref.split(":")[2];
    return transform(JSON.parse(rows[ref]), spec, (target, child) => visit(target, child, id));
  }
  const root=ids.find(k=>k.startsWith("workspace:-:"));
  const hosted=root && JSON.parse(rows[root])?.format==="cse-v1";
  const state = hosted ? unpack(visit(root,compact,"-") as ReturnType<typeof pack>) : visit(root,schema,"-");
  if (used.size !== ids.length) throw Error("Unlinked entity.");
  return state as State;
}
