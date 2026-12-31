// Operator tool for the linked application workspace, including private uploads.
import { createJiti } from "jiti";
import { basename, join } from "node:path";
import { linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
const loader = createJiti(import.meta.url);
const { database } = await loader.import("../src/server/auth/persistence.ts");
const { validOrigin } = await loader.import("../src/server/auth/domain.ts");
const { capture, verifyArchive, recoverWorkspace, maxBackup } =
  await loader.import("../src/server/auth/recovery.ts");
const env = process.env;
const password = env.SIET_BACKUP_PASSPHRASE;
const directory = "backups/database";
const [action, name, ...extra] = process.argv.slice(2);
const started = Date.now();

function read(file) {
  if (statSync(file).size > maxBackup) throw Error();
  return readFileSync(file);
}
function backupFile() {
  if (!name || name !== basename(name) || !/^[a-z0-9_-]+\.siet$/i.test(name)) throw Error();
  return join(directory, name);
}
async function save() {
  const result = await capture(() => database(env), env.SIET_SUPABASE_URL, password);
  mkdirSync(directory, {recursive:true,mode:0o700});
  const work = mkdtempSync(join(directory, ".verify-"));
  try {
    const temp = join(work,"workspace");
    writeFileSync(temp,result.bytes,{flag:"wx",mode:0o600,flush:true});
    const onDisk = read(temp);
    if (!onDisk.equals(result.bytes)) throw Error();
    const verified = verifyArchive(onDisk,password);
    const file = "workspace-" + verified.captured + "-r" + verified.revision + "-" + randomUUID() + ".siet";
    linkSync(temp,join(directory,file));
    return {file,...verified};
  } finally {
    rmSync(work,{recursive:true,force:true});
  }
}
async function run() {
  if (!password || password === env.SIET_STORAGE_KEY_HEX || password === env.SIET_RESTORE_KEY_HEX ||
      password === env.SIET_STORAGE_SERVICE_KEY || password === env.SIET_RESTORE_SERVICE_KEY ||
      extra.length || env.NODE_ENV === "production") throw Error();
  if (action === "verify") return verifyArchive(read(backupFile()),password);
  if (env.SIET_SYNTHETIC_DEV !== "1" || env.SIET_STORAGE_MODE !== "supabase-preview" ||
      !validOrigin(env.SIET_DEV_ORIGIN) || (env.SIET_IDENTITY_MODE ?? "local") !== "local") throw Error();
  if (action === "restore") {
    const dest = {
      SIET_SUPABASE_URL: env.SIET_RESTORE_URL,
      SIET_STORAGE_KEY_HEX: env.SIET_RESTORE_KEY_HEX,
      SIET_STORAGE_SERVICE_KEY: env.SIET_RESTORE_SERVICE_KEY,
      SIET_STORAGE_BUCKET: env.SIET_RESTORE_BUCKET,
    };
    if (!dest.SIET_STORAGE_BUCKET || !dest.SIET_SUPABASE_URL ||
        dest.SIET_SUPABASE_URL === env.SIET_SUPABASE_URL) throw Error();
    return recoverWorkspace(read(backupFile()),password,() => database(dest),dest.SIET_SUPABASE_URL);
  }
  if (action !== "backup" || name) throw Error();
  for (let attempt = 1; attempt <= 3; attempt++) {
    try { return {...await save(),attempt}; }
    catch {
      if (attempt === 3) throw Error();
      await sleep(1000 * attempt);
    }
  }
}
try {
  const result = await run();
  console.log(JSON.stringify({ operation:action, verified:true, durationMs: Date.now()-started, ...result }));
} catch {
  console.error("Database archive operation failed. Check the isolated configuration, private files and passphrase. After a failed restore keep the target offline and inspect it before retrying.");
  process.exitCode = 1;
}
