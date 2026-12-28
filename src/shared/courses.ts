import type { Grant } from "../server/auth/domain";
import type { Fields } from "./records";
export function courseAccess(g: Grant) {
  if (g.role === "admin" && !g.department) return "catalogue";
  if (g.department?.id !== "synthetic-cse") return null;
  if (g.role === "hod") return "review";
  if (
    ["coordinator", "office", "lab"].includes(g.role) &&
    g.scope === "courses:prepare"
  )
    return "plan";
  if (g.role === "student" || g.role === "faculty") return g.role;
  return null;
}
export const subjectFields = {
  code: "Subject code",
  name: "Subject name",
  semester: "Semester",
  category: "Category",
  classification: "Classification",
  department: "Offering department code",
  group: "Elective group",
  credits: "Credits",
  L: "Lectures",
  T: "Tutorials",
  P: "Practicals",
  ia: "IA maximum",
  iaMin: "IA minimum",
  see: "SEE maximum",
  seeMin: "SEE minimum",
  minimum: "Combined minimum",
  prerequisites: "Prerequisite codes",
  syllabus: "Syllabus",
  references: "References",
  outcomes: "Course outcomes",
  mapping: "CO to PO / PSO mapping",
};
export const subjectChoices: Record<string, string[]> = {
  category: ["Theory", "Laboratory", "Integrated"],
  classification: ["Core", "Mandatory", "Elective", "Open elective"],
  semester: ["3", "4", "5", "6", "7", "8"],
};
export const sample: Fields = {
  code: "SYN301",
  name: "Data structures",
  department: "CSE",
  group: "",
  semester: "3",
  category: "Integrated",
  classification: "Core",
  credits: "4",
  L: "3",
  T: "0",
  P: "2",
  ia: "50",
  iaMin: "20",
  see: "50",
  seeMin: "20",
  minimum: "45",
  prerequisites: "",
  syllabus: "Stacks, queues and traversal",
  references: "Synthetic course handbook",
  outcomes: "CO1: Implement a stack\nCO2: Compare traversal methods",
  mapping: "CO1,PO1,3\nCO2,PSO1,2",
};
export type PersonRef = { id: string; label: string };
export type Duty = {
  faculty: string;
  part: "L" | "T" | "P";
  lab: string;
  hours: number;
};
export type Seat = { student: string; lab: string; backlog: boolean };
export type Subject = {
  id: string;
  scheme: string;
  schemeLabel: string;
  data: Fields;
  archived?: boolean;
};
export type Offering = {
  id: string;
  subject: string;
  year: string;
  yearLabel: string;
  batch: string;
  batchLabel: string;
  section: string;
  start: string;
  end: string;
  duties: Duty[];
  seats: Seat[];
  closed?: boolean;
};
export type Cover = {
  offer: string;
  index: number;
  faculty: string;
  start: string;
  end: string;
};
export type RequestData =
  | { kind: "subjects"; items: Subject[] }
  | { kind: "allocation"; items: Offering[] }
  | { kind: "enrolment"; offer: string; seats: Seat[] }
  | { kind: "substitution"; cover: Cover }
  | { kind: "archive" | "close"; target: string };
export type Proposal = {
  id: string;
  by: string;
  at: number;
  note: string;
  payload: RequestData;
  decision?: { by: string; at: number; reason: string; approved: boolean };
};
export type CourseState = {
  revision: number;
  subjects: Subject[];
  offers: Offering[];
  covers: Cover[];
  requests: Proposal[];
};
export type TermRef = PersonRef & { scheme?: string; sections?: string[] };
export type Pupil = PersonRef & {
  batch: string;
  semester: string;
  section: string;
  scheme: string;
};
export type CourseView = CourseState & {
  mode: NonNullable<ReturnType<typeof courseAccess>>;
  today: string;
  staff: PersonRef[];
  students: Pupil[];
  schemes: TermRef[];
  years: TermRef[];
  batches: TermRef[];
  choices: {
    offer: string;
    subject: string;
    label: string;
    labs: string[];
    pending: boolean;
  }[];
};
export const labNames = (o: Offering) => [
  ...new Set(o.duties.map((d) => d.lab).filter(Boolean)),
];
export function assigned(o: Offering, i: number, covers: Cover[], day: string) {
  return (
    covers.find(
      (c) =>
        c.offer === o.id && c.index === i && c.start <= day && c.end >= day,
    )?.faculty ?? o.duties[i].faculty
  );
}
export function workload(view: CourseState, day: string) {
  const loads = new Map<string, { L: number; T: number; P: number }>();
  for (const o of view.offers) {
    if (o.closed || day < o.start || day > o.end) continue;
    o.duties.forEach((d, i) => {
      const id = assigned(o, i, view.covers, day);
      const hours = loads.get(id) ?? { L: 0, T: 0, P: 0 };
      hours[d.part] += d.hours;
      loads.set(id, hours);
    });
  }
  return [...loads].map(([id, hours]) => ({
    id,
    ...hours,
    total: hours.L + hours.T + hours.P,
  }));
}
