import {
  type Context,
  type Event,
  choice,
  field,
  files,
  multi,
  pick,
  reason,
  time,
} from "./core";
import { current, CSE } from "../auth/policy";
import { requireThat as check } from "../records/register";
import { dayType, approved } from "@/shared/academics";
import { addDays } from "@/shared/timetable";
import { stamp } from "@/shared/campus";
const title = field("title", "Title"),
  body = field("body", "Details", "textarea"),
  due = field("due", "Due date", "date"),
  priority = pick("priority", "Priority", ["Normal", "High", "Urgent"]);
const roles = ["faculty", "hod", "office", "lab", "mentor", "coordinator"];
export const delegated = (x: Context, scope: string) =>
  x.hod ||
  (["coordinator", "office"].includes(x.role) && x.a.active.scope === scope);
export function accounts(x: Context, valid = roles) {
  return x.state.accounts.filter((a) =>
    current(a, x.now).some(
      (g) => g.department?.id === CSE.id && valid.includes(g.role),
    ),
  );
}
export const staffList = (x: Context, valid = roles): [string, string][] =>
  accounts(x, valid).map((a) => [a.id, a.identifier + " · " + a.name]);
export const user = (x: Context, id: string) =>
  x.state.accounts.find((a) => a.id === id)?.name ?? "Former member";
const join = (x: Context, ids: string) =>
  ids
    .split(",")
    .filter(Boolean)
    .map((id) => user(x, id))
    .join(", ") || "—";
export const meetingAccess = (x: Context, e: Event) =>
  x.hod || e.by === x.uid || e.v.invites.split(",").includes(x.uid);
export function meetings(x: Context) {
  const { form, add, all, row, last, now, uid } = x;
  const staff = staffList(x);
  if (delegated(x, "meetings:manage") && staff.length)
    form(
      "scheduleMeeting",
      "Schedule meeting",
      [
        title,
        field("agenda", "Agenda", "textarea"),
        field("start", "Start IST", "datetime-local"),
        field("end", "End IST", "datetime-local"),
        field("venue", "Venue or meeting link"),
        multi("invites", "Invite staff", staff),
        pick("secretary", "Minutes recorder", staff),
        files,
      ],
      (v, u) => {
        check(
          time(v.start) > now && v.end > v.start,
          "Choose a future meeting and valid end time.",
        );
        const invites = [
          ...new Set([...v.invites.split(","), v.secretary, uid]),
        ];
        check(
          !all("departmentMeeting").some(
            (e) =>
              e.v.start < v.end &&
              v.start < e.v.end &&
              (v.venue.toLowerCase() === e.v.venue.toLowerCase() ||
                invites.some((id) => e.v.invites.split(",").includes(id))),
          ),
          "A participant or venue is already booked.",
        );
        add(
          "departmentMeeting",
          "CSE",
          { ...v, invites: invites.join(",") },
          u,
        );
      },
    );
  for (const e of all("departmentMeeting")) {
    if (!meetingAccess(x, e)) continue;
    const v = e.v,
      group = v.title + " · " + v.start,
      minutes = all("minutes", e.id).at(-1),
      decision = minutes && last("minutesReview", minutes.id);
    const recorder = uid === v.secretary || x.hod;
    row(
      "Meeting invitations",
      "Meeting|Until|Place|Agenda|Recorder|Invited|Status",
      [
        group,
        v.end,
        v.venue,
        v.agenda,
        user(x, v.secretary),
        join(x, v.invites),
        decision?.v.decision ??
          (minutes
            ? "In review"
            : time(v.start) > now
              ? "Scheduled"
              : "Minutes due"),
      ],
      e,
    );
    if (
      time(v.start) <= now &&
      recorder &&
      (!minutes || decision?.v.decision === "Reject")
    ) {
      const options: [string, string][] = v.invites
        .split(",")
        .map((id) => [id, user(x, id)]);
      form(
        "minutes:" + e.id,
        "Record attendance and minutes",
        [
          multi("present", "Present", options),
          field("notes", "Minutes", "textarea"),
          files,
        ],
        (d, u) => add("minutes", e.id, d, u),
        group,
      );
    }
    for (const m of all("minutes", e.id)) {
      const review = last("minutesReview", m.id);
      if (recorder || review?.v.decision === "Approve")
        row(
          "Minutes register",
          "Meeting|Recorded by|Present|Absent|Minutes|Decision|Review notes",
          [
            group,
            user(x, m.by),
            join(x, m.v.present),
            join(
              x,
              v.invites
                .split(",")
                .filter((id) => !m.v.present.split(",").includes(id))
                .join(","),
            ),
            m.v.notes,
            review?.v.decision ?? "Pending",
            review?.v.reason ?? "",
          ],
          m,
        );
      if (!review && x.hod)
        form(
          "minutesReview:" + m.id,
          "Review minutes",
          [choice, reason],
          (d) => add("minutesReview", m.id, d),
          group,
        );
    }
    for (const t of all("deptTask", e.id))
      row("Meeting actions", "Meeting|Action|Due|Owner|Status", [
        group,
        t.v.title,
        t.v.due,
        user(x, owner(x, t)),
        taskStatus(x, t),
      ]);
  }
  x.screen.tips.push(
    "The recorder enters attendance and minutes after the meeting begins. The HOD links action items in Department tasks.",
  );
}
export const owner = (x: Context, t: Event) =>
  x.last("reassignTask", t.id)?.v.owner ?? t.v.owner;
