import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createJiti } from "jiti";

const root = resolve("data/private/demos");
const pointer = resolve(root,"current-cse.json");
const sessionFormat = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const writePrivate = (file,data) => writeFileSync(file,JSON.stringify(data),{flag:"wx",mode:0o600});
const read = file => JSON.parse(readFileSync(file,"utf8"));

function resume(session) {
  if (typeof session!=="string" || !sessionFormat.test(session)) throw Error("Invalid CSE demo folder.");
  const dir=resolve(root,session);
  const {date,credentials,parentCodes={}}=read(resolve(dir,"accounts.credentials.json"));
  const saved=read(resolve(dir,"identity-v2.json"));
  if (!Array.isArray(credentials) || !Array.isArray(saved.accounts) || !saved.register ||
      !saved.audit?.some(e=>e.action==="demo.setup") || !credentials.every(c=>
        saved.accounts.some(a=>a.identifier===c.identifier)))
    throw Error("The saved demo is incomplete. Keep its local files for recovery.");
  return {session,date,credentials,parentCodes,resumed:true};
}

export async function prepareDemo({fresh=false,session:requested}={}) {
  if (process.env.NODE_ENV === "production") throw Error("The demo requires local development mode.");
  if (requested!==undefined) return resume(requested);
  if (!fresh && existsSync(pointer)) return resume(read(pointer).session);

  const loader = createJiti(import.meta.url, { alias: { "@": resolve("src") } });
  const { academicDemo } = await loader.import("./academics.ts");
  const { populateCampus } = await loader.import("./campus.ts");
  const previousMode=process.env.SIET_NOTICE_MODE;
  process.env.SIET_NOTICE_MODE="simulate";
  let demo;
  try {
    demo=populateCampus(academicDemo(Date.now(),"college"));
  } finally {
    if (previousMode===undefined) delete process.env.SIET_NOTICE_MODE;
    else process.env.SIET_NOTICE_MODE=previousMode;
  }
  const {populateTools}=await loader.import("./tools.ts");
  const parentCodes=populateTools(demo);
  const session = randomUUID();
  const directory = resolve(root,session);
  mkdirSync(root, { recursive: true, mode: 0o700 });
  mkdirSync(directory, { mode: 0o700 });
  writePrivate(resolve(directory,"identity-v2.json"),demo.state);
  writePrivate(resolve(directory,"accounts.credentials.json"),{date:demo.today,credentials:demo.credentials,parentCodes});
  // Switch only after both files have been saved. Older workspaces are untouched.
  if (fresh) {
    const temp=pointer+"."+session;
    writePrivate(temp,{session});
    renameSync(temp,pointer);
  } else {
    writePrivate(pointer,{session});
  }
  return {session,credentials:demo.credentials,date:demo.today,parentCodes,resumed:false};
}

export function demoEnv(session, port) {
  return {
    ...Object.fromEntries(Object.entries(process.env).filter(([key])=>!key.startsWith("SIET_"))),
    SIET_STORAGE_MODE: "local",
    SIET_IDENTITY_MODE: "local",
    SIET_NOTICE_MODE: "simulate",
    SIET_SIMULATED_UNAVAILABLE_CHANNELS: "",
    SIET_REPORT_WORKER: "local",
    SIET_SYNTHETIC_DEV: "1",
    SIET_DEV_ORIGIN: "http://127.0.0.1:" + port,
    SIET_DEMO_SESSION: session,
    NEXT_TELEMETRY_DISABLED: "1",
  };
}
