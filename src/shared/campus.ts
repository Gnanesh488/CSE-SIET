import type { Grant } from "@/server/auth/domain";
export const modules = {
  exams: "Exams & results",
  workload: "Workload & cover",
  learning: "Coursework & resources",
  diary: "Lesson plans & diary",
  leave: "Leave & OD",
  parents: "Parent communication",
};
export type Area = keyof typeof modules;
export function allowed(g: Grant): Area[] {
  if (g.department?.id !== "synthetic-cse") return [];
  if (g.role === "hod" || g.role === "faculty")
    return Object.keys(modules) as Area[];
  if (g.role === "student")
    return ["exams", "learning", "diary", "leave", "parents"];
  if (g.role === "mentor") return ["leave"];
  if (g.role === "coordinator") {
    if (g.scope === "exams:manage") return ["exams"];
    if (g.scope === "timetable:prepare") return ["workload"];
    if (g.scope === "parents:verify") return ["parents"];
  }
  return [];
}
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
export type Screen = {
  area: Area;
  date: string;
  version: string;
  forms: Form[];
  tables: Table[];
  areas: Area[];
  tips: string[];
};
export type Upload = { name: string; bytes: string };
export function stamp(n: number) {
  return new Date(n + 19800000).toISOString().slice(0, 16).replace("T", " ");
}
export const importColumns = ["USN", "SEE"];
