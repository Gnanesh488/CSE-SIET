import {field,pair,pick,reason} from "../campus/core";
import {requireThat as check} from "../records/register";
import {current,CSE} from "../auth/policy";
import {stamp} from "@/shared/campus";
import {audiences,type Space} from "./base";

const note=(key:string,label:string)=>field(key,label,"textarea");
const day=(initial:string)=>field("date","Date","date",initial);
export function staff({x,page,action,add}:Space){
  const people=x.state.accounts.filter(a=>(x.hod||a.id===x.uid)&&
    current(a,x.now).some(g=>g.department?.id===CSE.id&&g.role!=="student"&&g.role!=="admin")&&
    !a.temporary && !x.state.register?.people.some(p=>p.owner===a.id && (p.archived||p.data.status!=="active")));
  const key=(id:string,date:string)=>id+"/"+date;
  const status=(id:string,date:string)=>{
    const person=x.staff.find(f=>f.owner===id);
    const leave=person&&x.all("leave",person.id).find(e=>e.v.staff==="yes"&&e.v.start<=date&&date<=e.v.end&&
      x.last("leaveDecision",e.id)?.v.decision==="Approve"&&!x.last("cancelled",e.id));
    const ref=key(id,date),entry=x.last("staffDay",ref);
    return {ref,entry,label:leave?"Approved leave":entry?.v.status??"Unmarked"};
  };
  page.intro="Daily register · "+x.today+" · IST";
  const mine=status(x.uid,x.today);
  if(people.some(p=>p.id===x.uid)){
    if(mine.label==="Unmarked")page.actions.push(action("in:"+x.today,"Check in",[],()=>{
      x.add("staffDay",mine.ref,{status:"Present",date:x.today,in:stamp(x.now),out:""});
    }));
    if(mine.entry?.v.in&&!mine.entry.v.out&&mine.label==="Present")
      page.actions.push(action("out:"+mine.entry.id,"Check out",[],()=>{
        x.add("staffDay",mine.ref,{...mine.entry!.v,out:stamp(x.now)});
      },"Finish today's attendance?"));
    page.stats.push(["My attendance",mine.label]);
  }
  const summary=new Map<string,number>();
  for(const p of people){
    const {label,entry}=status(p.id,x.today);
    summary.set(label,(summary.get(label)||0)+1);
    add(x.hod?"Today’s staff":"Today",{title:p.name,status:label,sub:[p.identifier,
      entry?.v.in&&"In "+entry.v.in.slice(11),entry?.v.out&&"Out "+entry.v.out.slice(11)].filter(Boolean).join(" · ")});
  }
  if(x.hod&&people.length){
    for(const s of ["Present","Absent","Approved leave","Unmarked"])page.stats.push([s,summary.get(s)??0]);
    page.actions.push(action("adjust","Update register",[
      pick("user","Staff member",people.map(p=>[p.id,p.name+" · "+p.identifier])),
      day(x.today),pick("status","Attendance",["Present","Absent","On duty"]),reason],
      v=>{
        const s=status(v.user,v.date);
        check(v.date<=x.today&&s.label!=="Approved leave"&&v.reason.length>=3,
          "Check the date and reason. Approved leave must be changed through Leave & OD.");
        x.add("staffDay",s.ref,{...v,in:v.status==="Present"?s.entry?.v.in||"":"",out:v.status==="Present"?s.entry?.v.out||"":""});
      }));
  }
  for(const e of x.all("staffDay").reverse()){
    const p=people.find(p=>key(p.id,e.v.date)===e.ref);
    if(p&&x.last("staffDay",e.ref)===e){
      const history=x.all("staffDay",e.ref);
      add("Attendance history",{title:p.name+" · "+e.v.date,status:status(p.id,e.v.date).label,
        sub:[e.v.in&&"In "+e.v.in.slice(11),e.v.out&&"Out "+e.v.out.slice(11)].filter(Boolean).join(" · "),
        details:history.map(h=>[stamp(h.at),h.v.status,h.v.reason].filter(Boolean).join(" · "))});
    }
  }
}
const categories=["Participation","Punctuality","Academic integrity","Conduct","Safety","Other"];
export function incidents({x,page,action,add}:Space){
  const assigned=new Set(audiences(x).flatMap(a=>a.people.map(p=>p.id)));
  const people=x.students.filter(p=>x.hod||(x.role==="mentor"?x.mentor(p)?.grant===x.a.active.id:assigned.has(p.id)));
  page.intro="Record observations and follow up privately. Counts describe reports, not a student’s character.";
  if(people.length)page.actions.push(action("report","Report incident",[
    pick("student","Student",people.map(pair)),day(x.today),pick("category","Category",categories),
    pick("kind","Type",["Concern","Positive observation"]),note("description","What happened?")],v=>{
      check(v.date<=x.today,"Choose today or an earlier day.");
      x.add("observation",v.student,v);
    }));
  const rows=x.all("observation").filter(e=>people.some(p=>p.id===e.ref)&&(!x.faculty||e.by===x.uid)).reverse();
  const recent=rows.filter(e=>e.v.date>=stamp(x.now-29*86400000).slice(0,10));
  const status=(id:string)=>x.last("followUp",id)?.v.status??"Open";
  page.stats=[["Needs follow-up",rows.filter(e=>status(e.id)!=="Resolved").length],
    ["Positive · 30 days",recent.filter(e=>e.v.kind==="Positive observation").length],
    ["Concerns · 30 days",recent.filter(e=>e.v.kind==="Concern").length]];
  if(rows.length){
    add("Behaviour trends",{title:"Last 30 days",bars:categories.map(k=>[k,recent.filter(e=>e.v.category===k).length])});
    const months=Array.from(new Set(rows.map(e=>e.v.date.slice(0,7)))).sort().slice(-6);
    add("Behaviour trends",{title:"Reports by month",bars:months.map(m=>[m,rows.filter(e=>e.v.date.startsWith(m)).length])});
  }
  for(const e of rows){
    const steps=x.all("followUp",e.id),current=status(e.id);
    add("Observations",{title:x.name(e.ref),sub:[e.v.date,e.v.category,e.v.kind].join(" · "),status:current,
      details:[e.v.description,...steps.map(s=>stamp(s.at)+" · "+s.v.status+" · "+s.v.note)],
      actions:current==="Resolved"&&!x.hod?[]:[action("follow:"+e.id+":"+steps.length,"Follow up",[
        pick("status","Next step",current==="Resolved"?["Reopened"]:["In progress","Resolved"]),
        note("note","Action taken")],v=>{x.add("followUp",e.id,v);})]});
  }
}

