// Disposable GitHub-hosted Linux runner only. No deployment, provider secrets or real data.
import { createJiti } from "jiti";
import { resolve, join } from "node:path";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { parseEnv, isDeepStrictEqual } from "node:util";
import { setTimeout as wait } from "node:timers/promises";
import { Secret, TOTP } from "otpauth";

const env = process.env;
if (process.argv[2] === "--ci" && env.GITHUB_ACTIONS !== "true") {
  console.log("Disposable Supabase validation runs on GitHub Actions only. Local stack check skipped.");
  process.exit(0);
}
if (env.GITHUB_ACTIONS !== "true" || env.RUNNER_ENVIRONMENT !== "github-hosted" ||
    env.RUNNER_OS !== "Linux" || env.NODE_ENV === "production" ||
    Object.keys(env).some(k=>k.startsWith("SIET_") || k.startsWith("SUPABASE_")))
  throw Error("Use an isolated GitHub-hosted Linux runner without SIET or Supabase configuration.");

const j = createJiti(import.meta.url,{alias:{"@":resolve("src")}});
const {academicDemo} = await j.import("./demo/academics.ts");
const {populateCampus} = await j.import("./demo/campus.ts");
const {connection} = await j.import("../src/server/auth/connected.ts");
const {providerClient,sandboxProvider,linkedIdentity} = await j.import("../src/server/auth/supabase.ts");
const {storageConnection} = await j.import("../src/server/auth/persistence.ts");
const {capture,recoverWorkspace,verifyArchive} = await j.import("../src/server/auth/recovery.ts");
const {verifySession} = await j.import("../src/server/integration/verify-session.ts");
const {inspectIdentityLinks} = await j.import("../src/server/integration/identity-links.ts");
const {inspectWorkspace} = await j.import("../src/server/reports/monitor.ts");

const secret = () => randomBytes(32).toString("hex");
const ensure = value => { if (!value) throw Error("Check failed."); };
let step;
function stage(name) {
  step = name;
  console.log("Synthetic Supabase / " + name);
}
const url = "http://127.0.0.1:54321";
const sql = ["015_preview_storage","016_linked_storage"].map(name =>
  readFileSync("supabase/migrations/202612300"+name+".sql","utf8")).join("\n");