export function taskStatus(x: Context, t: Event) {
  const step = x.events.findLast(
    (e) =>
      e.ref === t.id &&
      ["workUpdate", "reassignTask", "workReview"].includes(e.kind),
  );
  if (step?.kind === "workReview")
    return step.v.decision === "Approve" ? "Completed" : "Changes requested";
  return step?.v.status ?? "Assigned";
}
export function tasks(x: Context) {
  const { form, add, row, all, last, today, uid, hod } = x,
    staff = staffList(x);
  const approvedMeetings = all("departmentMeeting").filter((e) => {
    const m = last("minutes", e.id);
    return m && last("minutesReview", m.id)?.v.decision === "Approve";
  });
  if (hod && staff.length)
    form(
      "assignTask",
      "Assign department work",
      [
        title,
        body,
        multi("owners", "Assign to", staff),
        priority,
        due,
        pick("repeat", "Repeat", ["Once", "Weekly", "Monthly"]),
        field("count", "Occurrences including first", "number", "1"),
        pick(
          "meeting",
          "Approved meeting action",
          approvedMeetings.map((e) => [e.id, e.v.title + " · " + e.v.start]),
          true,
        ),
      ],
      (v) => {
        const n = +v.count,
          ids = v.owners.split(",");
        check(
          v.due >= today &&
            Number.isInteger(n) &&
            n >= 1 &&
            n <= 52 &&
            n * ids.length <= 250 &&
            (v.repeat !== "Once" || n === 1),
          "Check the deadline and count. Create at most 250 tasks at a time.",
        );
        for (let i = 0; i < n; i++) {
          let date = addDays(v.due, i * 7);
          if (v.repeat === "Monthly") {
            const d = new Date(v.due);
            d.setUTCMonth(d.getUTCMonth() + i + 1, 0);
            d.setUTCDate(Math.min(d.getUTCDate(), Number(v.due.slice(-2))));
            date = d.toISOString().slice(0, 10);
          }
          for (const id of ids)
            add("deptTask", v.meeting || "CSE", {
              title: v.title,
              body: v.body,
              priority: v.priority,
              due: date,
              repeat: v.repeat,
              owner: id,
            });
        }
      },
    );
  let pending = 0,
    done = 0,
    late = 0;
  for (const e of all("deptTask")) {
    const person = owner(x, e),
      mine = uid === person;
    if (!hod && !mine) continue;
    const v = e.v,
      status = taskStatus(x, e),
      closed = status === "Completed",
      overdue = !closed && v.due < today;
    if (closed) done++;
    else pending++;
    if (overdue) late++;
    const group = v.title + " · " + v.due + " · " + user(x, person);
    row(
      "Work register",
      "Task|Details|Owner|Priority|Due|Repeat|Status|Deadline",
      [
        v.title,
        v.body,
        user(x, person),
        v.priority,
        v.due,
        v.repeat,
        status,
        overdue ? "Overdue" : "—",
      ],
    );
    for (const t of x.events.filter(
      (t) =>
        t.ref === e.id &&
        ["workReview", "workUpdate", "reassignTask"].includes(t.kind),
    ))
      row(
        "Task history",
        "Task|Time IST|By|Change|Details",
        [
          group,
          stamp(t.at),
          user(x, t.by),
          t.v.status || t.v.decision || "Reassigned to " + user(x, t.v.owner),
          t.v.reason || t.v.body,
        ],
        t,
      );
    if (closed) continue;
    if (mine && status !== "Submitted")
      form(
        "workUpdate:" + e.id,
        "Report progress",
        [
          pick("status", "Status", ["In progress", "Blocked", "Submitted"]),
          body,
          files,
        ],
        (v, u) => add("workUpdate", e.id, v, u),
        group,
      );
    if (hod && status === "Submitted")
      form(
        "workReview:" + e.id,
        "Review completion",
        [choice, reason],
        (v) => add("workReview", e.id, v),
        group,
      );
    const replacements = staff.filter(([id]) => id !== person);
    if (hod && replacements.length && status !== "Submitted")
      form(
        "reassignTask:" + e.id,
        "Reassign task",
        [pick("owner", "New owner", replacements), reason],
        (v) => add("reassignTask", e.id, v),
        group,
      );
  }
  row("Task progress", "Scope|Pending|Overdue|Completed", [
    hod ? "Department" : "My tasks",
    pending,
    late,
    done,
  ]);
}
export function visibleNotice(x: Context, e: Event) {
  return (
    e.v.audience.split(",").includes(x.uid) &&
    (e.v.role === "Everyone" || e.v.role === x.role) &&
    time(e.v.start) <= x.now
  );
}
export function notices(x: Context) {
  const { form, add, row, all, now, uid } = x;
  if (delegated(x, "notices:publish"))
    form(
      "publishCircular",
      "Publish or schedule circular",
      [
        title,
        body,
        pick("source", "Source", ["Department", "Institution relay"]),
        field(
          "reference",
          "Institution reference for relays",
          "text",
          "",
          true,
        ),
        pick("role", "Audience", ["Everyone", ...roles, "student"]),
        pick(
          "semester",
          "Student semester",
          ["3", "4", "5", "6", "7", "8"],
          true,
        ),
        field("section", "Student section", "text", "", true),
        priority,
        field(
          "start",
          "Release IST · blank for now",
          "datetime-local",
          "",
          true,
        ),
        field("end", "Expiry IST", "datetime-local"),
        pick("ack", "Acknowledgement", ["Mandatory", "Optional"]),
        files,
      ],
      (v, u) => {
        const start = v.start || stamp(now).replace(" ", "T");
        check(
          time(start) >= now - 60000 && time(v.end) > now && v.end > start,
          "Check release and expiry.",
        );
        check(
          v.source === "Department" || v.reference,
          "Enter the institution reference.",
        );
        check(
          v.role === "student" || (!v.semester && !v.section),
          "Select students for a semester or section filter.",
        );
        const audience = accounts(
          x,
          v.role === "Everyone" ? [...roles, "student"] : [v.role],
        )
          .filter((a) => {
            if (
              v.role !== "student" &&
              current(a, now).some(
                (g) => g.department?.id === CSE.id && roles.includes(g.role),
              )
            )
              return true;
            return x.students.some(
              (p) =>
                p.owner === a.id &&
                (!v.semester || p.data.semester === v.semester) &&
                (!v.section ||
                  p.data.section.toUpperCase() === v.section.toUpperCase()),
            );
          })
          .map((a) => a.id);
        check(audience.length, "No active recipients match this selection.");
        add(
          "circular",
          "CSE",
          {
            ...v,
            start,
            audience: audience.join(","),
            number:
              "CSE/CIR/" +
              x.today.slice(0, 4) +
              "/" +
              String(all("circular").length + 1).padStart(4, "0"),
          },
          u,
        );
      },
    );
  for (const e of all("circular")) {
    const v = e.v,
      mine = visibleNotice(x, e),
      publisher = x.hod || (e.by === uid && delegated(x, "notices:publish")),
      expired = time(v.end) <= now;
    if (!mine && !publisher) continue;
    const ack = all("readCircular", e.id),
      read = ack.some((t) => t.by === uid);
    row(
      expired
        ? "Circular archive"
        : v.priority === "Urgent"
          ? "Urgent circulars"
          : "Circulars",
      "Number|Title|Message|Source|Audience|Release IST|Expires IST|Read status",
      [
        v.number,
        v.title,
        v.body,
        v.source + " " + v.reference,
        [v.role, v.semester, v.section].filter(Boolean).join(" · "),
        v.start,
        v.end,
        !mine
          ? "Publisher"
          : read
            ? "Acknowledged"
            : expired
              ? "Expired"
              : v.ack,
      ],
      e,
    );
    if (mine && !read && !expired)
      form(
        "readCircular:" + e.id,
        "Acknowledge " + v.number,
        [pick("confirm", "I have read this circular", ["Confirm"])],
        (d) => add("readCircular", e.id, d),
        v.title,
      );
    if (publisher)
      for (const id of v.audience.split(",")) {
        const r = ack.find((t) => t.by === id);
        row(
          "In-app distribution",
          "Number|Recipient|Status|Acknowledgement|Read IST",
          [
            v.number,
            user(x, id),
            r
              ? "Read"
              : expired
                ? "Expired"
                : time(v.start) > now
                  ? "Scheduled"
                  : "Published",
            v.ack,
            r ? stamp(r.at) : "—",
          ],
        );
      }
  }
  x.screen.tips.push(
    "Distribution is in-app. Institution relays reach CSE recipients only. The recipient list is fixed at scheduling.",
  );
}
export function calendarEntries(x: Context) {
  const rows: { when: string; title: string; kind: string }[] = [];
  const add = (when: string, title: string, kind: string) =>
    rows.push({ when, title, kind });
  for (const e of x.all("academicDate")) add(e.v.date, e.v.title, e.v.kind);
  for (const e of x.all("event")) add(e.v.date, e.v.title, e.v.type);
  if (!x.student)
    for (const e of x.all("departmentMeeting"))
      if (meetingAccess(x, e)) add(e.v.start, e.v.title, "Meeting");
  for (const k of x.catalog) {
    if (!x.hod && !x.student && !x.faculty) continue;
    for (const e of x.all("exam", k.o.id))
      if (
        x.last("publishExam", e.id) &&
        !x.last("cancelExam", e.id) &&
        (!x.student || e.v.seats.split(",").includes(x.self))
      )
        add(e.v.start, k.label, e.v.type + " exam");
    for (const e of x.all("assignment", k.o.id))
      if (
        (!e.v.release || time(e.v.release) <= x.now) &&
        (!x.student ||
          JSON.parse(e.v.teams).some((team: string[]) =>
            team.includes(x.self),
          )) &&
        (!x.faculty || e.by === x.uid)
      )
        add(e.v.due, e.v.title + " · " + k.label, "Assignment");
  }
  return rows.sort((a, b) => a.when.localeCompare(b.when));
}
export function calendar(x: Context) {
  const { form, row, add, anchor, state } = x,
    entries = state.academics?.entries ?? [];
  if (delegated(x, "calendar:manage"))
    form(
      "academicDate",
      "Add calendar entry",
      [
        title,
        pick("kind", "Entry", [
          "Academic deadline",
          "Milestone",
          "Internal exam",
          "University exam",
          "Department event",
        ]),
        field("date", "Date and time IST", "datetime-local"),
      ],
      (v) => add("academicDate", "CSE", v),
    );
  const years = entries.filter(
    (e) => e.kind === "year" && e.status === "approved",
  );
  for (const e of years) {
    const v = e.data;
    row(
      "Academic years",
      "Year|Version|From|To|Working days|Holidays|Extra days",
      [
        e.code,
        e.version,
        v.start,
        v.end,
        v.week,
        v.holidays || "—",
        v.extra || "—",
      ],
    );
    if (approved(entries, "year", e.code, anchor)?.id !== e.id) continue;
    const start = anchor.slice(0, 8) + "01";
    for (let d = start; d.slice(0, 7) === start.slice(0, 7); d = addDays(d, 1))
      if (d >= v.start && d <= v.end)
        row("Month schedule", "Date|Year|Day type|Details", [
          d,
          e.code,
          dayType(v, d),
          [...v.holidays.split("\n"), ...v.extra.split("\n")]
            .find((l) => l.startsWith(d))
            ?.slice(10) ?? "",
        ]);
  }
  for (const e of calendarEntries(x))
    row(
      e.when.slice(0, 10) < x.today
        ? "Calendar history"
        : "Upcoming deadlines and events",
      "When IST|Type|Title",
      [e.when, e.kind, e.title],
    );
  x.screen.tips.push(
    "Choose a report date for the working month. Update holidays and working days through Academic years and HOD approval. Published exams, coursework, club events and your meetings appear automatically.",
  );
}
