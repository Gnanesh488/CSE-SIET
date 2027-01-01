// Disposable synthetic fixtures only. This drill has no CLI or remote target.
import { assessmentDrill } from "./linked-assessments";
import { randomUUID } from "node:crypto";
import { strict as assert } from "node:assert";
import { drain, acknowledgement, type Draft } from "@/shared/attendance-sync";
import type { Connected } from "@/server/auth/connected";
import type { repository } from "@/server/auth/persistence";

type User={identifier:string; password:string; role:string; code?:string};
export async function attendanceDrill(app:Connected, users:User[], open:()=>ReturnType<typeof repository>,
    stage:(name:string)=>void, withAssessments=false) {
  async function login(role:string) {
    const user=users.find(u=>u.role===role)!;
    const result=await app.login(user.identifier,user.password,user.code);
    if (!result || typeof result==="string" || result.session.active.role!==role)
      throw Error("Missing linked synthetic session.");
    assert.equal(app.assessments(result.token)?.mode,withAssessments ?
      (role==="hod" ? "review" : role) : undefined);
    assert.equal(app.records(result.token),null);
    assert.equal(app.directory(result.token),null);
    assert.equal(app.attendance(result.token)?.mode,role);
    return result;
  }
  stage("authenticate attendance users and load assigned register");
  const hod=await login("hod"), student=await login("student"), faculty=await login("faculty");
  const roster=app.attendance(faculty.token)!;
  const sheet=roster.sheets.find(s=>s.available && !s.locked && !s.history.length &&
    s.opens<=roster.now && s.kind==="Extra");
  assert(sheet && sheet.roster.length===12 && sheet.periods.length===1);
  const personal=()=>app.attendance(student.token)!.sheets.find(s=>s.id===sheet.id)!;
  const self=personal().roster[0].id;
  assert.equal(personal().roster.length,1);
  const marks=Object.fromEntries(sheet.roster.map(p=>[p.id,p.id===self?"A":"P"]));
  const draft:Draft={send:true,label:"Synthetic offline submission",op:{
    session:sheet.id,action:"submit",base:sheet.base,key:randomUUID(),marks,reason:"",
  }};
  const snapshot=open();
  const initial=await snapshot.read();
  assert(initial);
  const start=snapshot.revision;
  stage("submit offline draft and lose the first acknowledgement");
  let lost=true, removed=0;
  const sync=()=>drain([draft],async op=>{
    const reply=await app.updateAttendance(faculty.token,faculty.session.csrf,op);
    if (lost) {
      lost=false;
      throw Error("Simulated response loss after commit.");
    }
    assert.equal(reply.result,"duplicate");
    const response=await acknowledgement(Response.json(reply),roster);
    assert(typeof response!=="string");
    return "";
  },{async remove(key){assert.equal(key,draft.op.key);removed++;},
     async hold(){throw Error("Unexpected rejection.");}},()=>true);
  assert.equal((await sync()).retry,1);
  assert.equal(removed,0);
  const persisted=await snapshot.read();
  assert.equal(persisted?.attendance?.records[sheet.id].history.length,1);
  assert.equal(snapshot.revision,start+1);
  stage("verify retry receipt and restricted student projection");
  assert.equal((await sync()).completed,1);
  assert.equal(removed,1);
  assert.equal(await snapshot.read(),undefined);
  assert.deepEqual(personal().history.at(-1)?.marks,{[self]:"A"});
  await assert.rejects(app.updateAttendance(faculty.token,faculty.session.csrf,
    {...draft.op,key:randomUUID()}),/Conflict/);
  await assert.rejects(app.updateAttendance(student.token,student.session.csrf,
    {...draft.op,key:randomUUID(),base:personal().base}));
  stage("student discrepancy and independent HOD decision");
  const request={action:"request",key:randomUUID(),session:sheet.id,base:personal().base,
    marks:{[self]:"P"},reason:"Review synthetic attendance entry"};
  assert.equal((await app.updateAttendance(student.token,student.session.csrf,request)).result,"applied");
  const ticket=app.attendance(hod.token)!.tickets.find(t=>t.session===sheet.id && t.status==="Pending");
  assert(ticket);
  const review={action:"approve",session:sheet.id,ticket:ticket.id,base:ticket.base,key:randomUUID(),
    reason:"Independently verified synthetic correction"};
  await assert.rejects(app.updateAttendance(faculty.token,faculty.session.csrf,review));
  assert.equal((await app.updateAttendance(hod.token,hod.session.csrf,review)).result,"applied");
  assert.deepEqual(personal().history.at(-1)?.marks,{[self]:"P"});
  const stored=await snapshot.read();
  assert.equal(snapshot.revision,start+3);
  assert.equal(stored?.attendance?.records[sheet.id].history.length,2);
  assert.equal(stored?.attendance?.tickets.find(t=>t.id===ticket.id)?.status,"Approved");
  assert.deepEqual(stored?.audit.slice(-3).map(a=>a.action),
    ["attendance-submit","attendance-request","attendance-approve"]);
  const grades=withAssessments ? await assessmentDrill(app,faculty,student,hod,open,stage) : {};
  for (const login of [student,faculty,hod]) {
    assert.equal(app.hasAssessments(login.token),withAssessments);
    assert(await app.logout(login.token,login.session.csrf));
    assert.equal(app.attendance(login.token),null);
    assert.equal(app.assessments(login.token),null);
  }
  return {...grades,rosterSize:sheet.roster.length,duplicatePrevented:true,correctionApproved:true};
}
