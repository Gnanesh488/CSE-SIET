import {enqueue} from "@/server/campus/parents";
import {hash,context} from "@/server/campus/core";
import {issueCode} from "@/server/tools/family";
import {stamp} from "@/shared/campus";
import type {Demo} from "./academics";

// Only called when creating a new fictional college workspace.
export function populateTools(d:Demo){
  const {state,hod,students,faculty,now,classes,day,at}=d;
  const admin=context(state,hod,now,"parents",d.today);
  const codes:Record<string,string>={};
  for(const s of students){
    const p=s.person;
    const consent=admin.add("consent",p.id,{consent:"Granted",topics:"Attendance,Assessments,Leave,Announcements,University results",
      channels:"In-app",language:"English",email:"",reason:"Fictional family for local practice",
      snapshot:hash([p.contact!.guardian,p.contact!.guardianPhone])});
    const {code,signature}=issueCode();
    codes[s.account.identifier]=code;
    admin.add("familyAccess",p.id,{signature,consent:consent.id,until:String(now+90*86400000)});
    admin.add("notice",p.id,{category:"Announcement",body:"Welcome to CSE. The next family meeting is on "+day(6)+"."});
  }
  for(const [i,f] of faculty.entries()){
    const staff=context(state,f,at(-1),"learning",day(-1));
    staff.add("staffDay",f.account.id+"/"+day(-1),{date:day(-1),in:stamp(at(-1,"09:00")),out:stamp(at(-1,"16:30")),status:"Present"});
    const goal=staff.add("reflection",f.person.id,{focus:"Teaching",strength:"Worked examples in class",
      need:"More practice with peer review",goal:"Run two small-group exercises for "+classes[i].name,due:day(21)});
    staff.add("growth",goal.id,{percent:"50",note:"First peer discussion completed."});
    const student=classes[i].roster[0].person.id;
    staff.add("observation",student,{student,date:day(-1),category:i%2?"Participation":"Punctuality",
      kind:i%2?"Positive observation":"Concern",description:i%2?"Helped classmates complete the lab exercise.":"Arrived after the lab briefing. Arrange a catch-up."});
  }
  for(const course of classes){
    const teacher=context(state,course.instructor,now,"learning",d.today);
    const group=course.offer.id+"/";
    const poll=teacher.add("livePoll",group,{prompt:"Which part of "+course.name+" should we revisit?",
      options:JSON.stringify(["Concepts","Worked examples","Lab practice"]),end:String(now+3600000)});
    const paper=[
      {type:"Choice",prompt:"Which structure uses first in, first out?",options:["Stack","Queue","Tree"],answer:"1",points:2},
      {type:"True or false",prompt:"Binary search on an array requires sorted data.",options:["True","False"],answer:"0",points:1},
      {type:"Multiple",prompt:"Select the linear structures.",options:["Stack","Queue","Tree"],answer:"0,1",points:2},
      {type:"Short answer",prompt:"What is the decimal value of binary 101?",options:[],answer:"5",points:1}
    ];
    teacher.add("paper",group,{title:course.name+" · Computing basics",start:String(now),end:String(now+3600000),paper:JSON.stringify(paper)});
    for(const [i,p] of course.roster.slice(1,4).entries()){
      const x=context(state,p,now,"learning",d.today);
      x.add("pollReply",poll.id,{choice:String(i)});
    }
  }
  enqueue(state,now,"simulate");
  state.audit.push({at:now,actor:"demo",subject:"CSE",action:"demo.tools",reason:"Fictional department examples"});
  return codes;
}
