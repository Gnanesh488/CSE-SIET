import {attendanceDrill} from "../../scripts/demo/linked-attendance";
import {identitySummary} from "@/server/integration/identity-links";
import { inspectIdentityLinks } from "@/server/integration/identity-links";
import { linkedIdentity, type Provider } from "@/server/auth/supabase";
import { academicDemo } from "../../scripts/demo/academics";
import { populateCampus } from "../../scripts/demo/campus";
import { render } from "@/server/reports/files";
import { parse as parseCsv } from "csv-parse/sync";
import { PDFDocument } from "pdf-lib";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { families } from "./notice-fixture";
import { PGlite } from "@electric-sql/pglite";
import { randomBytes, scryptSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { repository, database } from "@/server/auth/persistence";
import { capture, verifyArchive, recoverWorkspace, reconcile } from "@/server/auth/recovery";
import { connection } from "@/server/auth/connected";
import { CSE, type State } from "@/server/auth/policy";

let pg: PGlite;
const key = randomBytes(32).toString("hex");
const salt = randomBytes(16).toString("hex");
const password = randomBytes(24).toString("hex");
const replacement = randomBytes(24).toString("hex");
const seed: State = {
  accounts: [{
    id: "p1", name: "Synthetic learner", identifier: "SYN001",
    grants: [{ id: "g1", role: "student", department: CSE }],
    temporary: true, salt, hash: scryptSync(password, salt, 64).toString("hex"),
  }],
  audit: [], attendance: { records: {}, tickets: [], receipts: { example: "applied" } },
};
beforeAll(async () => {
  pg = new PGlite();
  await pg.exec("create schema app_private; create role authenticated; create role anon; create role service_role;");
  await pg.exec(readFileSync("supabase/migrations/202612300015_preview_storage.sql", "utf8"));
}, 120000);
afterAll(async () => { await pg.close(); });
beforeEach(async () => {
  await pg.exec("reset role; truncate app_private.preview_parts, app_private.preview_deliveries; update app_private.preview_head set revision=0, manifest=''; set role service_role;");
});
async function rpc(method: string, args: Record<string, unknown>) {
  const sql: Record<string, string> = {
    read: "select public.siet_preview_read($1) as v",
    save: "select public.siet_preview_save($1,$2,$3,$4) as v",
    delivery: "select public.siet_preview_delivery($1) as v",
  };
  const result = await pg.query<{v: unknown}>(sql[method],
    method === "save" ? [args.expected_revision, args.new_manifest, JSON.stringify(args.changes), args.delivery] : Object.values(args));
  return result.rows[0].v;
}
async function initialize() {
  const db = repository(rpc, key);
  expect(await db.read()).toBeNull();
  await db.save(seed, []);
  return db;
}
it("hydrates encrypted records and retains receipts across a new connection", async () => {
  const db = await initialize();
  expect(await db.read()).toBeUndefined();
  const next = repository(rpc, key);
  expect(await next.read()).toEqual(seed);
  expect(JSON.stringify(await rpc("read",{ known_revision: -1 }))).not.toContain("SYN001");
  await expect(repository(rpc, randomBytes(32).toString("hex")).read()).rejects.toThrow();
  expect(() => database({})).toThrow();
});
it("rejects stale writes, preserves the winner and commits deliveries atomically", async () => {
  const first = await initialize();
  const second = repository(rpc, key);
  await second.read();
  const delivery = [{ kind: "recovery" as const, identifier: "SYN001", value: "example" }];
  const updated = { ...seed, attendance: { ...seed.attendance!, receipts: { a: "accepted" } } };
  await first.save(updated, delivery);
  await expect(second.save(seed, delivery)).rejects.toThrow(/Stale revision/);
  expect(await second.read()).toEqual(updated);
  expect(await first.delivery(2)).toEqual(delivery);
  expect(await first.delivery(3)).toEqual([]);
  await expect(rpc("save", { expected_revision: 2, new_manifest: "x".repeat(60), changes: { bad: "short" }, delivery: null })).rejects.toThrow();
  expect(await repository(rpc,key).read()).toEqual(updated);
});
it("keeps database functions private and denies raw table reads to the service role", async () => {
  await initialize();
  await expect(pg.query("select * from app_private.preview_parts")).rejects.toThrow();
  for (const role of ["anon","authenticated"]) {
    await pg.exec("reset role; set role " + role);
    await expect(rpc("read", {known_revision: -1})).rejects.toThrow(/permission denied/);
    await expect(rpc("delivery", {requested_revision: 1})).rejects.toThrow(/permission denied/);
  }
});
it("publishes session and credential changes only after durable commit and reloads after restart", async () => {
  await initialize();
  let offline = true;
  const connect = connection(repository(async (method, args) => {
    if (offline && method === "save") throw Error("Simulated outage");
    return rpc(method,args);
  }, key));
  const app = await connect();
  await expect(app.login("SYN001",password,undefined,replacement)).rejects.toThrow(/outage/);
  expect(await app.login("SYN001",password)).toBe("temporary");
  offline = false;
  const user = await app.login("SYN001",password,undefined,replacement);
  if (!user || typeof user === "string") throw Error("Expected session");
  expect((await connect()).read(user.token)?.identifier).toBe("SYN001");
  const restarted = await connection(repository(rpc,key))();
  expect(restarted.read(user.token)).toBeNull();
  expect(await restarted.login("SYN001",password)).toBeNull();
  expect(await restarted.login("SYN001",replacement)).toMatchObject({session:{identifier:"SYN001"}});
  await Promise.all([restarted.requestRecovery("SYN001"),restarted.requestRecovery("SYN001")]);
  const db = repository(rpc,key);
  expect((await db.read())?.audit).toHaveLength(1);
  expect(db.revision).toBe(4);
  expect((await db.delivery(4))[0].kind).toBe("recovery");
  expect((await connect()).read(user.token)).toBeNull();
  await expect(app.requestRecovery("SYN001")).rejects.toThrow(/revision changed/);
}, 20000);

it("recognizes a committed write after a lost acknowledgement without duplicating delivery", async () => {
  await initialize();
  let writes = 0;
  const db = repository(async (method,args) => {
    const result = await rpc(method,args);
    if (method === "save") {
      writes++;
      throw Error("Response lost");
    }
    return result;
  },key);
  await db.read();
  await db.save(seed,[{kind:"temporary",identifier:"SYN001",value:"demo"}]);
  expect(db.revision).toBe(2);
  expect(writes).toBe(1);
  expect(await db.delivery(2)).toHaveLength(1);
  expect(await db.read()).toBeUndefined();
});

import type { ObjectStorage } from "@/server/auth/objects";
import { hash } from "@/server/campus/core";
import { inspectWorkspace, jobHealth } from "@/server/reports/monitor";
import { enqueue } from "@/server/campus/parents";
import { runJobs } from "@/server/reports/worker";
import { change, home } from "@/server/reports/service";
import { preview } from "@/server/reports/sources";
import { blank } from "@/shared/reports";

function bucket() {
  const files = new Map<string,Buffer>();
  const provider: ObjectStorage = {
    async assertPrivate() {},
    async put(path,bytes) {
      if (files.has(path)) throw Error("Duplicate");
      files.set(path,bytes);
    },
    async get(path) {
      const bytes = files.get(path);
      if (!bytes) throw Error("Missing");
      return bytes;
    },
  };
  return { files, provider };
}
function attached(): State {
  return {
    ...structuredClone(seed),
    register: {
      events: [], batches: [], people: [{
        id: "s1", kind: "student", owner:"p1", revision: 1, history: [],
        data: { name: "Sample", identifier: "SYN001" }, photo: "data:image/jpeg;base64,YWJj",
      }],
    },
    campus: {
      receipts: {}, events: [{
        kind: "assignment", id: "event-1", by:"p1", person:"s1", ref:"example", at:1, v:{},
        files: ["one.txt","two.txt"].map(name => ({name,bytes:"c2FtcGxl"})),
      }],
    },
  };
}

import {verifySession,testAccount} from "@/server/integration/verify-session";

describe("linked storage", () => {
  let legacy: { manifest: string; parts: Record<string,string> };
  beforeAll(async () => {
    await pg.exec("reset role; truncate app_private.preview_parts; update app_private.preview_head set revision=0, manifest='';");
    await initialize();
    legacy = await rpc("read",{ known_revision: -1 }) as typeof legacy;
    await pg.exec(readFileSync("supabase/migrations/202612300016_linked_storage.sql","utf8"));
  });
  beforeEach(async () => {
    await pg.exec("reset role; truncate app_private.preview_entities; update app_private.preview_head set linked=false; set role service_role;");
  });
  it("separates assessment grants from attendance and restricts coordinator review",async()=>{
    const d=academicDemo(Date.parse("2027-01-04T06:30:00+05:30"));
    const open=()=>repository(rpc,key,bucket().provider);
    const db=open();
    await db.read();
    await db.save(JSON.parse(JSON.stringify(d.state)),[]);
    const actors=[d.coordinator,d.faculty[0],d.faculty[1],d.students[0]];
    const pins=actors.map(({account,active},i)=>({identifier:account.identifier,accountId:account.id,
      subject:crypto.randomUUID(),email:"assessment"+i+"@example.invalid",
      assessment:i===2 ? undefined : {role:active.role,grantId:i===0 ? account.grants[3].id : active.id}}));
    const verify:Provider=async()=>"verified";
    let now=d.now;
    const clock=()=>now;
    expect(identitySummary(d.state,pins,now).ok).toBe(true);
    const bad=structuredClone(pins);
    bad[0].assessment!.grantId=d.coordinator.active.id;
    bad[1].assessment!.grantId=d.faculty[1].active.id;
    bad[3].assessment!.grantId="inactive";
    expect(identitySummary(d.state,bad,now)).toMatchObject({ok:false,totals:{invalidAssessmentPins:3}});
    const wrong=await connection(open(),linkedIdentity(bad,verify,false,"academics"),clock)();
    const denied=await wrong.login(pins[1].identifier,password);
    if (!denied || typeof denied==="string") throw Error();
    expect(wrong.assessments(denied.token)).toBeNull();
    const app=await connection(open(),linkedIdentity(pins,verify,false,"academics"),clock)();
    async function login(i:number) {
      const result=await app.login(pins[i].identifier,password);
      if (!result || typeof result==="string") throw Error();
      expect(app.attendance(result.token)).toBeNull();
      return result;
    }
    const reviewer=await login(0);
    expect(app.assessments(reviewer.token)).toBeNull();
    await app.switch(reviewer.token,reviewer.session.csrf,d.coordinator.account.grants[3].id);
    expect(app.assessments(reviewer.token)?.mode).toBe("review");
    const teacher=await login(1);
    expect(app.assessments(teacher.token)?.mode).toBe("faculty");
    await expect(app.updateAssessments(teacher.token,"invalid",{})).rejects.toThrow();
    const mentor=await app.switch(teacher.token,teacher.session.csrf,d.faculty[0].account.grants[1].id);
    expect(app.assessments(teacher.token)).toBeNull();
    await expect(app.updateAssessments(teacher.token,mentor!.csrf,{})).rejects.toThrow();
    const unbound=await login(2);
    expect(app.hasAssessments(unbound.token)).toBe(false);
    const student=await login(3);
    expect(app.hasAssessments(student.token)).toBe(true);
    expect(app.studentStatement(student.token,student.session.csrf)).toBeNull();
    now+=300000;
    expect(app.assessments(student.token)).toBeNull();
    expect(await db.read()).toBeUndefined();
  },60000);

  it("requires account, role and grant pins for linked attendance, including replays and corrections",async()=>{
    const d=populateCampus(academicDemo(Date.parse("2027-01-04T06:30:00+05:30")));
    const files=bucket();
    const open=()=>repository(rpc,key,files.provider);
    const db=open();
    await db.read();
    await db.save(JSON.parse(JSON.stringify(d.state)),[]);
    const actors=[d.students[0],d.hod,d.faculty[0],d.faculty[1]];
    const users=actors.map(a=>({identifier:a.account.identifier,password,role:a.active.role,code:"123456"}));
    const pins=actors.map(({account,active},i)=>({identifier:account.identifier,accountId:account.id,
      subject:crypto.randomUUID(),email:"attendance"+i+"@example.invalid",
      attendance:i===3 ? undefined : {role:active.role,grantId:active.id}}));
    const verify:Provider=async(_,pass,mfa,code)=>pass===password && (!mfa || code==="123456")?"verified":null;
    const clock=()=>d.now;
    const academic=pins.map(row=>({...row,assessment:row.attendance}));
    expect(()=>linkedIdentity(pins,verify,true,"academics")).toThrow(/assessment/);
    expect(identitySummary(d.state,academic,d.now)).toMatchObject({
      ok:true,totals:{assessmentPins:3,invalidAssessmentPins:0}});
    const checked=identitySummary(d.state,pins,d.now);
    expect(checked).toMatchObject({ok:true,totals:{attendancePins:3,invalidAttendancePins:0}});
    const wrong=structuredClone(pins);
    wrong[2].attendance!.grantId=actors[3].active.id;
    expect(identitySummary(d.state,wrong,d.now).ok).toBe(false);
    const ambiguous=structuredClone(d.state);
    ambiguous.register!.people.push({...d.faculty[0].person,id:"second-profile"});
    expect(identitySummary(ambiguous,pins,d.now).ok).toBe(false);
    expect(()=>linkedIdentity([pins[3]],verify,false,true)).toThrow();
    const readOnly=await connection(open(),linkedIdentity(pins,verify,true),clock)();
    const teacher=await readOnly.login(users[2].identifier,password);
    if (!teacher || typeof teacher==="string") throw Error();
    expect(readOnly.attendance(teacher.token)).toBeNull();
    await expect(readOnly.updateAttendance(teacher.token,teacher.session.csrf,{})).rejects.toThrow();
    const identity=linkedIdentity(academic,verify,true,true);
    await expect(connection(repository(rpc,key),identity,clock)()).rejects.toThrow(/storage/);
    let now=d.now;
    const app=await connection(open(),identity,()=>now)();
    expect(await verifySession(app,users[2],true)).toMatchObject({attendanceRead:true,role:"faculty"});
    const unbound=await app.login(users[3].identifier,password);
    if (!unbound || typeof unbound==="string") throw Error();
    expect(app.hasAttendance(unbound.token)).toBe(false);
    await expect(app.updateAttendance(unbound.token,unbound.session.csrf,{})).rejects.toThrow();
    const actor=await app.login(users[2].identifier,password);
    if (!actor || typeof actor==="string") throw Error();
    expect(app.hasAttendance(actor.token)).toBe(true);
    await expect(app.updateAttendance(actor.token,"invalid",{})).rejects.toThrow();
    const mentor=await app.switch(actor.token,actor.session.csrf,d.faculty[0].account.grants[1].id);
    expect(mentor?.active.role).toBe("mentor");
    expect(app.attendance(actor.token)).toBeNull();
    await expect(app.updateAttendance(actor.token,mentor!.csrf,{})).rejects.toThrow();
    const combined=await connection(open(),linkedIdentity(academic,verify,true,"academics"),clock)();
    expect(await verifySession(combined,users[0],true,true,true)).toMatchObject({assessmentRead:true,subjects:6});
    expect(await attendanceDrill(combined,users,open,()=>{},true)).toEqual({
      rosterSize:12,duplicatePrevented:true,correctionApproved:true,
      assessmentsPublished:12,assessmentCorrection:true,studentStatementVerified:true});
    const fresh=await app.login(users[2].identifier,password);
    if (!fresh || typeof fresh==="string") throw Error();
    now+=300000;
    expect(app.attendance(fresh.token)).toBeNull();
    await expect(app.updateAttendance(fresh.token,fresh.session.csrf,{})).rejects.toThrow();
  },60000);

  it("validates all 24 student sessions and HOD access without changing the workspace",async()=>{
    const d=populateCampus(academicDemo(Date.parse("2027-01-04T06:30:00+05:30")));
    const open=()=>repository(rpc,key,files.provider);
    const files=bucket();
    const db=open();
    await db.read();
    await db.save(JSON.parse(JSON.stringify(d.state)),[]);
    const pins=[...d.students,d.hod].map(({account:a},i)=>({
      accountId:a.id,identifier:a.identifier,subject:crypto.randomUUID(),email:"user"+i+"@example.invalid",
    }));
    const verify=vi.fn<Provider>(async(_,pass,mfa,code)=>
      pass===password && (!mfa || code==="123456") ? "verified" : null);
    const app=await connection(open(),linkedIdentity(pins,verify,true))();
    const ended=vi.fn(app.logout);
    const observed=new Proxy(app,{get(target,k){return k==="logout" ? ended : Reflect.get(target,k);}});
    for(const {account} of d.students){
      const request={role:"student",identifier:account.identifier,password};
      const result=await verifySession(observed,request);
      expect(result).toEqual({role:"student",subjects:6,signIn:true,restrictedAccess:true,logout:true});
    }
    const admin={role:"hod",identifier:d.hod.account.identifier,password,code:"123456"};
    expect(await verifySession(observed,admin)).toMatchObject({role:"hod",subjects:0});
    await expect(verifySession(observed,{...admin,role:"student"})).rejects.toThrow(/identity/);
    expect(ended).toHaveBeenCalledTimes(26);
    for (const [token] of ended.mock.calls) expect(app.read(token)).toBeNull();
    for(const invalid of [{role:"mentor"},{code:""},{code:123456},{password:""},{identifier:""}])
      expect(()=>testAccount({...admin,...invalid})).toThrow();
    expect(verify).toHaveBeenCalledTimes(26);
    expect(await db.read()).toBeUndefined();
  },60000);

  it("shares overlapping revision checks, orders them after writes and recovers after a failed read",async()=>{
    await initialize();
    let reads=0, fail=false;
    const connect=connection(repository(async(method,args)=>{
      if(method==="read"){
        reads++;
        if(fail) throw Error("Unavailable");
      }
      return rpc(method,args);
    },key));
    const apps=await Promise.all(Array.from({length:200},()=>connect()));
    expect(reads).toBe(1);
    expect(new Set(apps).size).toBe(1);
    const app=apps[0];
    const before=connect();
    const writing=app.login("SYN001",password,undefined,replacement);
    const after=connect();
    expect(before).not.toBe(after);
    const [,user,current]=await Promise.all([before,writing,after]);
    if(!user || typeof user==="string") throw Error("Expected sign-in");
    expect(reads).toBe(3);
    expect(current.read(user.token)?.identifier).toBe("SYN001");
    fail=true;
    const failed=await Promise.allSettled([connect(),connect(),connect()]);
    expect(failed.every(r=>r.status==="rejected")).toBe(true);
    expect(reads).toBe(4);
    fail=false;
    expect((await connect()).read(user.token)?.identifier).toBe("SYN001");
    expect(reads).toBe(5);
  },20000);

  it("connects a pinned sandbox identity to a read-only dashboard without accepting local credentials",async()=>{
    const state=structuredClone(seed);
    state.accounts[0].temporary=false;
    state.accounts[0].grants.push({id:"g2",role:"hod",department:CSE});
    state.register={batches:[],events:[],people:[{kind:"student",id:"s",owner:"p1",revision:1,
      data:{identifier:"SYN001",name:"Test student",status:"active",semester:"3"},history:[]}]};
    const db=repository(rpc,key);
    await db.read();
    await db.save(state,[]);
    const binding={accountId:"p1",identifier:"SYN001",email:"test@example.invalid",subject:crypto.randomUUID()};
    const verify=vi.fn<Provider>(async(_,pass,mfa,code)=>{
      if(pass!==replacement) return null;
      return mfa && code!=="123456" ? "mfa" : "verified";
    });
    expect(()=>linkedIdentity([{...binding,accountId:undefined}],verify)).toThrow();
    const unbound=await connection(repository(rpc,key),linkedIdentity([{...binding,accountId:"other"}],verify))();
    expect(await unbound.login("SYN001",replacement,"123456")).toBeNull();
    expect(verify).not.toHaveBeenCalled();
    const connect=connection(repository(rpc,key),linkedIdentity([binding],verify));
    const app=await connect();
    expect(app.external).toBe(true);
    expect(await app.login("SYN001",password)).toBeNull();
    expect(await app.login("SYN001",replacement)).toBe("mfa");
    const user=await app.login("SYN001",replacement,"123456");
    if(!user || typeof user==="string") throw Error("Expected provider sign-in");
    const {token,session}=user;
    expect(session.expires-Date.now()).toBeLessThanOrEqual(300000);
    expect(app.overview(token,"invalid")).toBeNull();
    expect(app.studentStatement(token,session.csrf)).toBeNull();
    const storage=bucket().provider;
    const inspected=await inspectIdentityLinks(repository(rpc,key,storage),[binding]);
    expect(inspected).toMatchObject({ok:true,totals:{privileged:1,studentProfiles:1}});
    expect(JSON.stringify(inspected)).not.toMatch(/SYN001|example.invalid|Test student/);
    expect((await inspectIdentityLinks(repository(rpc,key,storage),[{...binding,accountId:"wrong"}])).ok).toBe(false);
    const enabled=await connection(repository(rpc,key),linkedIdentity([binding],verify,true))();
    const scoped=await enabled.login("SYN001",replacement,"123456");
    if (!scoped || typeof scoped==="string") throw Error("Expected scoped student");
    expect(enabled.studentStatement(scoped.token,"bad")).toBeNull();
    expect(enabled.studentStatement(scoped.token,scoped.session.csrf)?.terms).toEqual([]);
    expect(enabled.assessments(scoped.token)).toBeNull();
    expect(enabled.attendance(scoped.token)).toBeNull();
    const switched=await enabled.switch(scoped.token,scoped.session.csrf,"g2");
    expect(enabled.studentStatement(scoped.token,scoped.session.csrf)).toBeNull();
    expect(enabled.studentStatement(scoped.token,switched!.csrf)).toBeNull();
    expect(app.overview(token,session.csrf)?.metrics.length).toBeGreaterThan(0);
    const hod=await app.switch(token,session.csrf,"g2");
    expect(app.overview(token,session.csrf)).toBeNull();
    const summary=app.overview(token,hod!.csrf);
    expect(summary).toMatchObject({students:[],unlinked:[],mentors:[],tasks:[],progress:[]});
    expect(summary?.metrics).toContainEqual({label:"Active students",value:1});
    expect(app.records(token)).toBeNull();
    expect(app.directory(token)).toBeNull();
    await expect(app.updateOverview(token,hod!.csrf,{})).rejects.toThrow();
    await app.requestRecovery("SYN001");
    expect(await db.read()).toBeUndefined();
    state.accounts[0].disabled=true;
    await db.save(state,[]);
    expect((await connect()).read(token)).toBeNull();
    expect(await (await connect()).login("SYN001",replacement,"123456")).toBeNull();
  },20000);

  it("restores the populated department and opens every saved report in four formats", async()=>{
    const d=populateCampus(academicDemo(Date.parse("2027-01-04T06:30:00+05:30")));
    const state: State = JSON.parse(JSON.stringify(d.state));
    const files=bucket(), copy=bucket();
    const open=()=>repository(rpc,key,files.provider);
    const db=open();
    await db.read();
    await db.save(state,[]);
    const pass=randomBytes(32).toString("hex");
    const backup=await capture(open,"disposable-source",pass);
    expect(backup.totals).toMatchObject({accounts:41,students:24,offers:12,gradebooks:12,reports:14});
    expect(backup.totals.attendance).toBeGreaterThan(10);
    files.files.clear();
    await pg.exec("reset role; truncate app_private.preview_entities, app_private.preview_deliveries; update app_private.preview_head set linked=false,revision=0,manifest=''; set role service_role;");
    const fresh=randomBytes(32).toString("hex");
    const target=()=>repository(rpc,fresh,copy.provider);
    const start=performance.now();
    const recovery=await recoverWorkspace(backup.bytes,pass,target,"disposable-target");
    expect(recovery.totals).toEqual(backup.totals);
    const restored=await target().read();
    expect(restored).toEqual(state);
    console.log("Synthetic recovery",JSON.stringify({...recovery.totals,restoreMs:Math.round(performance.now()-start)}));
    for (const run of restored!.reporting!.runs) {
      const r=run.report;
      const bundle=await JSZip.loadAsync(await render(r,"zip"),{checkCRC32:true});
      expect(JSON.parse(await bundle.file("source.json")!.async("text")))
        .toMatchObject({reference:r.reference,rows:r.rows.length,source:r.source});
      const csv=parseCsv(await bundle.file("report.csv")!.async("nodebuffer"),{bom:true});
      expect(csv).toHaveLength(r.rows.length+1);
      expect(csv[0]).toEqual(r.columns);
      const book=new ExcelJS.Workbook();
      await book.xlsx.load(await bundle.file("report.xlsx")!.async("arraybuffer"));
      const sheet=book.getWorksheet("Report")!;
      expect(sheet.rowCount).toBe(r.rows.length+1);
      for(const [i,row] of [r.columns,...r.rows].entries())
        expect(row.map((_,j)=>sheet.getCell(i+1,j+1).text)).toEqual(row);
      const doc=await JSZip.loadAsync(await bundle.file("report.docx")!.async("nodebuffer"),{checkCRC32:true});
      expect(await doc.file("word/document.xml")!.async("text")).toContain(r.reference);
      const pdf=await PDFDocument.load(await bundle.file("report.pdf")!.async("uint8array"));
      expect(pdf.getPageCount()).toBeGreaterThan(0);
    }
  },120000);

  it("recovers private files and linked records under fresh keys without replaying deliveries", async () => {
    const source = bucket(), dest = bucket();
    const open = () => repository(rpc,key,source.provider);
    const db = open();
    await db.read();
    const state = attached();
    await db.save(state,[{kind:"temporary",identifier:"SYN001",value:"never-replay"}]);
    await db.save(state,[]);
    const password = randomBytes(32).toString("hex");
    const result = await capture(open, "source", password);
    expect(result.revision).toBe(2);
    expect(result.totals).toMatchObject({photos:1,attachments:2,people:1,accounts:1,events:1});
    expect(result.bytes.includes(Buffer.from("SYN001"))).toBe(false);
    expect(verifyArchive(result.bytes,password).totals).toEqual(result.totals);
    await expect(recoverWorkspace(result.bytes,password,open,"source")).rejects.toThrow(/separate/);
    await expect(recoverWorkspace(result.bytes,password,open,"another")).rejects.toThrow(/empty/);
    source.files.clear();
    await expect(capture(open,"source",password)).rejects.toThrow(/Missing/);

    // Simulate loss of both stores, then restore to a clean target.
    await pg.exec("reset role; truncate app_private.preview_entities, app_private.preview_deliveries; update app_private.preview_head set linked=false,revision=0,manifest=''; set role service_role;");
    const fresh = randomBytes(32).toString("hex");
    const target = () => repository(rpc,fresh,dest.provider);
    const damaged = Buffer.from(result.bytes);
    damaged[damaged.length-1] ^= 1;
    await expect(recoverWorkspace(damaged,password,target,"dest")).rejects.toThrow();
    await expect(recoverWorkspace(result.bytes,password+"x",target,"dest")).rejects.toThrow();
    expect(dest.files.size).toBe(0);
    const outcome = await recoverWorkspace(result.bytes,password,target,"dest");
    expect(outcome.restoredRevision).toBe(1);
    expect(dest.files.size).toBe(2);
    expect(await target().read()).toEqual(state);
    expect(await target().delivery(1)).toEqual([]);
    await expect(recoverWorkspace(result.bytes,password,target,"dest")).rejects.toThrow(/empty/);
  }, 30000);

  it("refuses missing account links, damaged reference sets and incomplete attachment writes", async () => {
    const state = attached();
    state.register!.people[0].owner = "missing";
    expect(() => reconcile(state)).toThrow(/directory/);
    const external = bucket();
    const open = () => repository(rpc,key,external.provider);
    const original = open();
    await original.read();
    await original.save(attached(),[]);
    const pass = randomBytes(32).toString("hex");
    const saved = await capture(open,"source",pass);
    await pg.exec("reset role; truncate app_private.preview_entities; update app_private.preview_head set linked=false,revision=0,manifest=''; set role service_role;");
    const dest = bucket();
    dest.provider.put = async () => {throw Error("Upload failed");};
    const target = () => repository(rpc,key,dest.provider);
    await expect(recoverWorkspace(saved.bytes,pass,target,"dest")).rejects.toThrow();
    expect(await target().read()).toBeNull();
  }, 15000);

  it("migrates a real 015 snapshot and rewrites only the changed receipt row", async () => {
    await pg.exec("reset role");
    await pg.query("update app_private.preview_head set revision=1,manifest=$1",[legacy.manifest]);
    for (const [part,value] of Object.entries(legacy.parts))
      await pg.query("insert into app_private.preview_parts values ($1,$2)",[part,value]);
    await pg.exec("set role service_role");
    const db = repository(rpc,key);
    expect(await db.read()).toEqual(seed);
    expect(db.linked).toBe(false);
    await db.save(seed,[]);
    expect(db.linked).toBe(true);
    expect(await repository(rpc,key).read()).toEqual(seed);
    const next = structuredClone(seed);
    next.attendance!.receipts.example = "changed";
    await db.save(next,[]);
    await pg.exec("reset role");
    expect((await pg.query("select kind from app_private.preview_entities where revision=3")).rows)
      .toEqual([{kind:"attendance_receipt"}]);
    await pg.exec("set role service_role");
    await expect(pg.query("select * from app_private.preview_entities")).rejects.toThrow();
  });
  it("uses the Supabase storage client over a simulated private HTTP gateway", async () => {
    const env = {
      SIET_SUPABASE_URL: "https://synthetic.supabase.co",
      SIET_STORAGE_SERVICE_KEY: "test-" + randomBytes(16).toString("hex"),
      SIET_STORAGE_KEY_HEX: key,
      SIET_STORAGE_BUCKET: "preview-files",
    };
    const objects = new Map<string,ArrayBuffer>();
    let publicAccess = false;
    const transport: typeof fetch = async (url, init) => {
      const request = new Request(url, init);
      const path = new URL(request.url).pathname;
      if (request.headers.get("apikey") !== env.SIET_STORAGE_SERVICE_KEY)
        return new Response(null, {status:403});
      if (path.startsWith("/rest/v1/rpc/siet_preview_"))
        return Response.json(await rpc(path.split("siet_preview_")[1], await request.json()));
      if (path === "/storage/v1/bucket/preview-files")
        return Response.json({ id: "preview-files", public: publicAccess });
      if (!path.startsWith("/storage/v1/object/preview-files/v1/")) throw Error("Unexpected path");
      if (request.method === "POST") {
        expect(request.headers.get("x-upsert")).toBe("false");
        objects.set(path, await request.arrayBuffer());
        return Response.json({Key:path,Id:"sample"});
      }
      return new Response(objects.get(path));
    };
    vi.stubGlobal("fetch",transport);
    try {
      const db = database(env);
      await db.read();
      await db.save(attached(),[]);
      expect(objects.size).toBe(2);
      expect(await database(env).read()).toEqual(attached());
      publicAccess = true;
      await expect(database(env).read()).rejects.toThrow(/private preview bucket/);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("round trips photos and repeated uploads as two private ciphertext objects", async () => {
    const {files,provider} = bucket();
    const db = repository(rpc,key,provider);
    await db.read();
    const state = attached();
    await db.save(state,[]);
    expect(files.size).toBe(2);
    for (const [path,data] of files) {
      expect(path).toMatch(/^v1\/[a-f0-9]{64}\.bin$/);
      expect(data.toString()).not.toContain("c2FtcGxl");
    }
    expect(await repository(rpc,key,provider).read()).toEqual(state);
    await expect(repository(rpc,key).read()).rejects.toThrow(/bucket/);
    state.campus!.events[0].files.pop();
    await db.save(state,[]);
    expect(await repository(rpc,key,provider).read()).toEqual(state);
    files.clear();
    await expect(repository(rpc,key,provider).read()).rejects.toThrow(/Missing/);
  });
  it("rejects a public bucket and refuses to commit an unverified upload", async () => {
    const {provider} = bucket();
    provider.assertPrivate = async () => {throw Error("Public bucket");};
    const db = repository(rpc,key,provider);
    await db.read();
    await expect(db.save(attached(),[])).rejects.toThrow(/Public/);
    provider.assertPrivate = async () => {};
    provider.put = async () => {throw Error("Upload failed");};
    await expect(db.save(attached(),[])).rejects.toThrow(/Missing/);
    expect(await repository(rpc,key).read()).toBeNull();
  });
  it("checks storage and the outstanding queue without calling a provider or mutating the workspace", async()=>{
    const state = {...families(12),accounts:seed.accounts};
    enqueue(state,10,"sandbox");
    const {provider} = bucket();
    const db=repository(rpc,key,provider);
    await db.read();
    await db.save(state,[]);
    const readOnly = vi.fn(async(method:string,args:Record<string,unknown>)=>{
      if(method!=="read") throw Error("Unexpected write");
      return rpc(method,args);
    });
    const checked = await inspectWorkspace(repository(readOnly,key,provider),false,20);
    expect(checked).toMatchObject({revision:1,totals:{students:12},
      health:{attention:true,transportMismatch:true,notices:{queued:12,pendingSandbox:12}}});
    expect(JSON.stringify(checked)).not.toMatch(/child-|0000000000|Private synthetic|guardian|SYN001/);
    expect(readOnly).toHaveBeenCalledTimes(2);
    expect(await db.read()).toBeUndefined();
    await expect(inspectWorkspace(db,true)).rejects.toThrow(/new storage/);
    await expect(inspectWorkspace(repository(rpc,key),true)).rejects.toThrow(/Private object/);
    provider.assertPrivate=async()=>{throw Error("Public bucket");};
    await expect(inspectWorkspace(repository(rpc,key,provider),true)).rejects.toThrow(/Public bucket/);
  },20000);
  it("rejects a moving snapshot during read-only validation",async()=>{
    const {provider} = bucket();
    const db=repository(rpc,key,provider);
    await db.read();
    await db.save(seed,[]);
    let reads=0;
    const racing=repository(async(method,args)=>{
      if(method==="read" && ++reads===2) await db.save(seed,[]);
      return rpc(method,args);
    },key,provider);
    await expect(inspectWorkspace(racing,false)).rejects.toThrow(/changed during/);
  },20000);
  it("counts earlier failed deliveries even if the worker has nothing left to retry",async()=>{
    const state={...families(1),accounts:seed.accounts};
    const db=repository(rpc,key);
    await db.read();
    await db.save(state,[]);
    for (const n of [10,60010,180010])
      await runJobs(repository(rpc,key),n,{SIET_SIMULATED_UNAVAILABLE_CHANNELS:"SMS"});
    const idle=await runJobs(repository(rpc,key),900000,{});
    expect(idle).toMatchObject({exhausted:0,simulated:0,health:{attention:true,notices:{review:1}}});
  },20000);
  it("rejects duplicate notices, inconsistent receipt chains and transport switches before recovery",()=>{
    const state={...families(1),accounts:seed.accounts};
    enqueue(state,10,"sandbox");
    const events=state.campus!.events, notice=events.at(-1)!;
    events.push({...notice,id:"duplicate"});
    expect(()=>reconcile(state)).toThrow(/duplicate/);
    events.pop();
    const receipt={...notice,id:"delivery-1",ref:notice.id,kind:"delivery",
      v:{transport:"sandbox",receipt:"test_123456",status:"Awaiting receipt"}};
    events.push(receipt);
    expect(()=>reconcile(state)).not.toThrow();
    events.push({...receipt,id:"delivery-2",v:{...receipt.v,status:"Sandbox confirmed",receipt:"test_changed"}});
    expect(()=>reconcile(state)).toThrow(/receipt/);
    events.at(-1)!.v={status:"Simulated sent"};
    expect(()=>reconcile(state)).toThrow(/receipt/);
    events.at(-1)!.v={...receipt.v,status:"Sandbox confirmed"};
    expect(()=>reconcile(state)).not.toThrow();
    events.push({...notice,id:"other",v:{...notice.v,key:"other-key"}},
      {...receipt,id:"duplicate-receipt",ref:"other"});
    expect(()=>reconcile(state)).toThrow(/receipt was reused/);
    events.splice(-2);
    events.push({...receipt,id:"delivery-3"});
    expect(()=>reconcile(state)).toThrow(/completed/);
  });
  it("reuses the sandbox operation after a failed SQL commit and resumes receipt polling after restart",async()=>{
    const state = {...structuredClone(seed),...families(1),accounts:seed.accounts};
    const db = repository(rpc,key);
    await db.read();
    await db.save(state,[]);
    const calls: string[] = [];
    const env = {SIET_NOTICE_MODE:"sandbox",SIET_NOTICE_URL:"https://gateway.example.invalid",
      SIET_NOTICE_TOKEN:randomBytes(32).toString("hex"),SIET_SYNTHETIC_DEV:"1",
      SIET_STORAGE_MODE:"supabase-preview",SIET_REPORT_WORKER:"external"};
    vi.stubGlobal("fetch",vi.fn(async(url:string,init:RequestInit)=>{
      const id=url.split("/").at(-1)!;
      calls.push(init.method+":"+id);
      return Response.json({key:id,channel:"SMS",sandbox:true,receipt:"opaque_12345",
        status:init.method==="GET"?"delivered":"accepted"});
    }));
    try {
      const broken=repository(async(method,args)=>{
        if(method==="save") throw Error("Commit interrupted");
        return rpc(method,args);
      },key);
      await expect(runJobs(broken,10,env)).rejects.toThrow("Commit interrupted");
      expect((await runJobs(repository(rpc,key),20,env)).awaiting).toBe(1);
      expect(calls[0]).toEqual(calls[1]);
      expect((await runJobs(repository(rpc,key),60019,env)).confirmed).toBe(0);
      expect((await runJobs(repository(rpc,key),60020,env)).confirmed).toBe(1);
      await runJobs(repository(rpc,key),180020,env);
      expect(calls).toEqual([calls[0],calls[0],calls[0].replace("PUT","GET")]);
      const after=await repository(rpc,key).read();
      expect(after?.campus?.events.filter(e=>e.kind==="delivery").map(e=>e.v.status))
        .toEqual(["Awaiting receipt","Sandbox confirmed"]);
      expect(JSON.stringify(after?.audit)).not.toMatch(/opaque_12345|summary|child-/);
    } finally { vi.unstubAllGlobals(); }
  },20000);
  it("commits a notice-only worker tick once across competing database workers", async () => {
    const state = structuredClone(seed);
    const contact = {guardian:"Synthetic",guardianPhone:"0000000000"};
    state.register = {events:[],batches:[], people:[{id:"s",kind:"student",revision:1,
      data:{semester:"3",status:"active"},contact,history:[]}]};
    const base = {ref:"s",by:"hod",person:"",files:[],at:5};
    state.campus = {receipts:{},events:[
      {...base,id:"c",kind:"consent",v:{consent:"Granted",language:"English",channels:"SMS",
        topics:"Announcements",snapshot:hash([contact.guardian,contact.guardianPhone])}},
      {...base,id:"n",kind:"notice",v:{body:"Synthetic reminder"}}
    ]};
    const db = repository(rpc,key);
    await db.read();
    await db.save(state,[]);
    const runs = await Promise.allSettled([1,2].map(()=>runJobs(repository(rpc,key),10)));
    expect(runs.some(r => r.status === "fulfilled" && r.value.simulated === 1)).toBe(true);
    expect((await runJobs(repository(rpc,key),12)).simulated).toBe(0);
    const after = await repository(rpc,key).read();
    expect(after?.campus?.events.map(e => e.kind)).toEqual(["consent","notice","message","delivery"]);
    expect(after?.audit).toHaveLength(1);
  },20000);
  it("retains only one scheduled result across competing workers and preserves a live student session", async () => {
    const state = structuredClone(seed);
    const account = state.accounts[0];
    account.temporary = false;
    const actor = {account,active:account.grants[0]};
    const n = Date.parse("2026-10-05T09:00:00+05:30");
    const spec = { ...blank("overview"), title:"Personal summary" };
    const reference = preview(state,actor,n,spec).report.reference;
    change(state,actor,n,{action:"save",spec,reference});
    const page = home(state,actor,n);
    change(state,actor,n,{action:"schedule",template:page.templates[0].id,recipient:page.identity,
      start:"2026-10-06",cadence:"Once",format:"xlsx"});
    const db = repository(rpc,key);
    await db.read();
    await db.save(state,[]);
    const connect = connection(repository(rpc,key));
    const session = await (await connect()).login("SYN001",password);
    if (!session || typeof session === "string") throw Error("Login failed");
    const tomorrow = n + 86400000;
    expect(jobHealth(state,tomorrow,false).reports).toMatchObject({due:1,overdue:0});
    expect(jobHealth(state,tomorrow+86400000,false)).toMatchObject({attention:true,reports:{due:1,overdue:1}});
    const attempts = await Promise.allSettled([1,2].map(() => runJobs(repository(rpc,key),tomorrow)));
    expect(attempts.some(r => r.status === "fulfilled" && r.value.checked === 1)).toBe(true);
    expect((await connect()).read(session.token)?.identifier).toBe("SYN001");
    expect((await runJobs(repository(rpc,key),tomorrow)).checked).toBe(0);
    const after = await repository(rpc,key).read();
    expect(after?.reporting?.runs).toHaveLength(1);
    expect(after?.reporting?.jobs[0].status).toBe("Completed");
  },20000);
});
