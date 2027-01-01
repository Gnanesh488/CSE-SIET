// Exercise the same connected store as the web routes, inside the disposable fixture.
import { strict as assert } from "node:assert";
import type { Connected } from "@/server/auth/connected";
import type { repository } from "@/server/auth/persistence";
import { results } from "@/shared/assessments";

type Login = {token:string; session:{csrf:string}};

export async function assessmentDrill(app:Connected, faculty:Login, student:Login, hod:Login,
    open:()=>ReturnType<typeof repository>, stage:(name:string)=>void) {
  stage("check assigned gradebook and student access");
  const db=open();
  assert(await db.read());
  const start=db.revision;
  const book=app.assessments(faculty.token)!;
  const course=book.courses.find(c=>c.components.some(t=>t.kind==="Assignment" && t.stage==="Open"));
  assert(course && course.students.length===12);
  const id=course.id;
  const index=course.components.find(c=>c.kind==="Assignment" && c.stage==="Open")!.index;
  const view=(a:Login)=>app.assessments(a.token)!.courses.find(c=>c.id===id)!;
  const part=(a:Login)=>view(a).components.find(t=>t.index===index)!;
  assert.equal(view(student).students.length,1);
  const self=view(student).students[0].id;
  assert.deepEqual(Object.keys(part(student).rows),[self]);
  const others=app.assessments(hod.token)!.courses.filter(c=>!book.courses.some(b=>b.id===c.id));
  assert(others.length>0);
  const missing=Object.entries(part(faculty).rows).filter(([,row])=>!row.history.length);
  assert.equal(missing.length,4);
  const entries=Object.fromEntries(missing.map(([key],i)=>[key,{value:String(36+i),attempt:"Regular"}]));
  const write=(a:Login,action:string,extra:object={})=>app.updateAssessments(a.token,a.session.csrf,
    {course:id,index,action,base:view(a).base,reason:"Synthetic assessment verification",...extra});
  const submission={entries,verified:true};
  await assert.rejects(write(faculty,"submit",{...submission,course:others[0].id,base:others[0].base}),/unavailable/);
  await assert.rejects(write(student,"submit",submission));
  await assert.rejects(write(hod,"lock"),/missing/);
  stage("save private draft and reject stale submission");
  const stale=view(faculty).base;
  await write(faculty,"draft",{entries});
  assert(part(faculty).rows[missing[0][0]].draft);
  assert(!part(hod).rows[missing[0][0]].draft);
  await assert.rejects(write(faculty,"submit",{...submission,base:stale}),/changed/);
  await write(faculty,"submit",submission);
  assert.equal(results(view(faculty)).filter(r=>r.stage==="Provisional").length,12);
  stage("resolve assessment discrepancy before locking and publication");
  const proposed={attempt:"Regular",value:"45"};
  const original=part(student).rows[self].history.at(-1)!;
  assert(original && original.value!==proposed.value && !original.by && !original.reason);
  await assert.rejects(write(student,"request",{student:missing[0][0],proposed}));
  await write(student,"request",{student:self,proposed});
  const request=part(hod).requests.find(t=>t.student===self && t.status==="Pending")!.id;
  await assert.rejects(write(hod,"lock"),/requests/);
  await assert.rejects(write(faculty,"approve",{request}));
  await write(hod,"approve",{request});
  const corrected=part(student).rows[self].history.at(-1)!;
  assert(corrected.value===proposed.value && !corrected.by && !corrected.reason && !corrected.source);
  await write(hod,"lock");
  await assert.rejects(write(faculty,"submit",submission));
  await write(hod,"publish");
  const published=results(view(student))[0];
  assert(published.stage==="Published" && published.result);
  const progress=app.studentStatement(student.token,student.session.csrf)!;
  const record=progress.terms.flatMap(t=>t.subjects).find(s=>course.title.startsWith(s.code+" · "))!;
  assert(record.offers.some(o=>o.internal.stage==="Published" && o.internal.score===published.result!.score &&
    o.internal.components[index].value===proposed.value));
  const persisted=await db.read();
  assert.equal(db.revision,start+6);
  const saved=persisted?.assessments?.[id].components[index];
  assert(saved?.stage==="Published" && saved.rows[self].history.at(-1)?.source===request);
  assert.equal(saved.requests.find(r=>r.id===request)?.status,"Approved");
  assert.deepEqual(persisted!.audit.slice(-6).map(a=>a.action),
    ["draft","submit","request","approve","lock","publish"].map(a=>"assessments."+a));
  assert.equal(results(view(hod)).filter(r=>r.stage==="Published").length,12);
  return {assessmentsPublished:12,assessmentCorrection:true,studentStatementVerified:true};
}
