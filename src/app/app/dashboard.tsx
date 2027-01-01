import { useState } from "react";
import { ArrowUpRight, BookOpen, CalendarDays, ChevronRight, ClipboardList, FileText,
  Layers, Megaphone, UsersRound, type LucideIcon } from "lucide-react";
import type { Grant } from "@/server/auth/domain";
import type { Overview } from "@/server/integration/overview";
import type { Notice } from "@/shared/timetable";
import { destinations } from "@/shared/navigation";
import { responsibilityLabel } from "@/shared/responsibilities";
import { ScheduleUpdates } from "./timetable/updates";

export type DashboardProps={
  data:Overview; csrf:string; readOnly:boolean; name:string; hour:number; grant:Grant;
  notices:Notice[]; attendanceEnabled:boolean;
};

const icons=[CalendarDays,ClipboardList,FileText,UsersRound];
const taskIcons=[ClipboardList,Layers,BookOpen];
function Tile({Icon,index}:{Icon:LucideIcon;index:number}) {
  return <span className={"dash-icon tone-"+index}><Icon aria-hidden strokeWidth={1.7}/></span>;
}
function Rows({children,total,label}:{children:React.ReactNode;total:number;label:string}) {
  const [expanded,setExpanded]=useState(false);
  return <>
    <div className={expanded ? "dash-rows expanded" : "dash-rows"}>{children}</div>
    {total>3 && <button type="button" className="dash-expand" aria-expanded={expanded}
      onClick={()=>setExpanded(!expanded)}>{expanded ? "Show fewer" : "Show all"} {label}</button>}
  </>;
}
function clock(time:string) {
  const [hour,minute]=time.split(":");
  return String(Number(hour)%12 || 12).padStart(2,"0")+":"+minute+" "+(Number(hour)<12?"AM":"PM");
}
function dateLabel(day:string,full=false) {
  return new Date(day+"T12:00:00+05:30").toLocaleDateString("en-GB",{
    timeZone:"Asia/Kolkata",day:"numeric",month:full?"long":"short",
    ...(full?{year:"numeric",weekday:"long"}:{}),
  });
}
function metrics(data:Overview, grant:Grant, readOnly:boolean) {
  const list=data.metrics.map(m=>({...m}));
  const count=(label:string)=>data.tasks.find(t=>t.label===label)?.count ?? 0;
  if (grant.role==="faculty" && !readOnly) {
    const sessions=list.findIndex(m=>m.label==="Today's sessions");
    if (sessions>=0) list.splice(sessions,1);
    list.unshift({label:"Classes today",value:data.schedule.length},
      {label:"Attendance pending",value:count("Missing registers")},
      {label:"To evaluate",value:count("Assignment evaluations due")});
    const mentees=list.findIndex(m=>m.label==="My mentees");
    if (mentees>3) list.splice(3,0,...list.splice(mentees,1));
  }
  if (list.length<4 && data.progress.length)
    list.push({label:"Subject records",value:data.progress.length});
  if (list.length<4 && !readOnly)
    list.push({label:"Pending items",value:data.tasks.reduce((n,t)=>n+t.count,0)});
  if (list.length<4 && !readOnly && grant.department)
    list.push({label:"Current notices",value:data.circulars.length});
  return list;
}

