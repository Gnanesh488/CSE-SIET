import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { parseAccounts } from "./domain";
import type { State } from "./policy";
import type { repository } from "./persistence";

type Open = () => ReturnType<typeof repository>;
const magic = Buffer.from("SIET-WORKSPACE-01");
export const maxBackup = 256 * 1024 * 1024;
const key = (secret: string, salt: Buffer) => {
  if (typeof secret !== "string" || secret.trim().length < 20)
    throw Error("A separate backup passphrase of at least 20 characters is required.");
  return scryptSync(secret, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
};

export function reconcile(state: State) {
  const accounts = new Set(parseAccounts(state.accounts).map(a => a.id));
  if (!Array.isArray(state.audit)) throw Error("Missing audit history.");
  const people = state.register?.people ?? [];
  const ids = new Set<string>(), students = new Set<string>();
  for (const person of people) {
    if (!person.id || ids.has(person.id) || (person.owner && !accounts.has(person.owner)))
      throw Error("Invalid directory link.");
    ids.add(person.id);
    if (person.kind === "student") students.add(person.id);
    if (person.photo && typeof person.photo !== "string") throw Error("Missing private photo.");
  }
  const staff = new Set(people.filter(p=>p.kind==="faculty").map(p=>p.id));
  const subjects = new Set((state.courses?.subjects ?? []).map(s=>s.id));
  const offers = new Set<string>();
  for (const offer of state.courses?.offers ?? []) {
    if (!offer.id || offers.has(offer.id) || !subjects.has(offer.subject) ||
        offer.duties.some(d=>!staff.has(d.faculty))) throw Error("Invalid subject or teaching assignment.");
    offers.add(offer.id);
    if (offer.seats.some(s => !students.has(s.student)) ||
        new Set(offer.seats.map(s=>s.student)).size !== offer.seats.length)
      throw Error("Invalid enrolment.");
  }
  const sheets = Object.entries(state.attendance?.records ?? {});
  for (const [id,{meeting,history}] of sheets) {
    const roster = new Set(meeting.roster.map(p=>p.id));
    if (meeting.id !== id || !offers.has(meeting.offer) || !history.length ||
        !meeting.periods.length || !roster.size || roster.size !== meeting.roster.length ||
        meeting.roster.some(p=>!students.has(p.id))) throw Error("Invalid attendance link.");
    // Historical enrolment can differ from today's. Each actual revision must
    // cover the roster captured with that class, including every lab period.
    for (const change of history) {
      if (Object.keys(change.marks).length !== roster.size) throw Error("Incomplete attendance revision.");
      for (const group of [change.marks,change.adjusted ?? {}]) {
        for (const [student,marks] of Object.entries(group)) {
          if (!roster.has(student) || typeof marks !== "string" ||
              marks.length !== meeting.periods.length || !/^[PA]+$/.test(marks))
            throw Error("Invalid attendance revision.");
        }
      }
    }
  }
  for (const run of state.reporting?.runs ?? []) {
    const r=run.report;
    if (!r || run.reference !== r.reference || run.source !== r.source ||
        run.count !== r.rows.length || !r.columns.length ||
        r.rows.some(row=>row.length !== r.columns.length)) throw Error("Inconsistent saved report.");
  }
  const books = Object.entries(state.assessments ?? {});
  for (const [id, book] of books) {
    if (!offers.has(id) || book.components.some(c => Object.keys(c.rows).some(p => !students.has(p))))
      throw Error("Invalid assessment link.");
  }
  const events = state.campus?.events ?? [];
  const messages = new Map<string, string>();
  const keys = new Set<string>();
  const receipts = new Map<string, string>();
  const receiptOwners = new Map<string,string>();
  const finished = new Set<string>();
  let attachments = 0;
  for (const event of events) {
    if (event.kind === "message") {
      if (!event.id || !event.v.key || messages.has(event.id) || keys.has(event.v.key) ||
          (event.v.transport && event.v.transport !== "sandbox"))
        throw Error("Invalid or duplicate notice.");
      messages.set(event.id, event.v.transport || "simulate");
      keys.add(event.v.key);
    }
    if (event.kind === "delivery" || event.kind === "retryDelivery") {
      const mode = messages.get(event.ref);
      if (!mode) throw Error("Orphaned notice receipt.");
      if (finished.has(event.ref)) throw Error("Notice already completed.");
      if (event.kind === "delivery") {
        const {status, receipt, transport} = event.v;
        if (mode === "sandbox") {
          const prior = receipts.get(event.ref);
          if (transport !== "sandbox" ||
              !["Awaiting receipt","Sandbox confirmed","Retry scheduled","Needs review"].includes(status) ||
              (!receipt && ["Awaiting receipt","Sandbox confirmed"].includes(status)) ||
              (prior && prior !== receipt) || (receipt && !/^[a-zA-Z0-9_-]{8,96}$/.test(receipt)))
            throw Error("Inconsistent sandbox receipt.");
          if (receipt) {
            if (receiptOwners.has(receipt) && receiptOwners.get(receipt) !== event.ref)
              throw Error("A sandbox receipt was reused for another notice.");
            receiptOwners.set(receipt,event.ref);
            receipts.set(event.ref, receipt);
          }
        } else if (transport || receipt || !["Simulated sent","Failed"].includes(status))
          throw Error("Invalid simulated delivery.");
        if (status === "Simulated sent" || status === "Sandbox confirmed") finished.add(event.ref);
      }
    }
    for (const upload of event.files) {
      if (typeof upload.bytes !== "string" || !upload.bytes) throw Error("Missing attachment.");
      attachments++;
    }
  }
  return {
    accounts: accounts.size, people: people.length, students: students.size,
    photos: people.filter(p => !!p.photo).length, offers: offers.size,
    attendance: sheets.length, gradebooks: books.length, events: events.length,
    attachments, reports: state.reporting?.runs.length ?? 0, audit: state.audit.length,
  };
}

type Snapshot = {
  source: string;
  revision: number;
  captured: number;
  totals: ReturnType<typeof reconcile>;
  state: State;
};
function summary(s: Snapshot) {
  return { revision: s.revision, captured: s.captured, totals: s.totals };
}
// Read from a new repository so each referenced object is fetched and verified.
// All metadata, including the source identity, is inside the authenticated body.
export async function capture(open: Open, source: string, password: string) {
  const salt = randomBytes(16), iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(password, salt), iv);
  const db = open();
  const captured = Date.now();
  const state = await db.read();
  if (!state || !db.linked || !source) throw Error("Expected an initialized linked workspace.");
  const data: Snapshot = { source, revision: db.revision, captured, totals: reconcile(state), state };
  cipher.setAAD(magic);
  const bytes = Buffer.concat([magic, salt, iv, cipher.update(JSON.stringify(data), "utf8"),
    cipher.final(), cipher.getAuthTag()]);
  if (bytes.length > maxBackup) throw Error("Backup exceeds the operator tool size limit.");
  return { bytes, ...summary(data) };
}

