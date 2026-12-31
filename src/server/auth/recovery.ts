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
  const offers = new Set((state.courses?.offers ?? []).map(o => o.id));
  for (const offer of state.courses?.offers ?? []) {
    if (offer.seats.some(s => !students.has(s.student))) throw Error("Invalid enrolment.");
  }
  const sheets = Object.values(state.attendance?.records ?? {});
  for (const sheet of sheets) {
    if (!offers.has(sheet.meeting.offer) || !sheet.history.length ||
        sheet.meeting.roster.some(p => !students.has(p.id))) throw Error("Invalid attendance link.");
  }
  const books = Object.entries(state.assessments ?? {});
  for (const [id, book] of books) {
    if (!offers.has(id) || book.components.some(c => Object.keys(c.rows).some(p => !students.has(p))))
      throw Error("Invalid assessment link.");
  }
  const events = state.campus?.events ?? [];
  let attachments = 0;
  for (const event of events) {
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
