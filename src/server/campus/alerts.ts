import {audiences} from "../tools/base";
import { projectMarks, reviewScores } from "./project-marks";
import { coursework, assignmentTeams } from "./coursework";
import { exclusionState, recordsFor } from "./transcript";
import { deliverySummary } from "./parents";
import {
  calendarEntries,
  meetingAccess,
  owner,
  taskStatus,
  visibleNotice,
} from "./operations";
import { stockLevel, physical, labStaff } from "./inventory";
import { addDays } from "@/shared/timetable";
import {evidenceStatus,isCoordinator} from "./accreditation"
import {resolveAction} from "./quality-actions"
import { route } from "./grievances";
import { allowed, type Area } from "@/shared/campus";
import type { State } from "../auth/policy";
import type { Actor } from "../records/register";
import { context, time } from "./core";
import { localDay } from "../academics/catalogue";

// Only derive reminders from rows visible to the active role.
export function alerts(
  state: State,
  a: Actor,
  now: number,
  task: (label: string, n: number, path: string) => void,
  circulars?: {id:string;title:string;date:string}[],
) {
  const areas = allowed(a.active);
  if (!state.campus || !areas.length) return;
  const ctx = context(state, a, now, areas[0], localDay(now));
  const { hod, student, faculty, self, me, catalog, all, last } = ctx;
  if (!ctx.manager && !me && ctx.role !== "lab" && ctx.role !== "office")
    return;
  if (student || faculty) {
    const groups=new Set(audiences(ctx).map(g=>g.id));
    task("Live classroom",all("livePoll").filter(e=>groups.has(e.ref)&&Number(e.v.end)>now&&
      !last("closePoll",e.id) && (faculty?e.by===ctx.uid:!all("pollReply",e.id).some(r=>r.person===self))).length,"tools?view=classroom");
    if(student)task("Online exams open",all("paper").filter(e=>groups.has(e.ref)&&Number(e.v.start)<=now&&Number(e.v.end)>now&&
      !all("examAnswer",e.id).some(r=>r.person===self)).length,"tools?view=online");
  }
  if(hod){
    task("Faculty reviews",all("reflection").filter(e=>!last("appraisal",e.id)).length,"tools?view=evaluation");
    task("Incident follow-ups",all("observation").filter(e=>last("followUp",e.id)?.v.status!=="Resolved").length,"tools?view=incidents");
  }
  if (circulars && areas.includes("notices")) {
    for (const e of all("circular")
      .filter(e => visibleNotice(ctx,e) && time(e.v.end)>now)
      .sort((a,b) => time(b.v.start)-time(a.v.start)))
      circulars.push({id:e.id,title:e.v.title,date:e.v.start.slice(0,10)});
  }
  const count = (area: Area, label: string, n: number) => {
    if (areas.includes(area) && n) task(label, n, "campus?area=" + area);
  };

  for(const area of ["nba","naac"] as const)if(areas.includes(area)){
    const assigned=all("criterion",area).filter(e=>hod||isCoordinator(ctx,e))
    const incomplete=assigned.flatMap(e=>evidenceStatus(ctx,e).reports.filter(r=>r.status==="Missing"||r.status==="Returned"))
    count(area,area.toUpperCase()+" evidence needed",incomplete.length)
    count(area,area.toUpperCase()+" overdue checklists",assigned.filter(e=>e.v.due<ctx.today&&!last("criterionReport",e.id)).length)
  }
  if(hod){
    count("outcomes","Mappings awaiting approval",all("outcomePlan").filter(e=>!last("mappingReview",e.id)).length)
    count("development","Professional records to verify",all("facultyWork").filter(e=>!last("facultyDecision",e.id)).length)
  }
  for(const area of ["audits","outcomes"] as const){
    const open=all("qualityAction").filter(e=>e.v.category===area&&(hod||faculty&&e.v.owner===ctx.uid)&&resolveAction(ctx,e)!=="Closed")
    count(area,area==="audits"?"Audit actions open":"Outcome improvements open",open.length)
  }
  count(
    "notices",
    "Mandatory acknowledgements",
    all("circular").filter(
      (e) =>
        e.v.ack === "Mandatory" &&
        visibleNotice(ctx, e) &&
        time(e.v.end) > now &&
        !all("readCircular", e.id).some((t) => t.by === ctx.uid),
    ).length,
  );
  if (areas.includes("meetings"))
    count(
      "meetings",
      "Meetings in the next 48 hours",
      all("departmentMeeting").filter(
        (e) =>
          meetingAccess(ctx, e) &&
          time(e.v.start) >= now &&
          time(e.v.start) < now + 172800000,
      ).length,
    );
  count(
    "calendar",
    "Upcoming calendar entries",
    calendarEntries(ctx).filter(
      (e) => time(e.when) >= now && time(e.when) < now + 172800000,
    ).length,
  );
  if (areas.includes("projects") && (hod || faculty)) {
    let approval = 0, transfer = 0, check = 0, reviews = 0;
    for (const project of all("project")) {
      if (last("proposalDecision", project.id)?.v.decision !== "Approve" ||
          !ctx.offers.some(o => o.id === project.ref)) continue;
      const final = last("projectApproval", project.id);
      if (!final) {
        if (hod && reviewScores(ctx, project)) approval++;
        if (faculty) reviews += all("review", project.id).filter(t =>
          t.v.panel === self && time(t.v.date) <= now && !last("reviewMark", t.id)).length;
        continue;
      }
      if (!final.v.index || (!hod && last("guide", project.id)?.v.guide !== self)) continue;
      const link = projectMarks(ctx, project, final);
      if (link?.ready) transfer++;
      else if (link?.status !== "Matches approval") check++;
    }
    count("projects", "Project reviews due", reviews);
    count("projects", "Project scores awaiting approval", approval);
    count("projects", hod ? "Project marks awaiting guides" : "Project marks ready for IA", transfer);
    count("projects", "Project IA checks", check);
  }
  if (areas.includes("tasks")) {
    const pending = all("deptTask").filter(
      (e) =>
        (hod || owner(ctx, e) === ctx.uid) &&
        taskStatus(ctx, e) !== "Completed",
    );
    count("tasks", "Open department tasks", pending.length);
    count(
      "tasks",
      "Overdue department tasks",
      pending.filter((e) => e.v.due < ctx.today).length,
    );
  }
  if (areas.includes("inventory")) {
    const labs = new Set(
      all("lab")
        .filter((l) => labStaff(ctx, l))
        .map((l) => l.id),
    );
    const assets = all("asset")
      .map((e) => ({ ...physical(ctx, e), expiry: e.v.expiry }))
      .filter((p) => labs.has(p.lab) && p.status !== "Disposed");
    count(
      "inventory",
      "Low stock",
      all("stock").filter(
        (s) => labs.has(s.ref) && stockLevel(ctx, s) <= +s.v.minimum,
      ).length,
    );
    count(
      "inventory",
      "Warranty or license due",
      assets.filter((p) => p.expiry && p.expiry <= addDays(ctx.today, 30))
        .length,
    );
    count(
      "inventory",
      "Maintenance required",
      assets.filter((p) => p.condition !== "Working").length,
    );
    count("inventory", "Outstanding loans", assets.filter((p) => p.out).length);
  }
  if (hod) {
    count(
      "documents",
      "Document requests pending",
      all("requestLetter").filter((e) => !last("letterDecision", e.id)).length,
    );
    count(
      "budget",
      "Purchase approvals",
      all("purchase").filter((e) => !last("purchaseReview", e.id)).length,
    );
    count(
      "budget",
      "Pending bills",
      all("invoice").filter((e) => !last("invoiceReview", e.id)).length,
    );
  }
  if (areas.includes("grievances") && ctx.manager) {
    const cases = all("case")
      .map((e) => route(ctx, e))
      .filter((r) => r.assigned && r.status !== "Resolved");
    count(
      "grievances",
      "Case deadlines within 24 hours or overdue",
      cases.filter((r) => r.deadline <= now + 86400000).length,
    );
  }
  if (a.active.role === "mentor" || student) {
    const mine = new Set(
      ctx.students
        .filter((p) =>
          student ? p.id === self : ctx.mentor(p)?.grant === a.active.id,
        )
        .map((p) => p.id),
    );
    count(
      "mentoring",
      "Mentorship follow-ups due",
      all("improvement").filter(
        (e) =>
          mine.has(e.ref) && e.v.due <= ctx.today && !last("followup", e.id),
      ).length,
    );
    if (!student)
      count(
        "mentoring",
        "Pending appointments",
        all("appointment").filter(
          (e) =>
            mine.has(e.ref) &&
            e.v.grant === a.active.id &&
            !last("appointmentDecision", e.id),
        ).length,
      );
  }
  if (hod) {
    if (all("excludeGpa").length) {
      const awaiting = ctx.students.reduce((sum, p) => sum + recordsFor(ctx,p.id).filter(r => {
        const item = exclusionState(ctx,r);
        return item.status === "Awaiting HOD" && item.request?.by !== ctx.uid;
      }).length,0);
      count("exams", "GPA exclusions awaiting review", awaiting);
    }
    count(
      "exams",
      "Result drafts",
      all("result").filter(
        (r) => !last("publishResult", r.id) && !last("withdrawResult", r.id),
      ).length,
    );
    count(
      "diary",
      "Lesson plans awaiting review",
      all("topic").filter((e) => !last("planReview", e.id)).length,
    );
    count(
      "leave",
      "Leave cancellations",
      all("leave").filter((e) => {
        const request = last("cancel", e.id);
        return request && e.by !== a.account.id && !last("cancelDecision", request.id) &&
          !last("cancelled", e.id) && last("leaveDecision", e.id)?.v.decision !== "Reject";
      }).length,
    );
    count(
      "leave",
      "Leave requests",
      all("leave").filter(
        (e) => !last("leaveDecision", e.id) && !last("cancelled", e.id),
      ).length,
    );
    count(
      "workload",
      "Substitutions awaiting approval",
      all("cover").filter(
        (e) =>
          !last("coverDecision", e.id) &&
          last("accept", e.id)?.v.decision !== "Reject",
      ).length,
    );
    const { totals } = deliverySummary(state, now);
    count("parents", "Deliveries needing review", totals.review);
    count("parents", "Awaiting sandbox receipts", totals.awaiting);
    count("parents", "Delivery retries scheduled", totals.retries);
    count("parents", "Overdue delivery checks", totals.overdue);
  }
  if (faculty) {
    let waiting = 0, reviews = 0;
    for (const k of catalog) {
      if (k.o.closed) continue;
      for (const event of all("assignment", k.o.id)) {
        if (event.v.release && time(event.v.release) > now) continue;
        for (const row of coursework(ctx, k, event).rows) {
          if (row.status === "Awaiting evaluation") waiting++;
          else if (row.receipt && row.status !== "Evaluated") reviews++;
        }
      }
    }
    count("learning", "Assignment evaluations due", waiting);
    count("learning", "Assignment IA and feedback reviews", reviews);
    count(
      "workload",
      "Cover invitations",
      all("cover").filter(
        (e) =>
          e.v.sub === self &&
          !last("coverDecision", e.id) &&
          !last("accept", e.id),
      ).length,
    );
    count(
      "exams",
      "Upcoming invigilation",
      all("exam").filter(
        (e) =>
          e.v.staff === self &&
          last("publishExam", e.id) &&
          !last("cancelExam", e.id) &&
          time(e.v.end) > now,
      ).length,
    );
  }
  if (student) {
    let soon = 0,
      materials = 0,
      exams = 0;
    for (const k of catalog) {
      const { o } = k;
      const seat = o.seats.find((p) => p.student === self);
      if (!seat || o.closed) continue;
      for (const e of all("assignment", o.id)) {
        const team = assignmentTeams(ctx, k, e)[0];
        if (
          !team ||
          (e.v.release && time(e.v.release) > now) ||
          all("submission", e.id).some((r) => r.v.team === team[0])
        )
          continue;
        const left = time(e.v.due) - now;
        if (left > 0 && left <= 2 * 86400000) soon++;
      }
      for (const e of all("material", o.id)) {
        const at = e.v.release ? time(e.v.release) : e.at;
        if (
          at <= now &&
          at > now - 7 * 86400000 &&
          (!e.v.lab || seat.lab === e.v.lab) &&
          !last("archive", e.v.series || e.id)
        )
          materials++;
      }
      exams += all("exam", o.id).filter(
        (e) =>
          last("publishExam", e.id) &&
          !last("cancelExam", e.id) &&
          e.v.seats.split(",").includes(self) &&
          time(e.v.end) > now,
      ).length;
    }
    count("learning", "Assignments due within 48 hours", soon);
    count("learning", "New material versions this week", materials);
    count("exams", "Upcoming exams", exams);
  }
}
