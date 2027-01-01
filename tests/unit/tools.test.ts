import {beforeAll,it,expect} from "vitest";
import {randomUUID} from "node:crypto";
import {academicDemo,type Demo} from "../../scripts/demo/academics";
import {populateCampus} from "../../scripts/demo/campus";
import {populateTools} from "../../scripts/demo/tools";
import {buildTool,changeTool} from "@/server/tools/service";
import {familyView,familyLogin} from "@/server/tools/family";
import {questions} from "@/server/tools/teaching";
import {reconcile} from "@/server/auth/recovery";
import type {Actor} from "@/server/records/register";
import type {Tool} from "@/shared/tools";

let d:Demo,codes:Record<string,string>;
beforeAll(()=>{
  d=populateCampus(academicDemo(Date.parse("2027-01-04T12:00:00+05:30"),"college"));
  codes=populateTools(d);
},120000);
function testCase(){
  const state=structuredClone(d.state);
  const view=(a:Actor,t:Tool,n=d.now)=>buildTool(state,a,n,t);
  function run(a:Actor,tool:Tool,id:string,values:Record<string,string>={},n=d.now,key=randomUUID()){
    return changeTool(state,a,n,{tool,id,values,key});
  }
  return {state,view,run,s:d.students[0],f:d.faculty[0],h:d.hod};
}
it("retains fictional roles and makes parent access independent from a student login",()=>{
  const {s,state,view,h,run}=testCase();
  expect(Object.keys(codes)).toHaveLength(50);
  expect(reconcile(state).students).toBe(50);
  const id=s.account.identifier,code=codes[id];
  expect(JSON.stringify(state)).not.toContain(code);
  expect(familyLogin(state,d.now,d.students[1].account.identifier,code)).toBeUndefined();
  const session=familyLogin(state,d.now,id,code)!;
  const family=familyView(state,d.now,session)!;
  expect(family.name).toBe(s.person.data.name);
  expect(family.courses).toHaveLength(4);
  expect(family.courses[0].marks?.length).toBe(2);
  expect(family.messages.join(" ")).toContain("family meeting");
  expect(familyView(state,session.until,session)).toBeNull();
  const button=view(h,"families").page.groups[0].cards.find(c=>c.title.startsWith(id+" ·"))!.actions![1];
  run(h,"families",button.id);
  expect(familyView(state,d.now,session)).toBeNull();
  expect(familyLogin(state,d.now,id,code)).toBeUndefined();
});
it("rejects withdrawn consent, a changed guardian and a disabled student",()=>{
  const {state,s}=testCase(),user=s.account.identifier;
  const session=familyLogin(state,d.now,user,codes[user])!;
  const event=state.campus!.events.findLast(e=>e.ref===s.person.id&&e.kind==="consent")!;
  event.v.consent="Revoked";
  expect(familyView(state,d.now,session)).toBeNull();
  event.v.consent="Granted";event.v.topics="Announcements";
  expect(familyView(state,d.now,session)!.courses).toHaveLength(0);
  state.register!.people.find(p=>p.id===s.person.id)!.contact!.guardianPhone="123";
  expect(familyView(state,d.now,session)).toBeNull();
  const other=structuredClone(d.state);
  other.accounts.find(a=>a.id===s.account.id)!.disabled=true;
  expect(familyView(other,d.now,session)).toBeNull();
});
it("allows one daily check-in across roles and audits HOD corrections",()=>{
  const {state,view,run,f,s,h}=testCase();
  const id="in:"+d.today,key=randomUUID();
  const mentor={account:f.account,active:f.account.grants[1]};
  run(f,"staff",id,{},d.now,key);
  run(f,"staff",id,{},d.now,key);
  expect(()=>run(mentor,"staff",id)).toThrow();
  expect(()=>view(s,"staff")).toThrow();
  expect(JSON.stringify(view(f,"staff").page)).not.toContain(d.faculty[1].account.name);
  run(f,"staff",view(f,"staff").page.actions[0].id);
  run(h,"staff","adjust",{user:f.account.id,status:"On duty",date:d.today,reason:"Workshop attendance"});
  expect(view(f,"staff").page.stats[0][1]).toBe("On duty");
  expect(state.audit.at(-1)?.action).toBe("staff.adjust");
  expect(state.campus!.events.filter(e=>e.kind==="staffDay"&&e.ref===f.account.id+"/"+d.today)).toHaveLength(3);
});
it("limits incidents and trend counts to the reporting teacher, assigned mentor and HOD",()=>{
  const {run,view,f,h,s}=testCase();
  const data={student:s.person.id,category:"Safety",kind:"Concern",date:d.today,description:"Lab safety checklist"};
  expect(()=>run(f,"incidents","report",{...data,student:d.students[19].person.id})).toThrow();
  run(f,"incidents","report",data);
  const mentors=d.faculty.map(({account})=>({account,active:account.grants[1]}));
  expect(mentors.filter(m=>JSON.stringify(view(m,"incidents").page).includes(data.description))).toHaveLength(1);
  expect(JSON.stringify(view(d.faculty[1],"incidents").page)).not.toContain(data.description);
  const card=view(h,"incidents").page.groups.find(g=>g.label==="Observations")!.cards[0];
  run(h,"incidents",card.actions![0].id,{status:"Resolved",note:"Checklist reviewed"});
  expect(JSON.stringify(view(f,"incidents").page)).toContain("Checklist reviewed");
  expect(()=>view(s,"incidents")).toThrow();
});
it("requires faculty reflection and completed progress before the HOD can close a goal",()=>{
  const {view,run,f,h}=testCase();
  const goal="Evaluate more examples";
  const a=run(f,"evaluation","reflect",{focus:"Teaching",strength:"Labs",need:"Time",goal,due:d.day(1)});
  expect(JSON.stringify(view(d.faculty[1],"evaluation").page)).not.toContain(goal);
  run(f,"evaluation",a.groups[0].cards[0].actions![0].id,{percent:"100",note:"Completed exercises"});
  run(h,"evaluation",view(h,"evaluation").page.groups[0].cards[0].actions![0].id,
    {rating:"Meets expectations",feedback:"Verified",status:"Completed"});
  expect(view(f,"evaluation").page.groups[0].cards[0].status).toBe("Completed");
});
it("keeps live polls inside the class and accepts one answer per enrolled student",()=>{
  const {view,run,f,s}=testCase();
  const group=d.classes[0].offer.id+"/";
  const poll=view(f,"classroom").x.last("livePoll",group)!;
  const vote="vote:"+poll.id+":0";
  expect(()=>run(d.students[10],"classroom",vote)).toThrow();
  run(s,"classroom",vote);
  expect(()=>run(s,"classroom",vote)).toThrow();
  expect(view(f,"classroom").page.groups[0].cards.some(c=>c.status?.startsWith("4 of"))).toBe(true);
  run(f,"classroom","close:"+poll.id);
  expect(()=>run(d.students[5],"classroom",vote)).toThrow();
  const sent=run(f,"classroom","ask",{group,prompt:"Need help?",first:"Yes",second:"No",minutes:"5"});
  expect(sent.groups.some(g=>g.cards.some(c=>c.title==="Need help?"))).toBe(true);
});
it("grades all four question types and releases only the student's own results after closing",()=>{
  const {view,run,f,s}=testCase();
  const e=view(f,"online").x.last("paper",d.classes[0].offer.id+"/")!;
  const id="take:"+e.id,values={a0:"1",a1:"0",a2:"1,0",a3:"5"};
  expect(JSON.stringify(view(s,"online").page)).not.toContain('"answer":');
  expect(()=>run(d.students[10],"online",id,values)).toThrow();
  expect(()=>run(s,"online",id,{...values,a0:"9"})).toThrow();
  run(s,"online",id,values);
  expect(()=>run(s,"online",id,values)).toThrow();
  expect(()=>run(f,"online","release:"+e.id)).toThrow();
  expect(JSON.stringify(view(s,"online").page)).not.toContain("6 / 6");
  expect(()=>run(d.students[6],"online",id,values,+e.v.end)).toThrow();
  run(f,"online","release:"+e.id,{},+e.v.end);
  const result=JSON.stringify(view(s,"online",+e.v.end).page);
  expect(result).toContain("6 / 6");
  expect(result).not.toContain(d.students[1].person.data.name);
  expect(()=>questions('[{"prompt":"No key"}]')).toThrow();
});
it("respects scheduled exam openings and blocks unassigned teachers",()=>{
  const {run,view,f,s}=testCase();
  const group=d.classes[0].offer.id+"/";
  const values={group,title:"New paper",start:d.today+"T13:00",minutes:"60",
    paper:JSON.stringify([{type:"Short answer",prompt:"Capital of India?",answer:"New Delhi",options:[],points:3}])};
  expect(()=>run(d.faculty[3],"online","create",values)).toThrow();
  run(f,"online","create",values);
  const paper=view(f,"online").x.last("paper",group)!;
  expect(()=>run(s,"online","take:"+paper.id,{a0:"New Delhi"})).toThrow();
  run(s,"online","take:"+paper.id,{a0:"new delhi"},d.now+3600000);
  expect(view(f,"online").x.last("examAnswer",paper.id)?.v.score).toBe("3");
});
