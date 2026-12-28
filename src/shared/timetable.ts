import type { Grant } from "../server/auth/domain";
export function timetableAccess(g: Grant) {
  if (g.department?.id !== "synthetic-cse") return null;
  if (g.role === "hod") return "review";
  if (g.role === "coordinator" && g.scope === "timetable:prepare")
    return "plan";
  if (g.role === "student" || g.role === "faculty") return g.role;
  return null;
}
export const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const kinds = [
  "Regular",
  "Rescheduled",
  "Extra",
  "Remedial",
  "Cancelled",
];
export type Slot = {
  duty: string;
  date: string;
  start: string;
  end: string;
  room: string;
  kind: string;
  reason: string;
};
export const columns: Record<keyof Slot, string> = {
  duty: "Duty",
  date: "Date",
  start: "Start",
  end: "End",
  room: "Room",
  kind: "Session",
  reason: "Reason",
};
export type Plan = {
  rooms: string;
  periods: string;
  blocks: string;
  limit: number;
  rows: Slot[];
};
export type Lesson = Omit<Slot, "reason"> & {
  title: string;
  section: string;
  teacher: string;
  lab: string;
  part: string;
};
export type Choice = {
  key: string;
  title: string;
  section: string;
  lab: string;
  part: string;
  teacher: string;
  hours: number;
  size: number;
  dates: string[];
  teachers: Record<string, string>;
};
export type Version = {
  id: string;
  at: number;
  author: string;
  plan: Plan;
  note: string;
  status: "draft" | "pending" | "returned" | "published";
  decision?: { by: string; at: number; reason: string };
  snapshot?: Lesson[];
};
export type Notice = { week: string; version: number; at: number };
export type Calendar = {
  weeks: Record<string, Version[]>;
  notices?: Record<string, Notice[]>;
};
export type Timetable = {
  week: string;
  today: string;
  mode: NonNullable<ReturnType<typeof timetableAccess>>;
  revision: number;
  published: number;
  lessons: Lesson[];
  choices: Choice[];
  versions: Version[];
  issues: string[];
  plan?: Plan;
  staff: string[];
};
export const addDays = (s: string, n: number) =>
  new Date(Date.parse(s) + n * 86400000).toISOString().slice(0, 10);
export const monday = (s: string) =>
  addDays(s, -((new Date(s).getUTCDay() + 6) % 7));
export function fresh(): Plan {
  return {
    rooms: "C101 classroom 60\nLAB1 lab 30",
    periods:
      "Mon,Tue,Wed,Thu,Fri 09:00-10:00 10:00-11:00 11:15-12:15 12:15-13:15 14:00-15:00 15:00-16:00\nSat 09:00-10:00 10:00-11:00",
    blocks: "",
    limit: 6,
    rows: [],
  };
}
export function minutes(t: string) {
  return +t.slice(0, 2) * 60 + +t.slice(3);
}
export function clock(n: number) {
  return (
    String(Math.floor(n / 60)).padStart(2, "0") +
    ":" +
    String(n % 60).padStart(2, "0")
  );
}
export function label(c: Choice) {
  return [c.title, c.section, c.part, c.lab, c.teacher]
    .filter(Boolean)
    .join(" · ");
}