export function evaluation({x,page,action,add}:Space){
  const mine=x.staff.filter(f=>f.owner===x.uid);
  page.intro=x.hod?"Review faculty reflections and agree on a development plan.":"Set a goal, get feedback from the HOD and record progress.";
  const criteria=["Teaching","Assessment","Student support","Professional development"];
  if(x.faculty&&mine.length)page.actions.push(action("reflect","Start self-review",[
    pick("focus","Area",criteria),note("strength","What went well?"),note("need","What needs improvement?"),
    field("goal","Improvement goal"),field("due","Target date","date")],v=>{
    check(v.due>=x.today,"Choose today or a future target date.");
    x.add("reflection",x.self,v);
  }));
  const rows=x.all("reflection").filter(e=>x.hod||mine.some(m=>m.id===e.ref)).reverse();
  let waiting=0,done=0;
  for(const e of rows){
    const reviews=x.all("appraisal",e.id),review=reviews.at(-1),progress=x.all("growth",e.id);
    const pct=progress.at(-1)?.v.percent||"0";
    const status=review?.v.status??"Awaiting review";
    if(!review)waiting++;
    if(status==="Completed")done++;
    const acts=[];
    if(status!=="Completed"){
      if(x.hod)acts.push(action("review:"+e.id+":"+reviews.length+":"+progress.length,"Review goal",[
        pick("rating","Evaluation",["Exceeds expectations","Meets expectations","Needs support"]),
        note("feedback","Feedback and next steps"),pick("status","Decision",pct==="100"?["In progress","Completed"]:["In progress","Needs changes"])],
        v=>{x.add("appraisal",e.id,v);}));
      else acts.push(action("growth:"+e.id+":"+progress.length+":"+reviews.length,"Update progress",[
        field("percent","Completion (%)","number",pct),note("note","Reflection or evidence")],v=>{
        check(Number.isInteger(+v.percent)&&+v.percent<=100,"Enter a percentage from 0 to 100.");
        x.add("growth",e.id,v);
      }));
    }
    add("Review history",{title:x.hod?x.name(e.ref):e.v.goal,sub:e.v.focus+" · Due "+e.v.due+" · "+pct+"%",status,
      details:["Goal · "+e.v.goal,"Strength · "+e.v.strength,"Development need · "+e.v.need,
        ...[...reviews,...progress].sort((a,b)=>a.at-b.at).map(r=>stamp(r.at)+" · "+
          (r.kind==="appraisal"?"HOD · "+r.v.rating+" · "+r.v.feedback:r.v.percent+"% · "+r.v.note))],actions:acts});
  }
  page.stats=[["Goals",rows.length],["Awaiting review",waiting],["Completed",done]];
}
