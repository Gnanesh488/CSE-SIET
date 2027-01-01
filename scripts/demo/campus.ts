import { randomUUID } from "node:crypto";
import type { Demo } from "./academics";
import type { Actor } from "@/server/records/register";
import type { Fields } from "@/shared/records";
import { context, hash, type Event } from "@/server/campus/core";
import { build, update } from "@/server/campus/service";
import { grade } from "@/server/campus/exams";
import { readItems } from "@/server/campus/attainment";
import { enqueue } from "@/server/campus/parents";
import { results } from "@/shared/assessments";
import { change } from "@/server/reports/service";
import { preview } from "@/server/reports/sources";
import { blank } from "@/shared/reports";
import { validateCalendar } from "@/server/campus/staff";

// These fixtures represent earlier activity. Each reference is resolved in this run.
export function populateCampus(d: Demo) {
  const { state, students, faculty, hod, lab, coordinator, office, today, at, day, now, scheme } = d;
  const events: Event[] = [];
  state.campus = { events, receipts: {} };
  const year = state.academics!.entries.find((e) => e.kind === "year")!.id;
  const yearNumber = today.slice(0, 4);
  const academicYear = yearNumber + "-" + String(Number(yearNumber) + 1).slice(-2);
  const reason = "Sample review for department demonstration";
  const yes = { decision: "Approve", reason };
  const serial = (i: number) => String(i + 1).padStart(2, "0");
  const add = (actor: Actor, kind: string, ref: string, v: Fields, offset = -7, evidence = "") => {
    const event: Event = {
      id: randomUUID(), kind, ref, by: actor.account.id, v,
      person: state.register!.people.find((p) => p.owner === actor.account.id)?.id ?? "",
      at: at(offset), files: evidence ? [{ name: kind + "-example.txt",
        bytes: Buffer.from("SIET synthetic demo only\n\n" + evidence).toString("base64") }] : [],
    };
    events.push(event);
    return event.id;
  };
  const program = add(coordinator, "outcomeProgram", scheme, {
    scheme, label: "DEMO-CBCS · practice method", vision: "Accessible computing education",
    mission: "Learn through applied projects", peo: "PEO1: Solve computing problems",
    program: "PO1: Engineering knowledge\nPSO1: Build reliable systems",
    peoMap: "PEO1,PO1,3", scale: "3", method: "Class mean", pass: "50",
    target: "60", levels: "40,60,80", direct: "100",
  }, -45);
  add(hod, "programReview", program, yes, -44);
  const catalog = context(state, hod, now, "outcomes", today).catalog;
  const budget = add(hod, "fiscal", "CSE", { year: yearNumber, amount: "1800000", reason }, -40);
  const college = d.classes.length > 12;
  const rooms = (college ? ["ALAB","BLAB","CLAB","DLAB"] : ["ALAB", "BLAB"]).map((code, n) => add(hod, "lab", "CSE", {
    code, name: ["Programming laboratory","Systems laboratory","Networks laboratory","Computing laboratory"][n], capacity: "24",
    staff: [lab.account.id, faculty[(n * 6) % faculty.length].account.id].join(","),
  }, -40));
  const audience = state.accounts.filter((a) => a.grants[0].department).map((a) => a.id).join(",");
  const brief = ["Campus shuttle", "Room booking", "Book exchange", "Study planner", "Campus map",
    "Lab bookings", "Club calendar", "Project archive", "Feedback forms", "Repair tracker", "Course library", "Event passes"];
  const quizzes = [
    "Which element leaves a FIFO queue first?|Oldest|Newest|A",
    "Which gate returns 1 only when both inputs are 1?|OR|AND|B",
    "Which scheduling policy uses a time quantum?|Round robin|First come first served|A",
    "What does breadth-first traversal normally use?|Stack|Queue|B",
    "Which keyword lets a Java class use an interface contract?|implements|extends|A",
    "Which is normally closer to a CPU core?|Main memory|L1 cache|B",
    "Which statement shows a query plan in PostgreSQL?|EXPLAIN|DELETE|A",
    "Which route takes precedence for a matching IPv4 address?|/8|/24|B",
    "Which test isolates one function?|Unit test|End-to-end test|A",
    "What associates a visible label with a matching input ID in HTML?|title|for|B",
    "Which technique caches previous subproblem results?|Memoization|Random sampling|A",
    "Which search finds the minimum edge count on an unweighted graph?|Depth-first|Breadth-first|B",
  ];
  for (const [i, group] of d.classes.entries()) {
    const { offer: o, roster, instructor: f, name, topic } = group;
    const course = catalog.find((k) => k.o.id === o.id)!;
    const id = f.person.id, uid = f.account.id, n = serial(i);
    const title = name + " practice";
    const content = "Explain " + topic + " using an example, a diagram and one test case.";
    const subject = course.s.data;
    const items = "CO1,Component,Written test,1\nCO2,Component,Practical,3";
    const mapping = add(f, "outcomePlan", o.id, { program, outcomes: subject.outcomes,
      CO1: "Apply", CO2: "Analyze", mapping: subject.mapping, items,
      parsed: JSON.stringify(readItems(items, ["CO1", "CO2"], course)), reason }, -33);
    add(hod, "mappingReview", mapping, yes, -32);
    for (const [j, category] of ["Notes", "Lab manual"].entries()) {
      add(f, "material", o.id, { title: name + (j ? " lab guide" : " notes"), module: "Module " + (j + 1),
        category, body: content, url: "", lab: "", release: "", share: "Author" }, -6 + j, content);
      const ref = add(f, "topic", o.id, { title: name + (j ? " applications" : " basics"),
        module: String(j + 1), co: "CO" + (j + 1), part: j ? "P" : "L", hours: "6", due: day(7 + j) }, -32);
      add(hod, "planReview", ref, yes, -31);
      const sessions = Object.values(state.attendance!.records).map((s) => s.meeting)
        .filter((s) => s.offer === o.id && s.part === (j ? "P" : "L")).reverse().slice(0, 2);
      for (const m of sessions)
        add(f, "diary", ref, { slot: m.id, kind: m.kind, date: m.date,
          hours: String(m.periods.length), notes: "Worked examples of " + topic }, -1);
    }
    const quiz = add(f, "quiz", o.id, { title: name + " quick check", lab: "", release: "",
      questions: quizzes[i % quizzes.length], due: day(5) + "T17:00" }, -5);
    for (const [n, learner] of roster.slice(1, 5).entries()) {
      const q0 = n === 0 ? "A" : quizzes[i % quizzes.length].slice(-1);
      add(learner, "attempt", quiz, { q0, score: quizzes[i % quizzes.length].endsWith(q0) ? "1" : "0" }, -3);
    }
    const question = add(roster[1], "question", o.id, { privacy: "Class", lab: "G1",
      body: "What should I include in the " + name + " example?" }, -9);
    add(f, "answer", question, { faq: "Yes", body: content }, -8);
    add(roster[0], "question", o.id, { privacy: "Private", lab: "G1",
      body: "May I use pseudocode to explain " + topic + "?" }, -1);
    const teams = JSON.stringify(roster.map((p) => [p.person.id]));
    const linked = add(f, "assignment", o.id, { title, lab: "", mode: "Individual", body: content,
      rubric: "Concept 20, worked example 20, clarity 10", max: "50", teams,
      component: "1", release: "", due: day(-5) + "T17:00" }, -14);
    add(f, "assignment", o.id, { title: name + " extension", mode: "Individual", lab: "",
      body: "Compare two solutions for " + topic + ".", rubric: "Comparison 6, evidence 4",
      max: "10", component: "", teams, release: "", due: day(1 + i % 6) + "T17:00" }, -2);
    const ia = results(course.c!);
    for (const [j, student] of roster.entries()) {
      const sid = student.person.id, mark = course.c!.components[1].rows[sid]?.history.at(-1);
      if (mark || j < roster.length - 1) {
        const receipt = add(student, "submission", linked, { team: sid, mode: "Online",
          body: "Worked example " + serial(j) + " for " + topic + " with a boundary case." }, -6);
        if (mark) add(f, "evaluation", linked, { student: sid, score: mark.value,
          feedback: "Check the boundary case and explain the result.", receipt, revision: "1" }, -4);
      }
      const score = ia.find((r) => r.id === sid);
      if (score?.stage !== "Published" || !score.result) continue;
      const see = String(j === 2 ? 17 : 27 + (i + j) % 22);
      const result = add(coordinator, "result", o.id, { student: sid, term: subject.semester,
        attempt: "Regular", ia: score.result.score, see, credits: subject.credits, award: "", reason,
        ...grade(subject, course.rules.bands, score.result.score, see) }, -2);
      add(hod, "publishResult", result, { reason }, -1);
    }
    const exam = add(coordinator, "exam", o.id, { type: "Internal", start: day(17 + i) + "T09:00",
      end: day(17 + i) + "T10:00", room: "Hall " + n, capacity: "30",
      seats: roster.map((s) => s.person.id).join(","), staff: faculty[(i + 1) % faculty.length].person.id });
    add(hod, "publishExam", exam, { reason });
    const pair = (i % (college ? 4 : 6)) * 2;
    const [first, second] = roster.slice(pair, pair + 2);
    const project = add(first, "project", o.id, { type: Number(subject.semester) < 5 ? "Mini" : "Major",
      title: brief[i % brief.length] + (i >= 12 ? " B" : ""), domain: name, abstract: "Develop a prototype for " + brief[i % brief.length].toLowerCase(),
      members: [first.person.id, second.person.id].join(",") }, -18);
    add(second, "joinTeam", project, { decision: "Accept" }, -17);
    add(hod, "guide", project, { guide: id, reason }, -16);
    if (i < 10) {
      add(f, "proposalDecision", project, yes, -14);
      add(f, "milestone", project, { task: "Demonstrate " + brief[i], due: day(i + 2) });
      const panel = faculty[(i + 1) % faculty.length];
      add(first, "progress", project, { kind: "Report", body: "Evaluation report for " + brief[i] },
        -10, "Fictional project report " + n);
      const review = add(hod, "review", project, {
        date: day(-8) + "T14:00", panel: panel.person.id, rubric: "Design, testing and explanation", max: "25",
      }, -11);
      add(panel, "reviewMark", review, {score: String(15 + i), body: "Demonstration reviewed against the rubric."}, -7);
    }
    // The other section shares the same departmental events, budget and facilities.
    if (i >= 12) continue;
    const company = add(hod, "company", "CSE", { name: "Demo Labs " + n, url: "https://example.invalid" });
    const opening = add(hod, "opening", company, { company, type: i % 2 ? "Job" : "Internship",
      role: name + " trainee", body: "Practice opportunity, no real recruitment", semester: "3",
      cgpa: "0", backlogs: "", close: day(i + 2) + "T18:00", drive: day(i + 4) + "T16:00", venue: "Hall " + n });
    add(first, "application", opening, { confirm: "Confirm" }, -2);
    const club = add(hod, "club", "CSE", { name: name + " Society", description: content, lead: id }, -20);
    add(first, "member", club, { accept: "Accept" });
    const event = add(f, "event", club, { type: "Seminar", title: "Exploring " + topic, club, body: content,
      date: day(3 + i) + "T17:30", place: "Hall " + n, limit: "40", points: "2" });
    add(first, "registerEvent", event, { confirm: "Yes" }, -3);

    add(hod, "departmentMeeting", "CSE", { title: name + " review", agenda: "Check progress and lesson plans",
      start: day(i + 2) + "T18:30", end: day(i + 2) + "T19:00",
      invites: [uid, hod.account.id].join(","), secretary: uid, venue: "Conference room" });
    add(hod, "deptTask", "CSE", { title: "Review " + name + " records", body: "Verify attendance and IA totals",
      owner: uid, priority: i % 3 ? "Normal" : "High", due: day(i - 1), repeat: "Once" });
    add(hod, "circular", "CSE", { title: name + " clinic", body: "Bring your questions on " + topic + ".",
      audience, source: "Department", role: "Everyone", priority: "Normal", reference: "", semester: "", section: "",
      number: "CSE/CIR/" + yearNumber + "/00" + n, start: day(-5) + "T09:00",
      end: day(4 + i) + "T16:00", ack: i < 3 ? "Mandatory" : "Optional" });
    if (i < faculty.length) add(hod, "allowance", id, { category: "Annual", year: yearNumber, person: id, days: "12", reason });
    const document = add(office, "document", "CSE", { title: name + " handbook", category: "Course files",
      audience: "Department", year: academicYear, number: "CSE/DOC/" + academicYear + "/0" + n,
      summary: content }, -10, content);
    add(hod, "documentReview", document, yes);
    const room = rooms[i % rooms.length];
    const supplier = add(office, "supplier", "CSE", { name: "Sample Supplier " + n, reference: "SUP" + n,
      contact: "supplier" + n + "@example.invalid" }, -30);
    const allocation = add(hod, "allocationBudget", budget, { amount: "120000", category: name, reason }, -30);
    const purchase = add(office, "purchase", allocation, { vendor: supplier, amount: "54000", type: "Laboratory",
      item: "Workstation " + n, reason }, -28, "Practice estimate " + n);
    add(hod, "purchaseReview", purchase, yes, -27);
    add(office, "purchaseOrder", purchase, { number: "PO-" + n, date: day(-25) }, -25);
    const invoice = add(office, "invoice", purchase, { number: "INV-" + n, date: day(-24),
      amount: "52000", vendor: supplier }, -24, "Synthetic invoice " + n);
    add(hod, "invoiceReview", invoice, yes, -23);
    const asset = add(lab, "asset", room, { code: "PC-" + n, name: name + " PC", type: "Computer",
      spec: "16 GB RAM, 512 GB SSD", date: day(-23), purchase: "PO-" + n,
      condition: "Working", expiry: day(i < 2 ? 12 : 340) }, -23);
    if (i < 2) add(lab, "fault", asset, { condition: "Needs repair", reason: "Display needs service" });
    add(lab, "stock", room, { code: "KIT-" + n, name: name + " lab kits",
      quantity: i < 3 ? "2" : "15", minimum: "4", unit: "kits" });
    add(lab, "usage", room, { date: day(-i - 1), hours: "2", seats: String(roster.length), reason: name + " practice" }, -i - 1);
    const contribution = add(f, "facultyWork", year, { year, type: "FDP", title: "Teaching " + topic,
      organization: "Practice Institute", date: day(-18), doi: "", url: "", amount: "", details: content },
      -10, "Demo FDP attendance " + n);
    if (i < 10) add(hod, "facultyDecision", contribution, yes);
    for (const area of ["nba", "naac"]) {
      const grant = coordinator.account.grants.find((g) => g.scope === area + ":coordinate")!;
      add(hod, "criterion", area, { year, framework: area, edition: "Illustrative only", criterion: "Course evidence",
        metric: "DEMO-" + n, title: name + " review", report: area === "nba" ? "SAR" : "AQAR",
        required: "Lesson plan\nEvaluation summary", due: day(10 + i), grant: grant.id, owner: coordinator.account.id });
    }
  }
  // Exercise the normal survey commands so historical reports use the same
  // aggregates and anonymous receipts as a new student submission.
  function feedback(actor: Actor, offset: number, command: string, values: Fields) {
    const time = at(offset);
    const { screen } = build(state, actor, time, "grievances");
    update(state, actor, time, { area: "grievances", date: screen.date, key: randomUUID(),
      command, values, version: screen.version });
  }
  for (const { offer, roster, name } of d.classes) {
    feedback(hod, -8, "survey", { type: "Course end", course: offer.id, until: day(-2),
      question: "How clear were the " + name + " examples?\nHow useful were the lab exercises?\nHow helpful was the feedback?" });
    const id = events.findLast((e) => e.kind === "survey")!.id;
    for (const [j, student] of roster.slice(0, 6).entries()) {
      feedback(student, -6, "vote:" + id, { rating: String(3 + j % 3),
        rating2: String(4 + j % 2), rating3: String(3 + j % 2) });
    }
  }
  feedback(hod, -1, "survey", { type: "Department", until: day(7),
    question: "How easy is it to find study materials?\nHow useful are the lab hours?\nHow clear are the department notices?" });
  for (const [i, s] of students.entries()) {
    const sid = s.person.id;
    const teacher = faculty[i % faculty.length], grant = teacher.account.grants[1].id;
    const mentor = { account: teacher.account, active: teacher.account.grants[1] };
    const course = college ? d.classes.filter(c=>c.roster.includes(s))[i%4] : d.classes[i%12];
    const { topic, name } = course;
    add(mentor, "meeting", sid, { grant, kind: "Individual", date: day(i % 6 + 1) + "T" + (college ? "13:" + String(Math.floor(i/10)*10).padStart(2,"0") : i < 12 ? "13:00" : "13:30") });
    add(mentor, "improvement", sid, { goal: "Complete a practice exercise on " + topic, due: day(i % 7 + 3) });
    const achievement = add(s, "achievement", sid, { category: "Online certification", link: "", title: name + " foundations",
      body: "Completed a guided practice course", date: day(-15) }, -12, "Demo achievement " + serial(i));
    if (i < 18) add(college ? course.instructor : faculty[(i < 12 ? 0 : 6) + i % 6], "verifyAchievement", achievement, { ...yes, points: "3" });
    add(s, "profile", sid, { skills: name, interests: topic, share: "Yes" }, -18, "Demo profile " + serial(i));
    const internship = add(s, "internship", sid, { org: "Practice Lab " + serial(i),
      role: "Trainee", start: day(15), end: day(45) }, -9, "Demo internship proposal");
    if (i < 16) add(hod, "internDecision", internship, yes);
    const date = day(i < 12 ? -3 : 2 + i % 4);
    const leave = add(s, "leave", sid, { type: i % 2 ? "Leave" : "On duty",
      staff: "no", start: date, end: date, reason: "Department practice event " + serial(i) });
    if (i < 18) add(mentor, "verify", leave, { reason }, -6);
    if (i < 12) add(hod, "leaveDecision", leave, yes, -5);
    add(hod, "consent", sid, { consent: "Granted", reason, language: "English",
      channels: "In-app", topics: "Leave,Announcements", email: "",
      snapshot: hash([s.person.contact!.guardian, s.person.contact!.guardianPhone]) }, -28);
    if (i >= 12) add(s, "requestLetter", sid, { type: "Bonafide certificate", purpose: "Demo internship application " + serial(i) }, -2);
    if (i >= 12) add(s, "case", "CSE", { category: "Facilities", priority: "Normal", conflict: "",
      description: "Please check the projector in practice room " + serial(i) }, -2);
  }
  events.sort((a, b) => a.at - b.at);
  validateCalendar(state);
  enqueue(state, now);
  state.audit.push({ at: now, actor: "demo", subject: "Synthetic CSE", action: "demo.setup",
    reason: "Generated practice history for " + students.length + " fictitious students" });
  const reports = [
    "attendance", "marks", "learning/Assignment performance", "learning/Submission register",
    "exams/Batch performance", "diary/Syllabus progress", "workload/Weekly workload",
    "projects/Milestones", "careers/Batch outcomes", "activities/Events", "inventory/Asset register",
    "budget/Category utilization", "nba/Readiness by criterion", "naac/Readiness by criterion",
  ];
  for (const source of reports) {
    const spec = { ...blank(source), title: "Demo · " + (source.split("/")[1] ||
      (source === "marks" ? "Internal marks" : "Class attendance")) };
    const { reference } = preview(state, hod, now, spec).report;
    change(state, hod, now, { action: "save", spec, reference });
    change(state, hod, now, { action: "generate", spec, reference, format: "xlsx" });
  }
  return d;
}
