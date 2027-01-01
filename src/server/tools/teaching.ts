import {field,pick,time,type Event} from "../campus/core";
import {requireThat as check} from "../records/register";
import {stamp,type Input} from "@/shared/campus";
import type {Question,Action} from "@/shared/tools";
import {audiences,type Space} from "./base";

const duration=field("minutes","Minutes","number","10");
function limit(minutes:string){
  check(Number.isInteger(+minutes)&&+minutes>=1&&+minutes<=300,"Choose 1 to 300 minutes.");
  return +minutes*60000;
}
const classField=(list:ReturnType<typeof audiences>)=>pick("group","Class",list.map(a=>[a.id,a.label]));
export function classroom({x,page,action,add}:Space){
  const groups=audiences(x);
  page.intro=x.faculty?"Ask one question and watch responses arrive.":"Choose your answer while the question is open.";
  if(x.faculty&&groups.length)page.actions.push(action("ask","Start poll",[classField(groups),
    field("prompt","Question"),field("first","Option A"),field("second","Option B"),
    field("third","Option C (optional)","text","",true),duration],v=>{
      const options=[v.first,v.second,v.third].filter(Boolean);
      check(new Set(options).size===options.length,"Use different choices.");
      check(!x.all("livePoll",v.group).some(e=>Number(e.v.end)>x.now&&!x.last("closePoll",e.id)),
        "Close the current poll for this group first.");
      x.add("livePoll",v.group,{prompt:v.prompt,options:JSON.stringify(options),end:String(x.now+limit(v.minutes))});
    }));
  for(const poll of x.all("livePoll").reverse()){
    const g=groups.find(g=>g.id===poll.ref);
    if(!g||x.faculty&&poll.by!==x.uid)continue;
    const options:string[]=JSON.parse(poll.v.options);
    const active=x.now<+poll.v.end&&!x.last("closePoll",poll.id);
    const responses=x.all("pollReply",poll.id).filter(r=>g.people.some(p=>p.id===r.person));
    const mine=responses.find(r=>r.person===x.self);
    const actions:Action[]=[];
    if(active&&x.faculty)actions.push(action("close:"+poll.id,"End poll",[],()=>{
      x.add("closePoll",poll.id,{});
    },"End voting and share the totals?"));
    if(active&&x.student&&!mine)options.forEach((option,i)=>actions.push(
      action("vote:"+poll.id+":"+i,option,[],()=>{x.add("pollReply",poll.id,{choice:String(i)});})));
    add(active?"Live now":"Past polls",{title:poll.v.prompt,sub:g.label+" · "+stamp(poll.at),
      status:x.faculty?responses.length+" of "+g.people.length+" answered":mine?"You chose "+options[+mine.v.choice]:active?"Open":"Closed",
      ends:active?+poll.v.end:undefined,
      bars:x.faculty||!active?options.map((o,i)=>[o,responses.filter(r=>+r.v.choice===i).length]):undefined,
      details:x.faculty?g.people.map(p=>p.data.name+" · "+(responses.some(r=>r.person===p.id)?"Answered":"Waiting")):[],actions});
  }
}

