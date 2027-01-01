import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import { Secret } from "otpauth";
import { CSE, type State } from "@/server/auth/policy";
import { parseAccounts, type Role, type Account } from "@/server/auth/domain";
import { empty, mutate, type Actor } from "@/server/records/register";
import { assignMentor } from "@/server/integration/overview";
import { changeCatalogue, localDay } from "@/server/academics/catalogue";
import { changeCourses } from "@/server/courses/service";
import { changeSchedule } from "@/server/timetable/service";
import { attendance, record } from "@/server/attendance/service";
import { assessments, changeAssessment } from "@/server/assessments/service";
import { example } from "@/shared/academics";
import { sample } from "@/shared/courses";
import { monday, addDays, type Slot } from "@/shared/timetable";
import type { Fields } from "@/shared/records";
import { names, placements as collegePlacements, demoIdentifier, demoName, facultyCount } from "@/shared/demo-roster";

const subjects = [
  ["Data Structures", "queue operations"], ["Digital Design", "logic gates"],
  ["Operating Systems", "process scheduling"], ["Discrete Mathematics", "graph traversal"],
  ["Programming in Java", "interfaces"], ["Computer Architecture", "cache mapping"],
  ["Database Systems", "query planning"], ["Computer Networks", "routing tables"],
  ["Software Engineering", "test planning"], ["Web Development", "accessible forms"],
  ["Algorithm Design", "dynamic programming"], ["Artificial Intelligence", "search strategies"],
];
const reason = "Synthetic department walkthrough";
const serial = (i: number) => String(i + 1).padStart(2, "0");