async function isolated(work) {
  const id = "siet" + randomBytes(6).toString("hex");
  const cwd = mkdtempSync(join(tmpdir(),id));
  const opts = {cwd,encoding:"utf8",stdio:"pipe",timeout:300000,maxBuffer:16*1024*1024};
  const cli = (...args) => execFileSync("npx",["--yes","supabase@2.75.0",...args],opts);
  let started = false;
  try {
    stage("initialize disposable project");
    cli("init");
    const path = join(cwd,"supabase/config.toml");
    const config = readFileSync(path,"utf8").replace(/^project_id = .*$/m,'project_id = "' + id + '"')
      .replace(/\[auth\.mfa\.totp\][^[]+/,section=>section.replaceAll("= false","= true"));
    ensure(config.includes('project_id = "'+id+'"') && config.includes("enroll_enabled = true"));
    writeFileSync(path,config);
    stage("start isolated Postgres, REST, Storage and Auth");
    started = true;
    cli("start","-x","realtime,imgproxy,studio,edge-runtime,logflare,vector,supavisor,postgres-meta");
    const keys = parseEnv(cli("status","-o","env"));
    ensure(keys.API_URL === url && keys.ANON_KEY && keys.SERVICE_ROLE_KEY);
    stage("apply linked storage migrations");
    execFileSync("docker",["exec","-i","supabase_db_"+id,"psql","-U","postgres","-d","postgres","-v","ON_ERROR_STOP=1"],
      {...opts,input:"CREATE SCHEMA app_private;\n"+sql+"\nNOTIFY pgrst, 'reload schema';\n"});
    const bucket = "siet-private-"+id;
    const key = secret();
    const open = ()=>storageConnection(url,keys.SERVICE_ROLE_KEY,key,bucket);
    const client = ()=>providerClient(url,keys.ANON_KEY);
    const admin = providerClient(url,keys.SERVICE_ROLE_KEY);
    // The next project reuses the loopback port. Let closed sockets drain
    // after synchronous Docker operations and require a fresh service response.
    await wait(500);
    stage("wait for new REST schema and require revision zero");
    let ready = false;
    for(let i=0;i<30 && !ready;i++) {
      const draft = open();
      let current;
      try { current = await draft.read(); }
      catch { await wait(750); continue; }
      ensure(current === null && draft.revision === 0 && draft.linkedCapable);
      ready = true;
    }
    ensure(ready);
    stage("wait for Storage API and require empty bucket list");
    let listing;
    for(let i=0;i<20;i++){
      listing = await admin.storage.listBuckets();
      if (!listing.error) break;
      await wait(750);
    }
    ensure(!listing.error && listing.data.length === 0);
    stage("create and verify private bucket");
    const created = await admin.storage.createBucket(bucket,{public:false});
    if (created.error) {
      // A lost acknowledgement is safe only if this unique bucket exists
      // and the storage service independently confirms private access.
      await open().assertPrivateStorage();
    }
    await open().assertPrivateStorage();
    return await work({id,open,client,admin,bucket});
  } finally {
    try { if (started) cli("stop","--no-backup"); }
    finally { rmSync(cwd,{recursive:true,force:true}); }
  }
}

async function run() {
  const data = populateCampus(academicDemo(Date.parse("2027-01-04T06:30:00+05:30")));
  let state = JSON.parse(JSON.stringify(data.state));
  let mail, attendance;
  state.register.people[0].photo = "data:image/png;base64,"+randomBytes(48).toString("base64");
  const password = secret();
  const archive = await isolated(async({id,open,client,admin,bucket})=>{
    stage("save and independently read synthetic records");
    const db = open();
    ensure(await db.read() === null);
    await db.save(state,[]);
    ensure(isDeepStrictEqual(await open().read(),state));
    const before = await inspectWorkspace(open(),false);
    ensure(before.totals.students === 24 && before.totals.reports === 14 && before.totals.photos > 0);
    stage("check anonymous and authenticated storage permissions");
    const publicClient = client();
    async function restricted() {
      const r = await publicClient.rpc("siet_preview_read",{known_revision:-1});
      ensure(r.error && (r.status === 401 || r.status === 403 || r.status === 404));
      const files = await publicClient.storage.from(bucket).list("v1");
      ensure(!files.error && files.data.length === 0);
    }
    await restricted();
    stage("create synthetic student and HOD identities");
    const pins = [];
    const users = [];
    for (const actor of [data.students[0],data.hod,data.faculty[0]]) {
      const {identifier,id:accountId} = actor.account;
      const email = randomUUID()+"@example.com";
      const pass = secret();
      const added = await admin.auth.admin.createUser({email,password:pass,email_confirm:true});
      ensure(!added.error && added.data.user);
      pins.push({identifier,accountId,email,subject:added.data.user.id,
        assessment:{grantId:actor.active.id,role:actor.active.role},
        attendance:{grantId:actor.active.id,role:actor.active.role}});
      users.push({identifier,password:pass,role:actor.active.role});
    }
    const directory = await inspectIdentityLinks(open(),pins);
    ensure(directory.ok && directory.totals.assessmentPins===3 && directory.totals.studentProfiles === 1 && directory.totals.privileged === 1);
    const identity = linkedIdentity(pins,sandboxProvider(pins,client),true);
    const app = await connection(open(),identity)();
    stage("student sign-in, semester, logout");
    const student = await verifySession(app,users[0]);
    ensure(student.subjects === 6);
    stage("privileged login requires MFA");
    ensure(await app.login(users[1].identifier,users[1].password) === null);
    const auth = publicClient.auth;
    ensure(!(await auth.signInWithPassword({email:pins[1].email,password:users[1].password})).error);
    await restricted();
    stage("enrol disposable TOTP factor");
    const factor = await auth.mfa.enroll({factorType:"totp"});
    ensure(!factor.error);
    const generator = new TOTP({secret:Secret.fromBase32(factor.data.totp.secret)});
    ensure(!(await auth.mfa.challengeAndVerify({factorId:factor.data.id,code:generator.generate()})).error);
    ensure(!(await auth.signOut({scope:"local"})).error);
    stage("privileged sign-in with fresh TOTP, dashboard and logout");
    ensure(await app.login(users[1].identifier,users[1].password) === "mfa");
    await wait(31000 - Date.now()%30000);
    await verifySession(app,{...users[1],code:generator.generate()});
    stage("prepare linked attendance with a fresh privileged code");
    const {attendanceDrill}=await j.import("./demo/linked-attendance.ts");
    const academicIdentity=linkedIdentity(pins,sandboxProvider(pins,client),true,"academics");
    const writer=await connection(open(),academicIdentity,()=>data.now)();
    await wait(31000 - Date.now()%30000);
    users[1].code=generator.generate();
    attendance=await attendanceDrill(writer,users,open,stage,true);
    const {checkMailWorker} = await import("./stack-mail.mjs");
    mail = await checkMailWorker(open,data.now+1000,stage);
    stage("capture and verify encrypted backup after worker restart");
    const updated = await inspectWorkspace(open(),true);
    state = await open().read();
    const saved = await capture(open,id,password);
    ensure(saved.revision === updated.revision && saved.revision > before.revision);
    ensure(isDeepStrictEqual(verifyArchive(saved.bytes,password).totals,updated.totals));
    return saved;
  });
  const restored = await isolated(async({id,open,admin,client})=>{
    stage("recover into second empty database with new key and bucket");
    const start = Date.now();
    const result = await recoverWorkspace(archive.bytes,password,open,id);
    const check = await inspectWorkspace(open(),false);
    ensure(check.revision === 1 && isDeepStrictEqual(check.totals,result.totals));
    ensure(isDeepStrictEqual(await open().read(),state));
    const restoreMs=Date.now()-start;
    // This second Docker project is discarded by isolated() immediately afterwards.
    stage("hosted demo full 65-account seed and private attachment readback");
    const {hostedFixture}=await j.import("./demo/hosted.ts");
    const {hostedLogin}=await j.import("../src/server/auth/hosted-auth.ts");
    const fixture=hostedFixture(Date.now());
    const db=open();
    await db.read();
    await db.save(fixture.state,[]);
    ensure(isDeepStrictEqual(await open().read(),fixture.state));
    const verify=hostedLogin(admin,client);
    const connectDemo=()=>connection(open(),undefined,Date.now,verify)();
    const demo=await connectDemo();
    const creds=role=>fixture.credentials.find(c=>c.identifier==="DEMO-"+role);
    stage("hosted student sign-in and protected dashboard");
    const learner=creds("STUDENT");
    const signed=await demo.login(learner.identifier,learner.password);
    ensure(signed?.session?.active.role==="student" && demo.overview(signed.token,signed.session.csrf));
    ensure(demo.tool(signed.token,signed.session.csrf,"online"));
    ensure(!demo.directory(signed.token));
    stage("hosted parent read-only portal and HOD authenticator");
    ensure(demo.family({identifier:learner.identifier,code:fixture.parentCodes[learner.identifier]})?.page);
    const head=creds("HOD");
    ensure(await demo.login(head.identifier,head.password)==="mfa");
    const code=new TOTP({secret:Secret.fromBase32(head.totp)}).generate();
    const chief=await demo.login(head.identifier,head.password,code);
    ensure(chief?.session?.active.role==="hod" && demo.directory(chief.token));
    stage("hosted restart, subject pin, credential recovery and blocked user");
    const restarted=await connectDemo();
    ensure(!restarted.read(signed.token));
    ensure((await restarted.login(learner.identifier,learner.password))?.session);
    await restarted.requestRecovery(learner.identifier);
    const persisted=open();
    const current=await persisted.read();
    const sub=current.accounts.find(a=>a.identifier===learner.identifier).hosted.subject;
    const [reset]=await persisted.delivery(persisted.revision);
    const changed=secret();
    ensure(await restarted.recover(learner.identifier,reset.value,changed));
    ensure((await restarted.login(learner.identifier,changed))?.session);
    ensure(!(await admin.auth.admin.updateUserById(sub,{ban_duration:"1h"})).error);
    ensure(!await restarted.login(learner.identifier,changed));
    return {restoreMs,hostedDemo:true,students:result.totals.students,reports:result.totals.reports};
  });
  console.log(JSON.stringify({scope:"ephemeral-supabase",student:true,hodMfa:true,privateStorage:true,
    restore:true,...attendance,...mail,...restored,productionReady:false}));
}
try { await run(); }
catch (error) {
  // Never dump a CLI environment, SQL payload or provider exception.
  console.error(JSON.stringify({ok:false,failedStep:step,exitCode:error?.status ?? null}));
  if (step?.startsWith("start isolated") || step?.startsWith("initialize disposable")) {
    const diagnostics = String(error?.stderr ?? "");
    for(const flag of ["ETARGET","not found","rate limit","timeout","unhealthy","denied","failed to pull",
      "connection refused","no space left","already in use","unknown flag","invalid config","TLS handshake"])
      if (diagnostics.toLowerCase().includes(flag.toLowerCase())) console.error(flag);
  }
  process.exitCode = 1;
}
