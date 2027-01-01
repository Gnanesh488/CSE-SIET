import {randomBytes} from "node:crypto";
import type {State} from "../auth/policy";
import {CSE,current} from "../auth/policy";
import {hash} from "../campus/core";
import {valid as consentValid} from "../campus/parents";
import {studentRecord} from "../integration/student-progress";
import {stamp} from "@/shared/campus";
import type {FamilyPage} from "@/shared/tools";
import type {Space} from "./base";

export function issueCode(){
  const code=randomBytes(16).toString("base64url");
  return {code,signature:hash(["guardian",code])};
}
function eligible(state:State,id:string,now:number){
  const p=state.register?.people.find(p=>p.id===id);
  const account=p&&state.accounts.find(a=>a.id===p.owner);
  const consent=state.campus?.events.findLast(e=>e.kind==="consent"&&e.ref===id);
  if(!p||!account||account.temporary||studentRecord(state,account.id)?.id!==id||
     !current(account,now).some(g=>g.role==="student"&&g.department?.id===CSE.id)||
     !consent||!p.contact?.guardian||!p.contact.guardianPhone||!consentValid(p,consent))return;
  const grant=state.campus?.events.findLast(e=>e.kind==="familyAccess"&&e.ref===id);
  return {p,consent,access:grant&&grant.v.consent===consent.id&&+grant.v.until>now?grant:undefined};
}
export function families({x,page,action,add}:Space){
  page.intro="Only verified guardians with current consent can sign in. Codes expire in 90 days.";
  for(const p of x.students){
    const allowed=eligible(x.state,p.id,x.now);
    if(!allowed){add("Consent required",{title:x.name(p.id),sub:"Verify contact and consent in Parent communication."});continue;}
    const {access,consent}=allowed;
    const actions=[action("issue:"+consent.id+":"+(access?.id??""),access?"Replace code":"Issue code",[],()=>{
      const {code,signature}=issueCode();
      x.add("familyAccess",p.id,{signature,consent:consent.id,until:String(x.now+90*86400000)});
      page.secret=p.data.identifier+" · "+code;
    },"Share this code only with the verified guardian. Previous access will end.")];
    if(access)actions.push(action("revoke:"+access.id,"Revoke",[],()=>{
      x.add("familyAccess",p.id,{until:"0"});
    },"End access for this guardian?"));
    add("Verified families",{title:x.name(p.id),sub:consent.v.topics.split(",").join(" · "),
      status:access?"Until "+stamp(+access.v.until).slice(0,10):"No access",actions});
  }
}

export function familyLogin(state:State,now:number,user:string,code:string){
  const account=state.accounts.find(a=>a.identifier===user.trim().toUpperCase());
  const p=account&&studentRecord(state,account.id);
  const access=p&&eligible(state,p.id,now)?.access;
  if(!p||!access||access.v.signature!==hash(["guardian",code.trim()]))return;
  return {id:p.id,grant:access.id,until:Math.min(+access.v.until,now+15*60000)};
}
export type FamilySession=NonNullable<ReturnType<typeof familyLogin>>;
export function familyView(state:State,now:number,s:FamilySession):FamilyPage|null{
  const link=eligible(state,s.id,now);
  if(!link||link.access?.id!==s.grant||s.until<=now)return null;
  const {p,consent}=link;
  const topics=consent.v.topics.split(",");
  const courses:FamilyPage["courses"]=[];
  for(const offer of state.courses?.offers??[]){
    if(!offer.seats.some(z=>z.student===s.id))continue;
    const title=state.courses!.subjects.find(z=>z.id===offer.subject)?.data.name;
    if(!title)continue;
    const row:FamilyPage["courses"][number]={title};
    if(topics.includes("Attendance")){
      const data=Object.values(state.attendance?.records??{}).filter(r=>r.meeting.offer===offer.id).map(r=>{
        const h=r.history.at(-1);
        return h?.adjusted?.[s.id]??h?.marks[s.id]??"";
      }).join("");
      if(data.length)row.attendance=Math.round((data.split("P").length-1)*100/data.length)+"%";
    }
    if(topics.includes("Assessments"))row.marks=(state.assessments?.[offer.id]?.components??[]).flatMap(c=>{
      const score=c.rows[s.id]?.history.at(-1);
      return c.stage==="Published"&&score?[c.name+" · "+score.value+" / "+c.max]:[];
    });
    if(row.attendance||row.marks?.length)courses.push(row);
  }
  const messages=[...new Set((state.campus?.events??[]).filter(e=>e.kind==="message"&&e.ref===p.id&&
    e.v.consent===consent.id&&topics.includes(e.v.topic)&&["Leave","Announcements","University results"].includes(e.v.topic))
    .reverse().map(e=>stamp(e.at).slice(0,10)+" · "+e.v.body))].slice(0,30);
  return {name:p.data.name,section:p.data.section,semester:p.data.semester,courses,messages,until:s.until};
}
