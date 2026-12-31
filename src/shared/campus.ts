import { grievanceScope } from "./responsibilities";
import type { Grant } from "@/server/auth/domain";
export const modules = {
  exams: "Exams & results",
  workload: "Workload & cover",
  learning: "Coursework & resources",
  diary: "Lesson plans & diary",
  leave: "Leave & OD",
  parents: "Parent communication",
  mentoring: "Mentorship",
  grievances: "Grievances & surveys",
  projects: "Projects",
  careers: "Placements & internships",
  activities: "Clubs & achievements",
  meetings: "Meetings & minutes",
  notices: "Circulars",
  calendar: "Academic calendar",
  tasks: "Department tasks",
  inventory: "Labs & inventory",
  budget: "Budget & purchases",
  documents: "Documents & certificates",
  outcomes: "Outcomes & attainment",
  nba: "NBA evidence",
  naac: "NAAC evidence",
  development: "Faculty development",
  audits: "Course files & audits",
};
export type Area = keyof typeof modules;
function academic(g: Grant): Area[] {
  if (g.department?.id !== "synthetic-cse") return [];
  if (g.role === "faculty")
    return [
      "exams",
      "workload",
      "learning",
      "diary",
      "leave",
      "parents",
      "projects",
      "activities",
      "grievances",
    ];
  if (g.role === "hod") return Object.keys(modules) as Area[];
  if (g.role === "student")
    return [
      "exams",
      "learning",
      "diary",
      "leave",
      "parents",
      "mentoring",
      "grievances",
      "projects",
      "careers",
      "activities",
    ];
  if (g.role === "mentor") return ["leave", "mentoring", "grievances"];
  if (g.role === "coordinator") {
    if (g.scope === "projects:manage") return ["projects"];
    if (g.scope === "placements:manage") return ["careers"];
    if (g.scope === "activities:manage") return ["activities"];
    if (grievanceScope(g.scope)) return ["grievances"];
    if (g.scope === "exams:manage") return ["exams"];
    if (g.scope === "timetable:prepare") return ["workload"];
    if (g.scope === "parents:verify") return ["parents"];
  }
  return [];
}
export function allowed(g: Grant): Area[] {
  if (g.department?.id !== "synthetic-cse" || g.role === "admin") return [];
  const list = academic(g);
  if (g.role === "hod") return list;
  if (g.role === "faculty") list.push("outcomes", "development", "audits");
  if (g.role === "student") list.push("outcomes");
  if (g.role === "coordinator") {
    if (g.scope === "obe:manage") list.push("outcomes");
    if (g.scope === "audit:manage") list.push("audits");
    if (g.scope === "nba:coordinate") list.push("nba");
    if (g.scope === "naac:coordinate") list.push("naac");
  }
  list.push("notices", "calendar", "documents");
  if (g.role !== "student") list.push("meetings", "tasks");
  if (
    g.role === "lab" ||
    g.role === "faculty" ||
    (g.role === "office" && g.scope === "inventory:manage")
  )
    list.push("inventory");
  if (g.role === "office" && g.scope === "budget:manage") list.push("budget");
  return list;
}
export const qualityAreas: Area[]=["outcomes","nba","naac","development","audits"]
export type Input = {
  key: string;
  label: string;
  type: string;
  options?: [string, string][];
  initial?: string;
  optional?: boolean;
};
export type Form = {
  id: string;
  title: string;
  fields: Input[];
  group: string;
};
export type Table = {
  title: string;
  columns: string[];
  rows: string[][];
  links: { id: string; name: string }[][];
};
export type CourseworkItem = {
  id: string;
  title: string;
  course: string;
  due: string;
  max: string;
  status: string;
  submitted: number;
  expected: number;
  evaluated: number;
  waiting: number;
  review: number;
  linked: boolean;
  closed: boolean;
  mark?: string;
  stage?: string;
};
export type Screen = {
  coursework?: CourseworkItem[];
  area: Area;
  date: string;
  version: string;
  forms: Form[];
  tables: Table[];
  areas: Area[];
  tips: string[]; metrics?: {label:string;value:string|number}[];
};
export type Upload = {
  name: string;
  bytes: string;
  certificate?: Record<string, string>;
};
export function stamp(n: number) {
  return new Date(n + 19800000).toISOString().slice(0, 16).replace("T", " ");
}
export const importColumns = ["USN", "SEE"];

// Only reviewed attachments are eligible for bulk accreditation exports.
export function verifiedEvidence(table: Table, i: number) {
  const decisions: Record<string, string> = {
    "Evidence history": "Decision",
    "Professional development": "Status",
    "Course attachments": "Decision",
    "Action taken report": "Decision",
  };
  if (!Object.hasOwn(decisions, table.title)) return false;
  return table.rows[i]?.[table.columns.indexOf(decisions[table.title])] === "Approve";
}
