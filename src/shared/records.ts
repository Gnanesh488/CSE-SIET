import type { Grant } from "../server/auth/domain";
export type Kind = "student" | "faculty";
export type Fields = Record<string, string>;
export type Field = {
  key: string;
  label: string;
  options?: string[];
  optional?: boolean;
  date?: boolean;
};
const field = (
  key: string,
  label: string,
  options?: string[],
  optional = false,
  date = false,
): Field => ({ key, label, options, optional, date });
export const fields: Record<Kind, Field[]> = {
  student: [
    field("identifier", "USN or interim ID"),
    field("name", "Full name"),
    field("admission", "Admission number"),
    field("year", "Admission year"),
    field("batch", "Batch"),
    field("scheme", "VTU scheme"),
    field("semester", "Semester", ["3", "4", "5", "6", "7", "8"]),
    field("section", "Section"),
    field("entry", "Admission type", ["regular", "lateral", "transfer"]),
    field("status", "Admission status", [
      "active",
      "detained",
      "discontinued",
      "transferred",
      "graduated",
    ]),
    field("mentor", "Mentor ID", undefined, true),
  ],
  faculty: [
    field("identifier", "Employee ID"),
    field("name", "Full name"),
    field("designation", "Designation"),
    field("qualifications", "Qualifications"),
    field("specialization", "Specialization"),
    field("experience", "Teaching experience (years)"),
    field("joined", "Joining date", undefined, false, true),
    field("status", "Employment status", ["active", "on leave", "departed"]),
    field("employment", "Employment type", undefined, true),
  ],
};
export const contacts = [
  field("email", "Personal email", undefined, true),
  field("mobile", "Mobile number", undefined, true),
  field("address", "Residential address", undefined, true),
];
export const restricted = [
  field("institutional", "Institutional email", undefined, true),
  field("dob", "Date of birth", undefined, true, true),
  field("gender", "Gender", undefined, true),
  field("guardian", "Parent or guardian", undefined, true),
  field("guardianPhone", "Guardian number", undefined, true),
  field("emergency", "Emergency contact number", undefined, true),
  field(
    "blood",
    "Blood group",
    ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"],
    true,
  ),
];
export const personal = (kind: Kind) =>
  kind === "student"
    ? [...contacts, ...restricted]
    : [...contacts, restricted[0]];
export type Change = {
  id: string;
  by: string;
  at: number;
  reason: string;
  data: Fields;
  revision: number;
};
export type History = {
  at: number;
  by: string;
  action: string;
  reason: string;
  data: Fields;
};
export type Person = {
  id: string;
  kind: Kind;
  data: Fields;
  revision: number;
  history: History[];
  pending?: Change;
  contact?: Fields;
  photo?: string;
  linked?: boolean;
  assignment?: string;
};
export type Batch = {
  id: string;
  kind: Kind;
  by: string;
  at: number;
  count: number;
  rolledBack?: number;
  canUndo?: boolean;
};
export type Report = {
  rows: Fields[];
  errors: { row: number; message: string }[];
  ticket?: string;
};
export type View = {
  people: Person[];
  batches: Batch[];
  mode: "review" | "prepare" | "own";
};
export function access(g: Grant) {
  if (g.department?.id !== "synthetic-cse") return null;
  if (g.role === "hod") return "review";
  if (g.role === "office" && g.scope === "records:prepare") return "prepare";
  if (g.role === "student" || g.role === "faculty") return "own";
  return null;
}
