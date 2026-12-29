// Offline backup and non-overwriting restore for the single-process synthetic store.
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
} from "node:crypto";
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  existsSync,
  statSync,
} from "node:fs";
import { join, dirname } from "node:path";
const magic = Buffer.from("SIET-LOCAL-01");
function read(path) {
  if (statSync(path).size > 256 * 1024 * 1024)
    throw Error("File exceeds local limit.");
  return readFileSync(path);
}
function validate(bytes) {
  const s = JSON.parse(bytes.toString("utf8"));
  if (
    !Array.isArray(s.accounts) ||
    !s.accounts.length ||
    !Array.isArray(s.audit)
  )
    throw Error("Invalid local store.");
  const ids = new Set(s.accounts.map((x) => x.id));
  if (
    ids.size !== s.accounts.length ||
    s.register?.people.some((p) => p.owner && !ids.has(p.owner))
  )
    throw Error("Account link mismatch.");
  const students = new Set(
    s.register?.people.filter((p) => p.kind === "student").map((p) => p.id),
  );
  const offers = new Set(s.courses?.offers.map((o) => o.id));
  for (const [id, book] of Object.entries(s.assessments ?? {})) {
    if (
      !offers.has(id) ||
      book.components.some((c) =>
        Object.keys(c.rows).some((k) => !students.has(k)),
      )
    )
      throw Error("Assessment link mismatch.");
  }
  for (const r of Object.values(s.attendance?.records ?? {})) {
    if (
      !offers.has(r.meeting.offer) ||
      !r.history.length ||
      r.meeting.roster.some((p) => !students.has(p.id))
    )
      throw Error("Attendance link mismatch.");
  }
}
function key(salt) {
  const password = process.env.SIET_BACKUP_PASSPHRASE;
  if (!password || password.length < 20)
    throw Error("Use a private passphrase of at least 20 characters.");
  return scryptSync(password, salt, 32, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
}
function run() {
  const [action, path, folder] = process.argv.slice(2);
  if (!path || !["backup", "restore"].includes(action))
    throw Error("Expected backup FILE or restore FILE NEW_DIRECTORY.");
  if (action === "backup") {
    const data = read("data/private/identity-v2.json");
    validate(data);
    const salt = randomBytes(16),
      iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key(salt), iv);
    cipher.setAAD(magic);
    const body = Buffer.concat([cipher.update(data), cipher.final()]);
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    writeFileSync(
      path,
      Buffer.concat([magic, salt, iv, cipher.getAuthTag(), body]),
      { flag: "wx", mode: 0o600 },
    );
    console.log("Encrypted local snapshot created.");
    return;
  }
  if (!folder || existsSync(folder))
    throw Error("Specify a new recovery directory.");
  const data = read(path),
    n = magic.length;
  if (!data.subarray(0, n).equals(magic) || data.length <= n + 44)
    throw Error("Invalid snapshot.");
  const cipher = createDecipheriv(
    "aes-256-gcm",
    key(data.subarray(n, n + 16)),
    data.subarray(n + 16, n + 28),
  );
  cipher.setAAD(magic);
  cipher.setAuthTag(data.subarray(n + 28, n + 44));
  const restored = Buffer.concat([
    cipher.update(data.subarray(n + 44)),
    cipher.final(),
  ]);
  validate(restored);
  mkdirSync(folder, { mode: 0o700 });
  writeFileSync(join(folder, "identity-v2.json"), restored, {
    flag: "wx",
    mode: 0o600,
  });
  console.log("Verified and restored to a new directory.");
}
try {
  run();
} catch {
  console.error(
    "Snapshot operation failed. Check the file, passphrase, links and unused output path.",
  );
  process.exitCode = 1;
}