export default function Dashboard({data,grant,readOnly,name,hour,notices,csrf,attendanceEnabled}:DashboardProps) {
  const {main,more}=destinations(grant,{external:readOnly,attendance:attendanceEnabled,assessments:!readOnly,progress:false});
  const has=(id:string)=>[...main,...more].some(link=>link.id===id);
  const schedule=has("timetable") || grant.role==="lab" || data.schedule.length>0;
  const showUpdates=has("timetable") && ["faculty","student"].includes(grant.role);
  const classes=grant.role==="faculty" && attendanceEnabled ?
    [...data.schedule].sort((a,b)=>Number(!!b.markable)-Number(!!a.markable)) : data.schedule;
  const stats=metrics(data,grant,readOnly);
  const greeting=hour<12?"Good morning":hour<17?"Good afternoon":"Good evening";
  const first=grant.role==="faculty"
    ? ["Live classroom","Missing or pending marks","Assignment evaluations due","Missing registers"]
    : grant.role==="student" ? ["Live classroom","Online exams open","Assignments due within 48 hours","Upcoming exams","Mandatory acknowledgements"] : [];
  const priority=(label:string)=>first.includes(label)?first.indexOf(label):first.length;
  const tasks=[...data.tasks].sort((a,b)=>priority(a.label)-priority(b.label));
  const taskTotal=data.tasks.reduce((n,t)=>n+t.count,0);
  return <>
    <div className="dash-hero">
      <div>
        <h1>{greeting}, {name}</h1>
        <p>{grant.department?.code==="CSE" ? "Computer Science & Engineering" :
          grant.department?.name ?? "SIET Department Management System"}</p>
        {grant.scope && <small>{responsibilityLabel(grant.role,grant.scope)}</small>}
      </div>
      <time dateTime={data.today}><CalendarDays size={19}/>{dateLabel(data.today,true)}</time>
    </div>
    {!!stats.length && <div className="dash-stats">
      {stats.slice(0,4).map((m,i)=><article className="dash-panel" key={m.label}>
        <Tile index={i} Icon={icons[i]}/>
        <div>{m.label}<strong>{m.value}</strong></div>
      </article>)}
    </div>}
    {!readOnly && <div className="dash-columns">
      <section className="dash-panel">
        {schedule ? <>
          <div className="dash-title"><h2>Today’s classes</h2>
            {has("timetable") && <a href="/app/timetable">View timetable <ArrowUpRight size={17}/></a>}
          </div>
          <Rows total={classes.length} label="classes">
            {classes.map((s,i)=>{
              const [start,end]=s.time.split("–");
              const register=attendanceEnabled && grant.role==="faculty" && s.id;
              const href=register ? "/app/attendance?session="+encodeURIComponent(register)
                : has("timetable")?"/app/timetable":null;
              return <div key={i} className="dash-row dash-class">
                <span><b>{clock(start)}</b><small>{clock(end)}</small></span>
                <div className={"dash-course tone-"+i%3}>
                  <b>{s.subject || s.title}</b>
                  <small>{[s.section?.replace(/^.*? [/] S(\d+) [/] /,"Sem $1 · Section "),s.room].filter(Boolean).join(" · ")}</small>
                </div>
                {href && <a href={href} className={register && s.markable?"mark":""}>
                  {register && s.markable?"Mark attendance":register?"View class":"Timetable"}
                </a>}
              </div>;
            })}
            {!data.schedule.length && <p className="dash-empty">No classes scheduled for today.</p>}
          </Rows>
        </> : <>
          <div className="dash-title"><h2>Quick actions</h2></div>
          <Rows total={main.length} label="actions">
            {main.map((d,i)=><a className="dash-row dash-entry" href={d.href} key={d.id}>
              <Tile index={i} Icon={icons[i]}/><b>Open {d.label}</b><ArrowUpRight size={18}/>
            </a>)}
          </Rows>
        </>}
      </section>
      <section className="dash-panel">
        <div className="dash-title"><h2>Pending tasks <span>{taskTotal}</span></h2></div>
        <Rows total={tasks.length} label="tasks">
          {tasks.map((t,i)=><a className="dash-row dash-entry" key={t.label} href={t.path}>
            <Tile index={[0,2,3][i%3]} Icon={taskIcons[i%3]}/>
            <div><b>{t.label}</b><small>{t.count} {t.count===1?"item":"items"}</small></div>
            <ChevronRight size={18}/>
          </a>)}
          {!data.tasks.length && <p className="dash-empty">No pending tasks.</p>}
        </Rows>
      </section>
    </div>}
    {has("notices") && <section className="dash-panel dash-notices">
      <div className="dash-title"><h2><Megaphone size={24}/> Notices</h2>
        <a href="/app/campus?area=notices">View all <ArrowUpRight size={17}/></a></div>
      {data.circulars.slice(0,3).map(c=><a className="dash-row" href="/app/campus?area=notices" key={c.id}>
        {c.title}<time dateTime={c.date}>{dateLabel(c.date)}</time></a>)}
      {!data.circulars.length && <p className="dash-empty">No current circulars.</p>}
    </section>}
    {showUpdates && <ScheduleUpdates initial={notices} csrf={csrf}/>}
    {readOnly && !!data.schedule.length && <section className="dash-panel">
      <div className="dash-title"><h2>Today’s timetable</h2></div>
      {data.schedule.map((s,i)=><div className="dash-row" key={i}>{s.time} · {s.title} · {s.room}</div>)}
    </section>}
    {stats.length>4 && <div className="dash-extra">
      {stats.slice(4).map(m=><span key={m.label}>{m.label} <b>{m.value}</b></span>)}
    </div>}
  </>;
}