const normalize=(s:string)=>s.trim().replace(/\s+/g," ").toLowerCase();
export function questions(raw:string):Question[]{
  let values:unknown;
  try {values=JSON.parse(raw);}catch{check(false,"Add at least one question.");}
  check(Array.isArray(values)&&values.length&&values.length<=40,"Use 1 to 40 questions.");
  return values.map(q=>{
    check(q&&typeof q==="object"&&["Choice","Multiple","True or false","Short answer"].includes(q.type)&&
      typeof q.prompt==="string"&&q.prompt.trim()&&q.prompt.length<=350&&Number.isInteger(q.points)&&q.points>0&&q.points<=100&&
      typeof q.answer==="string"&&q.answer.trim()&&q.answer.length<=200&&Array.isArray(q.options),
      "Complete each question, answer and mark value.");
    const type:Question["type"]=q.type;
    const options:string[]=type==="Short answer"?[]:type==="True or false"?["True","False"]:q.options;
    if(type!=="Short answer"){
      check(options.length>=2&&options.length<=6&&options.every(o=>typeof o==="string"&&o.trim()&&o.length<=160)&&
        new Set(options.map(normalize)).size===options.length,"Use 2 to 6 distinct choices.");
      const indexes=q.answer.split(",");
      check(indexes.length===(type==="Multiple"?new Set(indexes).size:1)&&
        indexes.every((i:string)=>options.some((_,k)=>String(k)===i)),"Select the correct answer(s).");
    }
    return {type,prompt:q.prompt.trim(),points:q.points,options:options.map(o=>o.trim()),answer:type==="Short answer"?q.answer.trim():q.answer.split(",").sort().join(",")};
  });
}
function answerField(q:Question,i:number):Input{
  const label=(i+1)+". "+q.prompt+" ("+q.points+" marks)";
  if(q.type==="Short answer")return field("a"+i,label);
  return {...pick("a"+i,label,q.options.map((o,j)=>[String(j),o])),type:q.type==="Multiple"?"multiple":"choice"};
}
const describe=(q:Question,a:string)=>q.type==="Short answer"?a:a.split(",").map(i=>q.options[+i]).join(", ");
const correct=(q:Question,a:string)=>normalize(q.answer)===(q.type==="Multiple"?a.split(",").sort().join(","):normalize(a));
export function online({x,page,action,add}:Space){
  const groups=audiences(x);
  page.intro=x.faculty?"Schedule a paper, review scores and release results. All times are IST.":"Submit once before the closing time in IST. Results appear after release.";
  const papers=x.all("paper").filter(e=>(!x.faculty||e.by===x.uid)&&groups.some(g=>g.id===e.ref));
  const read=(e:Event):Question[]=>JSON.parse(e.v.paper);
  if(x.faculty&&groups.length){
    page.bank=Array.from(new Map(papers.flatMap(read).map(q=>[JSON.stringify(q),q])).values()).reverse();
    page.actions.push(action("create","New exam",[classField(groups),field("title","Exam title"),
      field("start","Opens (IST)","datetime-local",stamp(x.now).replace(" ","T")),
      {...duration,initial:"60"},field("paper","Questions","textarea")],v=>{
      const qs=questions(v.paper),start=time(v.start),end=start+limit(v.minutes);
      check(end>x.now&&start>=x.now-30*60000,"Choose a current or future exam window.");
      check(!papers.some(e=>e.ref===v.group&&normalize(e.v.title)===normalize(v.title)&&+e.v.end>x.now),"An active exam already uses that title.");
      x.add("paper",v.group,{title:v.title,start:String(start),end:String(end),paper:JSON.stringify(qs)});
    }));
  }
  for(const e of papers.reverse()){
    const g=groups.find(g=>g.id===e.ref)!;
    const qs=read(e),max=qs.reduce((sum,q)=>sum+q.points,0);
    const attempts=x.all("examAnswer",e.id).filter(r=>g.people.some(p=>p.id===r.person));
    const mine=attempts.find(r=>r.person===x.self);
    const closed=x.now>=+e.v.end,started=x.now>=+e.v.start,published=!!x.last("releaseExam",e.id);
    const actions:Action[]=[];
    const details:string[]=[];
    if(x.student&&started&&!closed&&!mine){
      actions.push(action("take:"+e.id,"Take exam",qs.map(answerField),v=>{
        const score=qs.reduce((s,q,i)=>s+(correct(q,v["a"+i])?q.points:0),0);
        x.add("examAnswer",e.id,{score:String(score),answers:JSON.stringify(v)});
      }));
    }
    if(x.faculty){
      for(const p of g.people){
        const r=attempts.find(a=>a.person===p.id);
        details.push(p.data.identifier+" · "+p.data.name+" · "+(r?r.v.score+" / "+max:"No submission"));
      }
      if(closed&&!published)actions.push(action("release:"+e.id,"Publish results",[],()=>{
        x.add("releaseExam",e.id,{});
      },"Release each student's own score and answer feedback?"));
    }
    if(x.student&&mine&&published){
      const answers=JSON.parse(mine.v.answers);
      qs.forEach((q,i)=>details.push(q.prompt+" · Your answer: "+describe(q,answers["a"+i])+
        " · Correct answer: "+describe(q,q.answer)));
    }
    const stage=published?"Results":closed?"Closed":started?"Open now":"Upcoming";
    add(stage,{key:e.id,title:e.v.title,sub:g.label+" · "+qs.length+" questions · "+max+" marks · "+
      stamp(+e.v.start)+" – "+stamp(+e.v.end)+" IST",ends:started&&!closed?+e.v.end:undefined,
      status:x.faculty?attempts.length+" of "+g.people.length+" submitted":mine?
        published?mine.v.score+" / "+max:"Submitted":closed?"No submission":stage,actions,details});
  }
  const order=["Open now","Upcoming","Closed","Results"];
  page.groups.sort((a,b)=>order.indexOf(a.label)-order.indexOf(b.label));
}
