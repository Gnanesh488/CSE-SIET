import { randomUUID } from "node:crypto";
import {
  access,
  fields,
  personal,
  type Batch,
  type Fields,
  type Kind,
  type Person,
  type Report,
  type View,
} from "@/shared/records";
import { normalizeIdentifier, type Account, type Grant } from "../auth/domain";
import { current } from "../auth/policy";

export type Stored = Person & {
  owner?: string;
  batchId?: string;
  archived?: boolean;
};
export type Register = {
  mentoring?: import("../integration/overview").MentorEvent[];
  people: Stored[];
  batches: Batch[];
  events: {
    actor: string;
    target: string;
    at: number;
    action: string;
    reason: string;
  }[];
};
export type Actor = { account: Account; active: Grant };
export class RecordError extends Error {}
export function requireThat(
  value: unknown,
  message = "This action is unavailable. Refresh and check your permissions.",
): asserts value {
  if (!value) throw new RecordError(message);
}
export function empty(): Register {
  return { people: [], batches: [], events: [] };
}
export function kindOf(value: unknown): Kind {
  requireThat(
    value === "student" || value === "faculty",
    "Choose students or faculty.",
  );
  return value;
}
function dictionary(raw: unknown): asserts raw is Fields {
  requireThat(
    raw &&
      typeof raw === "object" &&
      !Array.isArray(raw) &&
      Object.values(raw).every((v) => typeof v === "string"),
    "Expected text fields.",
  );
}
function plain(value: unknown, max = 160) {
  requireThat(
    typeof value === "string" &&
      value.trim().length <= max &&
      !/[\u0000-\u001f\u007f]/.test(value) &&
      !/^[=+@-]/.test(value.trim()),
    "Use plain text without formulas or control characters.",
  );
  return value.trim();
}
function reason(raw: unknown) {
  const text = plain(raw, 240);
  requireThat(text.length >= 3, "Explain the reason for the change.");
  return text;
}
function date(s: string) {
  const n = Date.parse(s);
  return (
    /^\d{4}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(n) &&
    new Date(n).toISOString().slice(0, 10) === s
  );
}
function clean(kind: Kind, input: unknown, priv = false) {
  dictionary(input);
  const columns = priv ? personal(kind) : fields[kind];
  requireThat(
    Object.keys(input).every((k) => columns.some((c) => c.key === k)),
    "Unexpected or restricted column.",
  );
  const data: Fields = {};
  for (const c of columns) {
    let v = plain(input[c.key] ?? "", c.key === "address" ? 300 : 160);
    if (!v && c.optional) {
      data[c.key] = "";
      continue;
    }
    requireThat(v, c.label + " is required.");
    if (c.options) {
      v = v.toLowerCase();
      const match = c.options.find((x) => x.toLowerCase() === v);
      requireThat(match, "Invalid " + c.label + ".");
      v = match;
    }
    if (c.date)
      requireThat(
        date(v) && Date.parse(v) <= Date.now(),
        "Use a valid past or current date (YYYY-MM-DD).",
      );
    if (["identifier", "admission", "mentor"].includes(c.key)) {
      const normalized = normalizeIdentifier(v);
      requireThat(normalized, "Invalid " + c.label + ".");
      v = normalized;
    }
    if (c.key === "year")
      requireThat(
        /^\d{4}$/.test(v) &&
          +v >= 1900 &&
          +v <= new Date().getUTCFullYear() + 1,
        "Invalid admission year.",
      );
    if (c.key === "section") {
      v = v.toUpperCase();
      requireThat(/^[A-Z0-9-]{1,12}$/.test(v), "Invalid section.");
    }
    if (c.key === "experience")
      requireThat(
        /^\d{1,2}(\.\d{1,2})?$/.test(v),
        "Enter teaching years as a number.",
      );
    if (["email", "institutional"].includes(c.key))
      requireThat(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Check email address.");
    if (["mobile", "guardianPhone", "emergency"].includes(c.key))
      requireThat(/^\d{10,15}$/.test(v), "Use 10 to 15 digits.");
    data[c.key] = v;
  }
  if (!priv && kind === "student" && data.entry === "lateral")
    requireThat(
      +data.semester >= 3,
      "Lateral entry starts at semester 3 in this preview.",
    );
  if (!priv && kind === "student" && data.status === "graduated")
    requireThat(data.semester === "8", "Verify final semester.");
  return data;
}
export function reviewRows(
  register: Register,
  kind: Kind,
  raw: unknown,
  exclude?: string,
): Report {
  requireThat(
    Array.isArray(raw) && raw.length >= 1 && raw.length <= 250,
    "Use 1–250 records per file.",
  );
  const rows: Fields[] = [],
    errors: Report["errors"] = [];
  const ids = new Set<string>(),
    admissions = new Set<string>();
  for (const p of register.people) {
    if (p.archived || p.id === exclude) continue;
    ids.add(p.data.identifier);
    if (p.kind === "student") admissions.add(p.data.admission);
  }
  raw.forEach((row, index) => {
    try {
      const data = clean(kind, row);
      requireThat(
        !ids.has(data.identifier),
        "Duplicate USN, interim ID or employee ID.",
      );
      if (kind === "student")
        requireThat(
          !admissions.has(data.admission),
          "Duplicate admission number.",
        );
      ids.add(data.identifier);
      if (kind === "student") admissions.add(data.admission);
      rows.push(data);
    } catch (e) {
      if (!(e instanceof RecordError)) throw e;
      errors.push({ row: index + 2, message: e.message });
    }
  });
  return { rows, errors };
}
function eligible(p: Stored) {
  return !["graduated", "discontinued", "transferred", "departed"].includes(
    p.data.status,
  );
}
// Never expose or mutate pre-upgrade first-year rows in the departmental register.
function departmental(p: Stored) {
  return !p.archived && (p.kind === "faculty" || Number(p.data.semester) >= 3);
}
function undoable(state: Register, b: Batch) {
  const people = state.people.filter((p) => p.batchId === b.id);
  return (
    !b.rolledBack &&
    people.length === b.count &&
    people.every(
      (p) => departmental(p) && p.revision === 1 && !p.pending && !p.owner,
    )
  );
}
export function project(state: Register, actor: Actor): View {
  const mode = access(actor.active);
  requireThat(mode);
  const people = state.people
    .filter(
      (p) =>
        departmental(p) &&
        (mode !== "own" ||
          (p.owner === actor.account.id && p.kind === actor.active.role)),
    )
    .map((p) => {
      const { id, kind, data, revision, history, pending } = p;
      const row: Person = {
        id,
        kind,
        data,
        revision,
        history,
        pending,
        linked: !!p.owner,
      };
      if (mode === "own") {
        row.contact = p.contact ?? {};
        row.photo = p.photo;
        row.history = history.map((h) => ({
          ...h,
          by: "Department",
          reason: "",
        }));
        if (pending) row.pending = { ...pending, by: "Department", reason: "" };
      }
      return row;
    });
  const batches =
    mode === "review"
      ? state.batches.map((b) => ({ ...b, canUndo: undoable(state, b) }))
      : [];
  return structuredClone({ mode, people, batches });
}
function validateChange(before: Stored, data: Fields) {
  requireThat(
    !before.owner || data.identifier === before.data.identifier,
    "Linked identifiers cannot be reassigned.",
  );
  if (before.kind === "student") {
    const delta = Number(data.semester) - Number(before.data.semester);
    requireThat(
      delta === 0 ||
        (delta === 1 &&
          before.data.status === "active" &&
          data.status === "active"),
      "Promotion requires an active student and exactly one semester.",
    );
    if (data.status === "graduated")
      requireThat(
        data.semester === "8",
        "Verify the final semester before graduation.",
      );
  }
}
function newPerson(
  kind: Kind,
  data: Fields,
  actor: string,
  now: number,
  batchId?: string,
): Stored {
  return {
    kind,
    data,
    id: randomUUID(),
    batchId,
    revision: 1,
    history: [
      {
        at: now,
        by: actor,
        action: batchId ? "Imported" : "Created",
        reason: "",
        data,
      },
    ],
  };
}
// Invoked on a private working copy. The caller persists once after all checks pass.
export function mutate(
  state: Register,
  accounts: Account[],
  actor: Actor,
  body: Record<string, unknown>,
  now: number,
  imported?: Fields[],
) {
  const mode = access(actor.active);
  requireThat(mode);
  const by = actor.account.identifier,
    action = body.action;
  requireThat(typeof action === "string");
  const event = (target: string, note = "") =>
    state.events.push({ actor: by, target, at: now, action, reason: note });
  if (action === "create" || action === "import") {
    requireThat(mode === "review");
    const kind = kindOf(body.kind);
    const report = reviewRows(
      state,
      kind,
      action === "import" ? imported : [body.data],
    );
    requireThat(
      !report.errors.length,
      report.errors[0]?.message ?? "Invalid record.",
    );
    const batchId = action === "import" ? randomUUID() : undefined;
    if (batchId)
      state.batches.unshift({
        id: batchId,
        kind,
        at: now,
        by,
        count: report.rows.length,
      });
    for (const row of report.rows) {
      const p = newPerson(kind, row, by, now, batchId);
      state.people.push(p);
      event(p.id);
    }
    return;
  }
  if (action === "rollback") {
    const batch = state.batches.find((b) => b.id === body.id);
    requireThat(
      mode === "review" && batch && undoable(state, batch),
      "Only an untouched, unlinked batch can be rolled back.",
    );
    const note = reason(body.reason);
    for (const p of state.people.filter((p) => p.batchId === batch.id)) {
      p.archived = true;
      p.revision++;
      event(p.id, note);
    }
    batch.rolledBack = now;
    return;
  }
  const p = state.people.find((p) => p.id === body.id && departmental(p));
  requireThat(
    p &&
      (mode !== "own" ||
        (p.owner === actor.account.id && p.kind === actor.active.role)),
  );
  requireThat(
    body.revision === p.revision,
    "This record changed. Refresh before trying again.",
  );
  if (action === "photo") {
    requireThat(
      mode === "own" &&
        typeof body.thumbnail === "string" &&
        body.thumbnail.startsWith("data:image/jpeg;base64,"),
    );
    p.photo = body.thumbnail;
    p.revision++;
    event(p.id);
    return;
  }
  if (action === "profile") {
    requireThat(mode === "own");
    p.contact = clean(p.kind, body.data, true);
    p.revision++;
    event(p.id);
    return;
  }
  if (action === "link") {
    requireThat(mode === "review" && !p.owner && eligible(p) && !p.pending);
    const account = accounts.find(
      (a) =>
        a.identifier === p.data.identifier &&
        current(a, now).some(
          (g) =>
            g.role === p.kind &&
            g.department?.id === actor.active.department?.id,
        ),
    );
    requireThat(
      account && !state.people.some((x) => x.owner === account.id),
      "A unique active account with this identifier and role is required.",
    );
    requireThat(
      account.name.trim() === p.data.name,
      "Verify that the account and record names match.",
    );
    p.owner = account.id;
    p.revision++;
    event(p.id, reason(body.reason));
    return;
  }
  if (action === "propose") {
    requireThat(mode !== "own" && !p.pending && eligible(p));
    const report = reviewRows(state, p.kind, [body.data], p.id);
    requireThat(!report.errors.length, report.errors[0]?.message);
    const data = report.rows[0];
    validateChange(p, data);
    requireThat(
      JSON.stringify(p.data) !== JSON.stringify(data),
      "No changes found.",
    );
    p.pending = {
      id: randomUUID(),
      by,
      at: now,
      data,
      reason: reason(body.reason),
      revision: p.revision,
    };
    p.revision++;
    event(p.id, p.pending.reason);
    return;
  }
  requireThat(
    mode === "review" &&
      (action === "approve" || action === "reject") &&
      p.pending &&
      body.change === p.pending.id,
  );
  const request = p.pending;
  requireThat(
    request.by !== by && p.owner !== actor.account.id,
    "A different authorized HOD must review this request.",
  );
  const note = reason(body.reason);
  if (action === "approve") {
    const report = reviewRows(state, p.kind, [request.data], p.id);
    requireThat(!report.errors.length, report.errors[0]?.message);
    validateChange(p, request.data);
    p.data = request.data;
    if (p.owner) {
      const account = accounts.find((a) => a.id === p.owner);
      requireThat(account);
      account.name = p.data.name;
      if (!eligible(p)) account.disabled = true;
      account.revision = (account.revision ?? 0) + 1;
    }
  }
  p.history.unshift({
    at: now,
    by,
    action: action === "approve" ? "Approved" : "Rejected",
    reason: note,
    data: action === "approve" ? p.data : request.data,
  });
  delete p.pending;
  p.revision++;
  event(p.id, note);
}
