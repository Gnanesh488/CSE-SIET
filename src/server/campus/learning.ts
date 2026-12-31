import { ticks } from "@/shared/assessments";
import { coursework } from "./coursework";
import {
  type Context,
  type Course,
  type Event,
  field,
  pick,
  files,
  reason,
  amount,
  lines,
  time,
  choice,
} from "./core";
import { requireThat as check } from "../records/register";
import { stamp } from "@/shared/campus";
import { changeAssessment } from "../assessments/service";
import { minutes } from "@/shared/timetable";
import type { Fields } from "@/shared/records";

const release = field(
  "release",
  "Publish at IST · blank for now",
  "datetime-local",
  "",
  true,
);
const title = field("title", "Title");
const body = field("body", "Instructions or content", "textarea");
const link = field("url", "HTTPS resource link", "url", "", true);
const moduleName = field("module", "Module");
const due = field("due", "Deadline in IST", "datetime-local");
const ready = (e: Event, n: number) => !e.v.release || time(e.v.release) <= n;
const types = [
  "Notes",
  "Lecture slides",
  "Video",
  "Reference book",
  "Previous paper",
  "Model paper",
  "Question bank",
  "Lab manual",
  "Experiment",
];
function validateDates(v: Fields, now: number) {
  check(
    time(v.due) > now && (!v.release || v.release < v.due),
    "Deadline must follow publication and the current time.",
  );
}
export function similarity(a: string, b: string) {
  const words = (s: string) =>
    new Set(s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
  const x = words(a),
    y = words(b),
    both = [...x].filter((t) => y.has(t)).length;
  return Math.round((100 * both) / Math.max(1, x.size + y.size - both));
}
export function learning(x: Context) {
  const { catalog, faculty, screen, all, uid } = x;
  screen.tips.push(
    "Times use IST. Submit before the deadline. A new submission keeps the previous version. Text overlap is a review aid and never determines a mark.",
    "For linked work, the current mark follows the IA register. Earlier feedback keeps the score at the time of review.",
  );
  for (const k of catalog) {
    const { o, c, label, s } = k;
    if (!c) continue;
    x.row("Courses", "Course|Syllabus|References|Status", [
      label,
      s.data.syllabus,
      s.data.references,
      o.closed ? "Archived" : "Open",
    ]);
    const labs = faculty ? [...new Set(k.duties.map((d) => d.lab))] : [""];
    const mine = (e: Event) =>
      !faculty || labs.includes("") || labs.includes(e.v.lab);
    const inGroup = (e: Event) =>
      mine(e) &&
      (!x.student ||
        !e.v.lab ||
        o.seats.some((p) => p.student === x.self && p.lab === e.v.lab));
    if (faculty && !o.closed) {
      const groups = pick(
        "lab",
        "Audience",
        labs.map((v) => [v || "*", v || "Whole class"]),
      );
      const library = all("material").filter(
        (e) =>
          e.by === uid ||
          (e.v.share === "Faculty" &&
            catalog.some(
              (z) =>
                z.o.id === e.ref &&
                z.duties.some((d) => !d.lab || d.lab === e.v.lab),
            )),
      );
      const materialFields = [
        groups,
        pick("category", "Type", types),
        moduleName,
        title,
        body,
        link,
        pick("share", "Allow reuse", ["Author", "Faculty"]),
        release,
        files,
      ];
      x.form(
        "material:" + o.id,
        "Publish material",
        materialFields,
        (v, u) =>
          x.add("material", o.id, { ...v, lab: v.lab === "*" ? "" : v.lab }, u),
        label,
      );
      if (library.length)
        x.form(
          "reuse:" + o.id,
          "Reuse material",
          [
            groups,
            pick(
              "source",
              "Source version",
              library.map((e) => [e.id, e.v.title + " · " + stamp(e.at)]),
            ),
            release,
          ],
          (v) => {
            const source = library.find((e) => e.id === v.source)!;
            x.add(
              "material",
              o.id,
              {
                ...source.v,
                source: source.id,
                series: "",
                lab: v.lab === "*" ? "" : v.lab,
                release: v.release,
              },
              source.files,
            );
          },
          label,
        );
      const reusable = all("assignment").filter((e) => e.by === uid);
      const components = c.components.filter(
        (t) =>
          ["Assignment", "Lab record"].includes(t.kind) && t.stage === "Open",
      );
      x.form(
        "assignment:" + o.id,
        "Create assignment",
        [
          groups,
          pick(
            "source",
            "Reuse my assignment instructions",
            reusable.map((e) => [e.id, e.v.title]),
            true,
          ),
          title,
          pick("mode", "Submission", ["Individual", "Group", "Lab record"]),
          field(
            "body",
            "Instructions · optional when reusing",
            "textarea",
            "",
            true,
          ),
          field("rubric", "Evaluation rubric", "textarea"),
          field("max", "Maximum marks", "number"),
          pick(
            "component",
            "Sync verified scores to IA",
            components.map((t) => [String(t.index), t.name + " / " + t.max + " · " + t.kind]),
            true,
          ),
          field(
            "teams",
            "Group USNs separated by commas, one team per line",
            "textarea",
            "",
            true,
          ),
          release,
          due,
          files,
        ],
        (v, u) => {
          validateDates(v, x.now);
          amount(v.max, 9999, 0.0001);
          const src = reusable.find((t) => t.id === v.source);
          const lab = v.lab === "*" ? "" : v.lab;
          const roster = k.roster.filter(
            (p) =>
              !lab || o.seats.some((z) => z.student === p.id && z.lab === lab),
          );
          check(roster.length, "Enrol students first.");
          const teams =
            v.mode === "Group"
              ? lines(v.teams).map((line) =>
                  line.split(",").map((id) => {
                    const p = roster.find(
                      (p) => p.data.identifier === id.trim(),
                    );
                    check(p, "Check every team USN.");
                    return p.id;
                  }),
                )
              : roster.map((p) => [p.id]);
          check(
            teams.flat().length === roster.length &&
              new Set(teams.flat()).size === roster.length,
            "List every student exactly once.",
          );
          if (v.component) {
            const t = components.find((t) => String(t.index) === v.component);
            check(
              t &&
                t.kind === (v.mode === "Lab record" ? "Lab record" : "Assignment") &&
                +v.max === +t.max &&
                roster.every((p) => Object.hasOwn(t.rows, p.id)) &&
                v.due.slice(0, 10) <= t.due,
              "IA type, maximum, roster and deadline must match the open component.",
            );
            check(
              !all("assignment", o.id).some(
                (e) =>
                  e.v.component === v.component &&
                  (!lab || !e.v.lab || lab === e.v.lab),
              ),
              "Component already linked.",
            );
          }
          check(
            v.body || src,
            "Supply instructions or select a previous assignment.",
          );
          x.add(
            "assignment",
            o.id,
            {
              ...v,
              body: v.body || src!.v.body,
              lab,
              teams: JSON.stringify(teams),
            },
            u.length ? u : src?.files,
          );
        },
        label,
      );
      x.form(
        "quiz:" + o.id,
        "Create practice quiz",
        [
          groups,
          title,
          field(
            "questions",
            "One per line · question | option A | option B | A or B",
            "textarea",
          ),
          release,
          due,
        ],
        (v) => {
          validateDates(v, x.now);
          const qs = lines(v.questions);
          check(
            qs.length &&
              qs.length <= 50 &&
              qs.every((s) => {
                const a = s.split("|").map((t) => t.trim());
                return (
                  a.length === 4 &&
                  a.every(Boolean) &&
                  ["A", "B"].includes(a[3])
                );
              }),
            "Use four fields per question, ending in A or B.",
          );
          x.add("quiz", o.id, { ...v, lab: v.lab === "*" ? "" : v.lab });
        },
        label,
      );
    }
    for (const e of all("material", o.id).filter(inGroup)) {
      const v = e.v,
        series = v.series || e.id,
        archived = x.last("archive", series);
      if (x.student && (!ready(e, x.now) || archived)) continue;
      const versions = all("material", o.id).filter(
        (z) =>
          (z.v.series || z.id) === series && (!x.student || ready(z, x.now)),
      );
      const latest = versions.at(-1) === e;
      x.row(
        latest && !archived ? "Study materials" : "Material archive",
        "Course|Module|Type|Title|Content|Link|Published IST|Version",
        [
          label,
          v.module,
          v.category,
          v.title,
          v.body,
          v.url,
          v.release || stamp(e.at),
          versions.indexOf(e) + 1,
        ],
        e,
      );
      if (latest && !archived && faculty && e.by === uid) {
        x.form(
          "version:" + e.id,
          "Revise " + v.title,
          [
            field("body", "New content", "textarea", v.body),
            link,
            release,
            files,
          ],
          (d, u) =>
            x.add(
              "material",
              o.id,
              { ...v, ...d, series },
              u.length ? u : e.files,
            ),
          label,
        );
        x.form(
          "archive:" + e.id,
          "Archive " + v.title,
          [reason],
          (d) => x.add("archive", series, d),
          label,
        );
      }
    }
    for (const e of all("assignment", o.id).filter(inGroup))
      if (!x.student || ready(e, x.now)) assignment(x, k, e);
    for (const e of all("quiz", o.id).filter(inGroup)) {
      if (x.student && !ready(e, x.now)) continue;
      const qs = lines(e.v.questions).map((s) =>
        s.split("|").map((t) => t.trim()),
      );
      const attempts = all("attempt", e.id).filter(
        (r) => !x.student || r.by === uid,
      );
      x.row(
        "Practice quizzes",
        "Course|Quiz|Questions|Deadline|Recorded attempts",
        [label, e.v.title, qs.length, e.v.due, attempts.length],
      );
      if (x.student && !o.closed && time(e.v.due) > x.now)
        x.form(
          "attempt:" + e.id,
          "Take " + e.v.title,
          qs.map(([q, a, b], i) =>
            pick("q" + i, q, [
              ["A", a],
              ["B", b],
            ]),
          ),
          (v) =>
            x.add("attempt", e.id, {
              ...v,
              score: String(qs.filter((q, i) => v["q" + i] === q[3]).length),
            }),
          label,
        );
      for (const a of attempts)
        x.row("Quiz scores", "Course|Quiz|Student|Score|When", [
          label,
          e.v.title,
          x.name(a.person),
          a.v.score + "/" + qs.length,
          stamp(a.at),
        ]);
    }
    if (x.student && !o.closed) {
      x.form(
        "question:" + o.id,
        "Ask a question",
        [
          field("body", "Question", "textarea"),
          pick("privacy", "Visibility", [
            "Class",
            "Private",
            "Course feedback",
          ]),
        ],
        (v) =>
          x.add("question", o.id, {
            ...v,
            lab: o.seats.find((p) => p.student === x.self)?.lab ?? "",
          }),
        label,
      );
    }
    for (const e of all("question", o.id).filter(mine)) {
      const answer = x.last("answer", e.id);
      if (x.student && e.by !== uid && e.v.privacy !== "Class") continue;
      x.row(
        answer?.v.faq === "Yes"
          ? "Frequently asked questions"
          : "Course discussion",
        "Course|Visibility|Question|Reply",
        [label, e.v.privacy, e.v.body, answer?.v.body ?? "Pending"],
      );
      if (faculty && e.v.privacy !== "Course feedback")
        x.form(
          "answer:" + e.id,
          "Reply · " + e.v.body.slice(0, 65),
          [
            field("body", "Reply", "textarea"),
            pick(
              "faq",
              "Highlight as FAQ",
              e.v.privacy === "Class" ? ["No", "Yes"] : ["No"],
            ),
          ],
          (v) => x.add("answer", e.id, v),
          label,
        );
    }
  }
}
function assignment(x: Context, k: Course, e: Event) {
  const { row, form, add, student, faculty, name, now } = x,
    v = e.v,
    { o, label, c } = k;
  const { teams: tasks, rows, open, component, subs, grades } = coursework(x, k, e);
  if (!rows.length) return;
  const group = label + " / " + v.title;
  row(
    "Assignments",
    "Course|Title|Mode|Instructions|Rubric|Max|Deadline IST|Status",
    [
      label,
      v.title,
      v.mode,
      v.body,
      v.rubric,
      v.max,
      v.due,
      !ready(e, now)
        ? "Scheduled"
        : open
          ? time(v.due) - now < 86400000
            ? "Due within 24 h"
            : "Open"
          : "Closed",
    ],
    e,
  );
  for (const team of tasks) {
    const history = subs.filter((s) => s.v.team === team[0]),
      last = history.at(-1);
    if (student && open && !grades.some((g) => team.includes(g.v.student)) &&
        (!last || !team.some((id) => v.component && x.state.assessments?.[o.id]?.components[+v.component]?.rows[id]?.history.length)))
      form(
        "submit:" + e.id,
        last ? "Resubmit work" : "Submit work",
        [field("body", "Your submission", "textarea", "", true), files],
        (d, u) => {
          check(d.body || u.length, "Add text or a file.");
          add("submission", e.id, { ...d, team: team[0], mode: "Online" }, u);
        },
        group,
      );
    if (faculty && !last && !o.closed && ready(e, now))
      form(
        "physical:" + e.id + ":" + team[0],
        "Record physical copy · " + name(team[0]),
        [field("at", "Received at IST", "datetime-local"), reason],
        (d) => {
          check(
            time(d.at) <= now && time(d.at) < time(v.due) &&
              time(d.at) >= Math.max(Math.floor(e.at / 60000) * 60000, v.release ? time(v.release) : 0),
            "Record a receipt from publication up to, but before, the deadline.",
          );
          add("submission", e.id, {
            ...d,
            team: team[0],
            mode: "Physical",
            body: d.reason,
          });
        },
        group,
      );
    for (const s of history)
      row(
        "Submission receipts",
        "Assignment|Team|Submitted|Received|Method|Text|Receipt",
        [
          group,
          student ? "Your team" : team.map(name).join(", "),
          stamp(s.at),
          s.v.at || stamp(s.at),
          s.v.mode,
          s.v.body,
          s.id.slice(0, 10),
        ],
        s,
      );
    if (!student && last?.v.body && last.v.mode === "Online") {
      const matches = tasks
        .map((t) => subs.findLast((s) => s.v.team === t[0]))
        .filter((s) => s && s !== last && s.v.body && s.v.mode === "Online")
        .map((s) => ({
          score: similarity(last.v.body, s!.v.body),
          id: s!.v.team,
        }))
        .sort((a, b) => b.score - a.score);
      if (matches.length)
        row(
          "Text overlap review",
          "Assignment|Student|Closest submission|Shared vocabulary",
          [group, name(team[0]), name(matches[0].id), matches[0].score + "%"],
        );
    }
  }
  const submitted = rows.filter((r) => r.receipt);
  const evaluated = submitted.filter((r) => r.score !== undefined);
  const waiting = submitted.filter((r) => r.status === "Awaiting evaluation");
  const review = submitted.filter((r) =>
    ["IA review needed", "Feedback due", "IA updated"].includes(r.status));
  const missing = rows.length - submitted.length;
  // Round the descriptive mean once, half up, from four-decimal marks.
  const sum = evaluated.reduce((value, r) => value + ticks(r.score!), 0n);
  const divisor = BigInt(evaluated.length) * 100n;
  const cents = divisor ? (sum + divisor / 2n) / divisor : 0n;
  const mean = divisor ? String(cents / 100n) + "." + String(cents % 100n).padStart(2, "0") : "—";
  for (const r of rows) {
    row("Submission register", "Assignment|Student|Submission|Current mark|Status|IA component|IA stage|Receipt", [
      group, name(r.id), r.receipt?.v.mode ?? (open ? "Pending" : "Missing"),
      r.current ?? "—", r.status, component?.name ?? (v.component ? "Restricted" : "—"),
      component?.stage ?? "—", r.receipt?.id.slice(0, 10) ?? "—",
    ]);
    for (const g of grades.filter((g) => g.v.student === r.id))
      row(
        "Marks and feedback",
        "Assignment|Student|Score at review|Feedback|When|Review|Receipt",
        [group, name(r.id), g.v.score + "/" + v.max, g.v.feedback, stamp(g.at),
          g === r.evaluation && r.status === "Evaluated" ? "Current" : "History",
          g.v.receipt?.slice(0, 10) ?? "—"],
        g,
      );
  }
  if (!student)
    row("Assignment performance",
      "Assignment|Expected|Evaluated|Awaiting evaluation|Mean|Submitted|Not submitted|Missing|IA or feedback review",
      [group, rows.length, evaluated.length, waiting.length, mean, submitted.length,
        open ? missing : 0, open ? 0 : missing, review.length]);
  const work = (x.screen.coursework ??= []);
  work.push({
    id: e.id, title: v.title, course: label, due: v.due, max: v.max,
    status: !ready(e, now) ? "Scheduled" : student ? rows[0].status
      : review.length ? "Review needed" : waiting.length ? "Awaiting evaluation"
      : !missing ? "Evaluated" : open ? "Collecting" : "Missing",
    submitted: submitted.length, expected: rows.length, evaluated: evaluated.length,
    waiting: waiting.length, review: review.length, linked: !!v.component, closed: !open,
    ...(student ? { mark: rows[0].current, stage: component?.stage } : {}),
  });
  if (!faculty || !submitted.length || !c || o.closed) return;
  const feedback = field("feedback", "Feedback and review notes", "textarea");
  const returned = { ...files, label: "Evaluated files" };
  const confirm = rows.filter((r) => r.canReview);
  if (confirm.length)
    form(
      "confirmIA:" + e.id,
      "Review feedback against current IA mark",
      [pick("student", "Student and current IA mark",
        confirm.map((r) => [r.id, name(r.id) + " · " + r.score + " / " + v.max])),
        feedback, returned],
      (d, u) => {
        const r = confirm.find((item) => item.id === d.student);
        check(r?.score && r.receipt, "Refresh the IA register.");
        // This action acknowledges an existing IA revision. It cannot write a mark.
        add("evaluation", e.id, { student: r.id, feedback: d.feedback, score: r.score,
          receipt: r.receipt.id, revision: r.revision, feedbackOnly: "yes" }, u);
      },
      group,
    );

  const eligible = rows.filter((r) => r.canGrade);
  if (!eligible.length) return;
  function publish(values: [string, string][], notes: string, uploads: Event["files"]) {
    check(values.length, "Provide at least one score.");
    const entries: Record<string, { value: string; attempt: string }> = {};
    const updates = values.map(([id, score]) => {
      const r = eligible.find((item) => item.id === id);
      check(r?.receipt && !Object.hasOwn(entries, id),
        "Check for duplicate USNs, missing submissions or entries requiring IA review.");
      amount(score, +v.max);
      check(!r.evaluation || Number(r.evaluation.v.score) !== Number(score),
        "Mark is unchanged. Include only changed scores.");
      entries[id] = { value: score, attempt: "Regular" };
      return { student: id, score, feedback: notes, receipt: r.receipt.id,
        revision: component ? String(Number(r.revision) + 1) : "" };
    });
    if (component)
      changeAssessment(x.state, x.a, {
        course: o.id, action: "submit", index: component.index,
        base: k.c!.base, verified: true, entries, reason: "Assignment review " + e.id,
      }, now);
    for (const data of updates) add("evaluation", e.id, data, uploads);
  }
  form(
    "grade:" + e.id,
    "Publish individual evaluation",
    [pick("student", "Student", eligible.map((r) => [r.id, name(r.id)])),
      field("score", "Score", "number"), feedback, returned],
    (d, u) => publish([[d.student, d.score]], d.feedback, u),
    group,
  );
  form(
    "batch:" + e.id,
    "Publish marks in bulk",
    [field("marks", "USN,score on each line", "textarea"), field("feedback", "Feedback", "textarea")],
    (d) => {
      const values = lines(d.marks).map((line): [string, string] => {
        const [usn, score, ...rest] = line.split(",").map((y) => y.trim());
        const id = k.roster.find((p) => p.data.identifier === usn)?.id;
        check(id && score && !rest.length, "Enter one USN and score per line.");
        return [id, score];
      });
      publish(values, d.feedback, []);
    },
    group,
  );
}

// Diary entries stay attached to the original topic across plan revisions.
export function lessonPlan(x: Context, topic: Event) {
  const changes = x.all("revise", topic.id);
  const approved = changes.findLast(
    (t) => x.last("revisionReview", t.id)?.v.decision === "Approve",
  );
  return { changes, plan: approved?.v ?? topic.v };
}

export function diary(x: Context) {
  const {
    catalog,
    row,
    form,
    add,
    all,
    last,
    faculty,
    hod,
    student,
    uid,
    state,
    today,
  } = x;
  for (const { o, label, s, duties } of catalog) {
    row("Syllabus", "Course|Scheme|Syllabus|Outcomes", [
      label,
      s.schemeLabel,
      s.data.syllabus,
      s.data.outcomes,
    ]);
    const lessons = x
      .lessons()
      .filter(
        (l) =>
          l.offer === o.id &&
          l.teacher === x.self &&
          l.date <= today &&
          state.attendance?.records[l.slot]?.history.length,
      );
    if (faculty)
      form(
        "topic:" + o.id,
        "Propose lesson",
        [
          field("module", "Module"),
          title,
          field("co", "Course outcome code"),
          field("hours", "Planned hours", "number"),
          field("due", "Expected completion", "date"),
          pick("part", "Teaching part", [
            ...new Set(duties.map((d) => d.part)),
          ]),
        ],
        (v) => {
          check(
            v.due >= o.start &&
              v.due <= o.end &&
              lines(s.data.outcomes).some(
                (t) => t.split(":")[0].trim() === v.co,
              ),
            "Check the CO code and course dates.",
          );
          amount(v.hours, 500, 0.01);
          add("topic", o.id, v);
        },
        label,
      );
    let planned = 0,
      completed = 0;
    for (const e of all("topic", o.id)) {
      const { changes, plan: v } = lessonPlan(x, e);
      const review = last("planReview", e.id),
        approved = review?.v.decision === "Approve";
      if (
        (student && !approved) ||
        (faculty && !duties.some((d) => d.part === v.part))
      )
        continue;
      if (hod && !review && uid !== e.by)
        form(
          "planReview:" + e.id,
          "Review " + v.title,
          [choice, reason],
          (d) => add("planReview", e.id, d),
          label,
        );
      const entries = all("diary", e.id);
      const hours = entries.reduce((s, r) => s + +r.v.hours, 0);
      if (approved) {
        planned += +v.hours;
        completed += Math.min(hours, +v.hours);
      }
      row(
        "Lesson plan",
        "Course|Module|Topic|CO|Planned h|Taught h|Due|Stage",
        [
          label,
          v.module,
          v.title,
          v.co,
          v.hours,
          hours.toFixed(2),
          v.due,
          !approved
            ? (review?.v.decision ?? "Pending")
            : hours >= +v.hours
              ? "Complete"
              : today > v.due
                ? "Delayed"
                : "In progress",
        ],
      );
      if (!approved) continue;
      if (!student) {
        for (const t of changes) {
          const answer = last("revisionReview", t.id);
          row(
            "Plan revision history",
            "Course|Topic|Revised hours|Revised date|Reason|Decision|Reviewer note",
            [
              label,
              v.title,
              t.v.hours,
              t.v.due,
              t.v.reason,
              answer?.v.decision ?? "Pending",
              answer?.v.reason ?? "—",
            ],
          );
          if (hod && !answer && t.by !== uid)
            form(
              "revisionReview:" + t.id,
              "Review revision · " + v.title,
              [choice, reason],
              (d) => {
                check(
                  d.decision === "Reject" || +t.v.hours >= hours,
                  "Revised hours cannot be lower than hours already taught.",
                );
                add("revisionReview", t.id, d);
              },
              label,
            );
        }
        if (
          faculty &&
          e.by === uid &&
          changes.every((t) => last("revisionReview", t.id))
        )
          form(
            "revise:" + e.id,
            "Revise plan · " + v.title,
            [
              field("hours", "New planned hours", "number", v.hours),
              field("due", "New target date", "date", v.due),
              reason,
            ],
            (d) => {
              check(
                amount(d.hours, 500, 0.01) >= hours &&
                  d.due >= o.start &&
                  d.due <= o.end,
                "Check hours and term dates.",
              );
              add("revise", e.id, { ...v, ...d });
            },
            label,
          );
      }
      const slots = lessons.filter((l) => l.part === v.part);
      if (faculty && slots.length)
        form(
          "diary:" + e.id,
          "Log " + v.title,
          [
            pick(
              "slot",
              "Conducted class",
              slots.map((l) => [
                l.slot,
                l.date + " · " + l.start + " · " + l.kind + " " + l.lab,
              ]),
            ),
            field("hours", "Hours spent", "number"),
            field("notes", "Topics taught", "textarea"),
          ],
          (d) => {
            const l = slots.find((z) => z.slot === d.slot)!;
            const used = all("diary")
              .filter((t) => t.v.slot === d.slot)
              .reduce((s, t) => s + +t.v.hours, 0);
            check(
              used + amount(d.hours, 12, 0.01) <=
                (minutes(l.end) - minutes(l.start)) / 60 + 1e-8,
              "Hours exceed the conducted class.",
            );
            add("diary", e.id, { ...d, date: l.date, kind: l.kind });
          },
          label,
        );
      for (const r of entries)
        row("Daily diary", "Course|Date|Session|Topic|Hours|Coverage", [
          label,
          r.v.date,
          r.v.kind,
          v.title,
          r.v.hours,
          r.v.notes,
        ]);
    }
    row(
      "Syllabus progress",
      "Course|Approved hours|Completed|Remaining|Progress",
      [
        label,
        planned.toFixed(2),
        completed.toFixed(2),
        (planned - completed).toFixed(2),
        planned ? ((100 * completed) / planned).toFixed(1) + "%" : "—",
      ],
    );
  }
}
