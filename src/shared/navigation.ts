import { toolsFor,features } from "./tools";
import type { Grant, Role } from "@/server/auth/domain";
import { academicAccess } from "./academics";
import { courseAccess } from "./courses";
import { timetableAccess } from "./timetable";
import { access } from "./records";
import { allowed, modules, type Area, qualityAreas } from "./campus";
import { attendanceAccess } from "./attendance";
import { assessmentAccess } from "./assessments";

export type Capabilities = {
  external:boolean;
  attendance:boolean;
  assessments:boolean;
  progress:boolean;
};
export type Destination = { id:string; label:string; href:string; group:string };
const priorities:Record<Role,string[]>={
  faculty:["attendance","assessments","learning","timetable"],
  student:["attendance","assessments","learning","timetable"],
  hod:["records","attendance","assessments","reports"],
  mentor:["mentoring","progressTable","leave","grievances"],
  coordinator:["academics","courses","timetable","assessments","reports"],
  admin:["accounts","academics","courses","reports"],
  office:["records","academics","budget","inventory","documents","reports"],
  lab:["inventory","courses","tasks","calendar","reports"],
};

function areaGroup(area:Area) {
  if (qualityAreas.includes(area)) return "Quality & development";
  if (["learning","exams","workload","diary","projects"].includes(area)) return "Academics";
  if (["leave","mentoring","grievances","parents","activities","careers"].includes(area)) return "Student & staff services";
  return "Department";
}

// Navigation is a projection of current permissions. The server still checks each request.
export function destinations(grant:Grant, caps:Capabilities) {
  const items:Destination[]=[];
  function add(id:string,label:string,group="Academics",href="/app/"+id) {
    items.push({id,label,group,href});
  }
  const role=grant.role;
  if (caps.attendance && attendanceAccess(grant)) add("attendance","Attendance");
  if (caps.assessments && assessmentAccess(grant)) add("assessments","Internal Marks");
  if (caps.progress && role==="student") add("progress","My semester record");
  if (!caps.external) {
    const records=access(grant);
    if (records) add("records",records==="own"?"My record":"Records directory","Department");
    const academic=academicAccess(grant);
    if (academic) add("academics",academic==="send"?"First-year handovers":"Academic structure");
    if (courseAccess(grant)) add("courses","Subjects and teaching");
    if (timetableAccess(grant)) add("timetable","Timetable");
    if (role==="hod" || role==="admin") add("accounts","Accounts & roles","Administration","/app#accounts");
    if (role==="hod" && records==="review") add("allocation","Mentor allocation","Administration","/app#allocation");
    if (role==="mentor" && grant.department?.id==="synthetic-cse")
      add("progressTable","Student progress","Student & staff services","/app#progress");
    for (const area of allowed(grant)) {
      add(area,area==="learning"?"Assignments":modules[area],areaGroup(area),"/app/campus?area="+area);
      if (area==="learning") add("materials","Study materials","Academics","/app/campus?area=learning#materials");
    }
    for(const id of toolsFor(grant)) add(id,features[id][0],features[id][1],"/app/tools?view="+id);
    add("reports","Reports","Administration");
  }
  const primary=priorities[role].map(id=>items.find(i=>i.id===id)).filter(i=>!!i);
  if (role==="coordinator") {
    const duty=items.find(i=>i.href.includes("?area=") && !["notices","calendar","documents","meetings","tasks"].includes(i.id));
    if (duty && !primary.includes(duty)) primary.unshift(duty);
  }
  const main=primary.slice(0,4);
  return {main,more:items.filter(i=>!main.includes(i))};
}