function decode(bytes: Buffer, password: string): Snapshot {
  const n = magic.length;
  if (bytes.length <= n + 44 || bytes.length > maxBackup || !bytes.subarray(0, n).equals(magic))
    throw Error("Invalid workspace archive.");
  const decipher = createDecipheriv("aes-256-gcm", key(password, bytes.subarray(n, n + 16)),
    bytes.subarray(n + 16, n + 28));
  decipher.setAAD(magic);
  decipher.setAuthTag(bytes.subarray(-16));
  const raw = Buffer.concat([decipher.update(bytes.subarray(n + 28, -16)), decipher.final()]);
  const saved = JSON.parse(raw.toString("utf8")) as Snapshot;
  if (!saved.source || !Number.isSafeInteger(saved.revision) || saved.revision < 1 ||
      !Number.isSafeInteger(saved.captured) || !isDeepStrictEqual(saved.totals, reconcile(saved.state)))
    throw Error("Backup reconciliation failed.");
  return saved;
}

export function verifyArchive(bytes: Buffer, password: string) {
  return summary(decode(bytes, password));
}

export async function recoverWorkspace(bytes: Buffer, password: string, open: Open, destination: string) {
  const saved = decode(bytes, password);
  if (!destination || destination === saved.source) throw Error("Use a separate recovery destination.");
  const target = open();
  if (await target.read() !== null || !target.linkedCapable || target.revision !== 0)
    throw Error("Recovery requires a new empty database with linked storage.");
  // save() requires the same revision and checks every private file before commit.
  // Never replay temporary passwords or recovery deliveries from the source.
  await target.save(saved.state, []);
  const check = open();
  const actual = await check.read();
  if (!actual || !check.linked || check.revision !== 1 ||
      !isDeepStrictEqual(reconcile(actual), saved.totals) || !isDeepStrictEqual(saved.state, actual))
    throw Error("The destination failed independent readback. Keep it offline.");
  return { ...summary(saved), restoredRevision: check.revision };
}