// The smaller integration fixture retains its fixed class sizes for the service drills.
export function academicDemo(now: number, profile: "integration" | "college" = "integration") {
  const college = profile === "college";
  const learners = college ? names : names.slice(0,24);
  const placements = college ? collegePlacements : learners.map((_,i)=>({
    cohort:i<12 ? 0 : 1, semester:i<12 ? "3" : "5", section:i<12 ? "A" : "B",
  }));
  const perYear = college ? 4 : 6;
  const today = localDay(now);
  const day = (offset: number) => addDays(today, offset);
  const at = (offset: number, hour = "08:00") => Date.parse(day(offset) + "T" + hour + ":00+05:30");
  const state: State = { accounts: [], audit: [], register: empty() };
  const credentials: { identifier: string; password: string; totp?: string }[] = [];
  function account(identifier: string, name: string, role: Role, scopes: string[] = []) {
    const password = randomBytes(18).toString("base64url");
    const salt = randomBytes(16).toString("hex");
    const totp = role === "hod" || role === "admin" ? new Secret({ size: 20 }).base32 : undefined;
    const user: Account = {
      id: randomUUID(), identifier, name, salt, totp,
      hash: scryptSync(password, salt, 64).toString("hex"),
      grants: (scopes.length ? scopes : [undefined]).map((scope) => ({
        id: randomUUID(), role, scope, department: role === "admin" ? null : CSE,
      })),
    };
    if (role === "faculty") user.grants.push({ id: randomUUID(), role: "mentor", department: CSE });
    state.accounts.push(user);
    credentials.push({ identifier, password, totp });
    return { account: user, active: user.grants[0] };
  }
  const hod = account("DEMO-HOD", "Demo HOD", "hod");
  const admin = account("DEMO-ADMIN", "Demo administrator", "admin");
  const office = account("DEMO-OFFICE", "Demo office", "office",
    ["records:prepare", "documents:manage", "inventory:manage", "budget:manage"]);
  const lab = account("DEMO-LAB", "Demo lab assistant", "lab", ["lab:assigned"]);
  const coordinator = account("DEMO-COORDINATOR", "Demo coordinator", "coordinator",
    ["academics:prepare", "courses:prepare", "timetable:prepare", "assessments:review",
     "exams:manage", "activities:manage", "projects:manage", "placements:manage",
     "obe:manage", "nba:coordinate", "naac:coordinate", "reports:review", "grievances:surveys"]);
  const duty = (i: number) => ({ account: coordinator.account, active: coordinator.account.grants[i] });
  const admit = +today.slice(0, 4) - 1;
  function edition(kind: string, data: Fields) {
    changeCatalogue(state, coordinator, { action: "submit", kind, data,
      revision: state.academics?.revision ?? 0 }, at(-65));
    const id = state.academics!.entries.at(-1)!.id;
    changeCatalogue(state, hod, { action: "approve", id, reason, revision: state.academics!.revision }, at(-64));
    return id;
  }
  const year = edition("year", { code: "DEMO-YEAR", start: day(-70), end: day(220),
    oddStart: day(-56), oddEnd: day(70), evenStart: day(84), evenEnd: day(196),
    week: "Mon,Tue,Wed,Thu,Fri,Sat,Sun", holidays: "", extra: "" });
  const scheme = edition("scheme", { ...example.scheme, code: "DEMO-CBCS", effective: (admit - 3) + "-01-01",
    adjustment: "Separately approved adjustment", source: "Illustrative CSE scheme for practice only" });
  const batches = (college ? [admit, admit - 1, admit - 2] : [admit, admit - 1]).map((start) => edition("batch", {
    code: "DEMO-" + start, scheme, year: String(start), effective: start + "-01-01", sections: "A,B",
  }));
  function person(kind: "student" | "faculty", i: number, data: Fields) {
    const identifier = demoIdentifier(kind,i);
    const name = demoName(kind,i);
    const actor = account(identifier, name, kind);
    const register = state.register!;
    mutate(register, state.accounts, hod, { action: "create", kind,
      data: { ...data, identifier, name, status: "active" } }, at(-60));
    const p = register.people.at(-1)!;
    mutate(register, state.accounts, hod, { action: "link", id: p.id, revision: p.revision, reason }, at(-60));
    mutate(register, state.accounts, actor, { action: "profile", id: p.id, revision: p.revision,
      data: { institutional: identifier.toLowerCase() + "@example.invalid",
        ...(kind === "student" ? { guardian: "Demo guardian " + serial(i), guardianPhone: "00000000" + serial(i) } : {}) },
    }, at(-59));
    return { ...actor, person: p };
  }
  const faculty = subjects.slice(0,college ? facultyCount : 12).map(([subject], i) => person("faculty", i, {
    designation: i % 3 ? "Assistant Professor" : "Associate Professor",
    qualifications: i % 2 ? "M.Tech" : "PhD", specialization: subject,
    experience: String(4 + i), joined: "2020-01-01", employment: "Full time",
  }));
  const students = learners.map((_, i) => {
    const {cohort,semester,section} = placements[i];
    return person("student", i, { admission: "DEMO-A" + serial(i), year: String(admit - cohort),
      batch: "DEMO-" + (admit - cohort), scheme: "DEMO-CBCS",
      semester, section,
      entry: i % 6 === 5 ? "lateral" : "regular" });
  });
  parseAccounts(state.accounts);
  for (const [i, teacher] of faculty.entries())
    assignMentor(state, hod, { grant: teacher.account.grants[1].id, reason,
      students: students.filter((_,n)=>n%faculty.length===i).map(s=>s.person) }, at(-58));

  function publish(payload: Record<string, unknown>) {
    changeCourses(state, duty(1), { revision: state.courses?.revision ?? 0,
      action: "submit", note: reason, ...payload }, at(-55));
    const c = state.courses!;
    changeCourses(state, hod, { revision: c.revision, action: "approve",
      reason, id: c.requests.at(-1)!.id }, at(-55));
  }
  publish({ kind: "subjects", scheme, rows: subjects.map(([name, topic], i) => ({
    ...sample, code: "DM" + (3 + 2*Math.floor(i/perYear)) + serial(i % perYear), name,
    semester: String(3 + 2*Math.floor(i/perYear)), syllabus: "Principles and applications of " + topic,
    references: name + " practice manual",
    outcomes: "CO1: Explain " + topic + "\nCO2: Apply " + topic + " to a case study",
  })) });
  const offerings = college ? [...subjects,...subjects] : subjects;
  const classes = offerings.map(([name, topic], index) => {
    const i = index % subjects.length;
    const cohort = Math.floor(i / perYear);
    const section = (college ? index < subjects.length : i < 6) ? "A" : "B";
    const roster = students.filter((_,n)=>placements[n].cohort===cohort && placements[n].section===section);
    const instructor = faculty[i % faculty.length];
    const id = instructor.person.id;
    publish({ kind: "allocation", subject: state.courses!.subjects[i].id, year,
      batch: batches[cohort], sections: [section],
      duties: [{ part: "L", lab: "", hours: 3, faculty: id },
        { part: "P", lab: "G1", hours: 2, faculty: id }] });
    const offer = state.courses!.offers.at(-1)!;
    publish({ kind: "enrolment", offer: offer.id,
      seats: roster.map((s) => ({ student: s.person.id, lab: "G1", backlog: false })) });
    return { name, topic, roster, instructor, offer };
  });

  // Every week has 3 lectures and a two-period practical per subject.
  for (const shift of [-14, -7, 0, 7]) {
    const week = monday(day(shift));
    const rows: Slot[] = [];
    for (const [i, { offer }] of classes.entries()) {
      const prefix = "ABCD"[Math.floor(i/6)];
      const startDay = (i + (i >= subjects.length ? 3 : 0)) % 6;
      const slot = (d: number, start: string, end: string, practical = false, extra = false) =>
        rows.push({ duty: offer.id + (practical ? ".1" : ".0"), date: addDays(week, d),
          room: prefix + (practical ? "LAB" : "101"), start, end,
          kind: extra ? "Extra" : "Regular", reason: extra ? "Open practice session" : "" });
      slot(startDay, "09:00", "10:00");
      slot((startDay + 1) % 6, "10:00", "11:00");
      slot((startDay + 2) % 6, "11:15", "12:15");
      slot((startDay + 3) % 6, "14:00", "16:00", true);
      if (i === 0) for (let d = 0; d < 7; d++) slot(d, "16:00", "17:00", false, true);
    }
    const rooms = "A101 classroom 36\nB101 classroom 36\nALAB lab 24\nBLAB lab 24" +
      (college ? "\nC101 classroom 36\nD101 classroom 36\nCLAB lab 24\nDLAB lab 24" : "");
    const plan = { rooms,
      periods: "Mon,Tue,Wed,Thu,Fri,Sat,Sun 09:00-10:00 10:00-11:00 11:15-12:15 14:00-15:00 15:00-16:00 16:00-17:00",
      limit: 7, blocks: "", rows };
    changeSchedule(state, duty(2), { week, revision: 0, action: "submit", plan, note: reason }, at(shift - 9));
    changeSchedule(state, hod, { week, revision: 1, action: "publish", reason }, at(shift - 9));
  }

  const practiceDate = now >= at(0, "16:00") ? today : day(-1);
  for (const [i, teacher] of faculty.entries()) {
    const sheets = attendance(state, teacher, now).sheets;
    for (const [j, sheet] of sheets.entries()) {
      if (sheet.opens > now || (i === 0 && sheet.kind === "Extra" &&
          sheet.date === practiceDate)) continue;
      const marks = Object.fromEntries(sheet.roster.map((p, n) => [p.id,
        sheet.periods.map((_, t) => (n + j + i + t) % (n === 0 ? 3 : 8) === 0 ? "A" : "P").join("")]));
      record(state, teacher, { action: "submit", key: randomUUID(), base: sheet.base,
        session: sheet.id, marks }, Math.min(now, sheet.opens + 1200000));
    }
  }
  for (const [i, { instructor, offer, roster }] of classes.entries()) {
    function act(a: Actor, action: string, index: number, extra: object = {}, offset = -5) {
      const timestamp = at(offset);
      const course = assessments(state, a, timestamp).courses.find((v) => v.id === offer.id)!;
      changeAssessment(state, a, { action, course: offer.id, base: course.base,
        verified: true, index, reason, ...extra }, timestamp);
    }
    act(hod, "configure", 0, { components: ["Internal test", "Assignment", "Lab record"].map((kind, n) =>
      ({ name: kind + " 1", kind, part: n === 2 ? "P" : "L", due: day(14), max: "50" })) }, -30);
    // Leave two semester 3 assignments open for evaluation. Later semesters have complete results.
    const practice = i === 0 || i === 3;
    for (const index of [0, 1, 2]) {
      const entries = Object.fromEntries(roster.slice(0, index === 1 && practice ? roster.length - 4 : roster.length).map((p, n) =>
        [p.person.id, { value: String(n === 2 ? 15 + index : 26 + ((i + n * 3 + index) % 24)), attempt: "Regular" }]));
      act(instructor, "submit", index, { entries }, -4);
      if (index !== 1 || !practice) {
        act(duty(3), "lock", index, {}, -3);
        act(hod, "publish", index, {}, -2);
      }
    }
  }
  return { state, credentials, classes, hod, admin, coordinator, office, lab,
    students, faculty, day, at, now, today, scheme };
}
export type Demo = ReturnType<typeof academicDemo>;
