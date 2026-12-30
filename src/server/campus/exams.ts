import {
  type Context,
  type Course,
  type Event,
  field,
  pick,
  files,
  reason,
  choice,
  amount,
  lines,
  pair,
  time,
} from "./core";
import { requireThat as check } from "../records/register";
import { stamp } from "@/shared/campus";
import { results, ticks, isScore } from "@/shared/assessments";
import type { Fields } from "@/shared/records";

import { earnedGpa, standardGpa } from "@/shared/academics";
import { currentResult, recordsFor, progress, exclusionState, selectedThrough, creditPoints, semesterOf } from "./transcript";
export { currentResult, gpa } from "./transcript";

export function grade(d: Fields, bands: string, ia: string, see: string) {
  check(
    isScore(see) &&
      ticks(see) <= ticks(d.see) &&
      isScore(ia) &&
      ticks(ia) <= ticks(d.ia),
    "Check the SEE and IA ranges.",
  );
  const sum = ticks(ia) + ticks(see),
    max = ticks(d.ia) + ticks(d.see);
  check(max > 0n);
  const scale = lines(bands).map((s) => s.split(",").map((v) => v.trim()));
  const band = scale.find(([pct]) => sum * 1000000n >= max * ticks(pct));
  check(band);
  const pass =
    band[3] === "pass" &&
    ticks(ia) >= ticks(d.iaMin) &&
    ticks(see) >= ticks(d.seeMin) &&
    sum >= ticks(d.minimum);
  return {
    grade: pass || band[3] === "fail" ? band[1] : scale.at(-1)![1],
    points: pass ? band[2] : "0",
    outcome: pass ? "Pass" : "Fail",
  };
}
function academicProgress(x: Context, student: string) {
  const { manager, hod, row, form, add, name } = x;
  const records = recordsFor(x, student);
  for (const r of records) {
    const selected = selectedThrough(r, Infinity);
    const failures = x.events.filter(e => e.kind === "result" && e.v.student === student &&
      e.v.outcome === "Fail" && r.offers.includes(e.ref) && x.last("publishResult", e.id));
    if (failures.length) row("Backlog history",
      "Course|Student|Failed attempts|Current status",
      [[r.code, r.label, "S" + r.term].join(" · "), name(student), failures.length,
        selected?.v.outcome === "Pass" ? "Cleared" : "Active"]);
    const counts = selected && !(r.rules.gpaPolicy === earnedGpa && selected.v.outcome === "Fail");
    row("CGPA calculation details",
      "Student|Scheme|Subject|Subject semester|Attempt semester|Attempt|Result|Points|CGPA credits|Credit points",
      [name(student),r.label,r.code,r.term,selected ? semesterOf(r,selected) : "—",
        selected?.v.attempt ?? "—",selected?.v.outcome ?? (r.excluded ? "Approved exclusion" : "Incomplete"),
        selected?.v.points ?? "—",counts ? selected.v.credits : "0",counts ? creditPoints(selected.v) : "0"]);
    if (r.rules.incomplete !== "Approved exclusion") continue;
    const { ref, request, review, revoked, status, allowed, snapshot } = exclusionState(x, r);
    const label = [name(student), r.label, "S" + r.term, r.code].join(" · ");
    if (request) {
      row("GPA exclusions", "Student|Scheme|Semester|Subject|Decision|Updated IST",
        [name(student), r.label, r.term, r.code, status, stamp((revoked ?? review ?? request).at)]);
      if (manager) for (const original of x.all("excludeGpa", ref)) {
        const decision = x.last("reviewGpa", original.id), cancellation = x.last("revokeGpa", original.id);
        row("Exclusion review log", "Record|Requested IST|Request|Decision|Review|Revocation",
          [label,stamp(original.at),original.v.reason,decision?.v.decision ?? "—",
            decision?.v.reason ?? "—",cancellation?.v.reason ?? "—"]);
      }
    }
    if (!manager || !allowed) continue;
    if (status === "Approved") {
      if (hod) form("revokeGpa:" + ref, "Revoke GPA exclusion", [reason],
        v => add("revokeGpa", request!.id, v), label);
    } else if (status === "Awaiting HOD") {
      if (hod && x.uid !== request!.by) form("reviewGpa:" + ref, "Review GPA exclusion",
        [choice, reason], v => add("reviewGpa", request!.id, v), label);
    } else if (!hod) {
      form("excludeGpa:" + ref, "Request GPA exclusion", [reason], v =>
        add("excludeGpa", ref, { ...v, snapshot, student, scheme:r.scheme, code:r.code, term:String(r.term) }), label);
    }
  }
  for (const r of progress(records)) {
    row("Academic progress",
      "Student|Scheme|Semester|SGPA|CGPA|Active backlogs|SGPA credits|CGPA credits|Missing|Excluded subjects|Method",
      [name(student), r.label, r.term, r.sgpa, r.cgpa, r.failures.join(", ") || "—",
        r.semesterCredits, r.cumulativeCredits, r.missing.length, r.excluded.join(", ") || "—",
        r.rules.gpaPolicy ?? standardGpa]);
  }
}

function schedule(x: Context, k: Course) {
  const {
      manager,
      form,
      all,
      add,
      last,
      row,
      self,
      name,
      student,
      staff,
      now,
      lessons,
    } = x,
    { o, label, roster } = k;
  if (manager && staff.length && roster.length && !o.closed)
    form(
      "schedule:" + o.id,
      "Plan examination",
      [
        pick("type", "Exam", ["Internal", "University", "Supplementary"]),
        field("start", "Start in IST", "datetime-local"),
        field("end", "End in IST", "datetime-local"),
        field("room", "Room"),
        field("capacity", "Seats", "number"),
        pick("staff", "Invigilator", staff.map(pair)),
        { ...files, label: "Restricted paper" },
      ],
      (v, u) => {
        check(
          time(v.start) >= now &&
            v.start < v.end &&
            v.start.slice(0, 10) === v.end.slice(0, 10),
          "Choose a future exam with increasing times on the same day.",
        );
        check(
          Number.isInteger(+v.capacity) && +v.capacity >= roster.length,
          "Insufficient seats.",
        );
        add(
          "exam",
          o.id,
          { ...v, seats: roster.map((p) => p.id).join(",") },
          u,
        );
      },
      label,
    );
  for (const e of all("exam", o.id)) {
    const v = e.v,
      pub = last("publishExam", e.id),
      seat = v.seats.split(","),
      mine = seat.indexOf(self);
    const cancelled = last("cancelExam", e.id);
    if (cancelled) {
      if (manager || (pub && (!student || mine >= 0)))
        row("Cancelled exams", "Course|Exam|Time|Room", [
          label,
          v.type,
          v.start,
          v.room,
        ]);
      continue;
    }
    if (x.hod && !last("examAttendance", e.id))
      form(
        "cancelExam:" + e.id,
        "Cancel " + v.type + " · " + v.start,
        [reason],
        (d) => add("cancelExam", e.id, d),
        label,
      );
    if (!manager && (!pub || (student && mine < 0))) continue;
    row(
      "Examination timetable",
      "Course|Exam|Start IST|End|Room|Invigilator|Status|Your seat",
      [
        label,
        v.type,
        v.start,
        v.end.slice(-5),
        v.room,
        student ? "Assigned" : name(v.staff),
        pub ? "Published" : "Draft",
        mine >= 0 ? mine + 1 : "—",
      ],
      manager ? e : undefined,
    );
    if (manager && !pub)
      form(
        "publishExam:" + e.id,
        "Publish " + v.type + " · " + v.start,
        [reason],
        (d) => {
          check(
            time(v.start) >= now &&
              staff.some(
                (p) =>
                  p.id === v.staff && p.data.joined <= v.start.slice(0, 10),
              ) &&
              roster.map((p) => p.id).join(",") === v.seats,
            "Schedule or roster changed. Prepare a new draft.",
          );
          const conflict = (from: string, to: string) =>
            v.start < to && from < v.end;
          for (const t of all("exam"))
            if (
              last("publishExam", t.id) &&
              !last("cancelExam", t.id) &&
              conflict(t.v.start, t.v.end)
            )
              check(
                t.v.room.toLowerCase() !== v.room.toLowerCase() &&
                  t.v.staff !== v.staff &&
                  !t.v.seats.split(",").some((i) => seat.includes(i)),
                "Exam conflict for room, students or invigilator.",
              );
          for (const l of lessons())
            if (conflict(l.date + "T" + l.start, l.date + "T" + l.end)) {
              const other = x.offers.find((r) => r.id === l.offer);
              check(
                l.teacher !== v.staff &&
                  l.room.toLowerCase() !== v.room.toLowerCase() &&
                  !other?.seats.some(
                    (s) =>
                      seat.includes(s.student) && (!l.lab || s.lab === l.lab),
                  ),
                "Conflict with a published class.",
              );
            }
          check(
            !all("leave", v.staff).some(
              (l) =>
                last("leaveDecision", l.id)?.v.decision === "Approve" &&
                !last("cancelled", l.id) &&
                l.v.start <= v.start.slice(0, 10) &&
                l.v.end >= v.start.slice(0, 10),
            ),
            "Invigilator on leave.",
          );
          add("publishExam", e.id, d);
        },
        label,
      );
  }
}
export function exams(x: Context) {
  const {
    catalog,
    manager,
    hod,
    faculty,
    student,
    self,
    row,
    all,
    add,
    last,
    form,
    now,
    name,
    screen,
  } = x;
  screen.tips.push(
    "Results and credit averages use the linked synthetic scheme. Only published attempts count. Use the approved source for every result.",
  );
  const learners = new Set<string>();
  if (manager || student) screen.tips.push(
    "Averages cover recorded enrolments in each scheme. A missing grade blocks the average unless the scheme permits an exclusion and the HOD approves it. An exclusion earns no credit and cannot clear a backlog.",
  );
  const stats = new Map<string, { n: number; pass: number; pending: number }>();
  for (const k of catalog) {
    const { o, s, label, c, roster, rules } = k;
    schedule(x, k);
    const marks = c ? results(c) : [];
    const history = new Map<string, Event[]>();
    for (const e of all("result", o.id)) {
      const list = history.get(e.v.student) ?? [];
      list.push(e);
      history.set(e.v.student, list);
    }
    const attempts = new Map(k.enrollments.map(({ student }) => {
      const list = history.get(student) ?? [];
      const published = list.filter((e) => last("publishResult", e.id));
      const current = currentResult(published, rules.repeat);
      return [student, { list, published, current }] as const;
    }));
    for (const p of roster) {
      const ia = marks.find((m) => m.id === p.id),
        att = x.attendance(o.id, p.id);
      const complete = ia?.stage === "Published" && ia.result;
      const eligible =
        complete && ia.result?.eligible && att.status === "Meets threshold";
      const { list, published, current } = attempts.get(p.id)!;
      if (manager || student || faculty) {
        // A teacher sees only the offering they teach. Managers and students
        // receive the combined subject history from academicProgress.
        if (faculty && published.some((e) => e.v.outcome === "Fail"))
          row(
            "Backlog history",
            "Course|Student|Failed attempts|Current status",
            [
              label,
              name(p.id),
              published.filter((e) => e.v.outcome === "Fail").length,
              current?.v.outcome === "Pass" ? "Cleared" : "Active",
            ],
          );
        if (
          current &&
          ia?.stage === "Published" &&
          current.v.ia !== ia.result?.score
        )
          row(
            "Reconciliation required",
            "Course|Student|Original IA|Current IA|Action",
            [
              label,
              name(p.id),
              current.v.ia,
              ia.result?.score ?? "—",
              "Review the verified result source before revaluation",
            ],
          );
        row(
          "Eligibility and results",
          "Subject|Student|Attendance|IA|Eligibility|SEE|Grade|Status",
          [
            label,
            name(p.id),
            att.percent,
            ia?.result?.score ?? "—",
            !c
              ? "See IA register"
              : eligible
                ? "Eligible"
                : !complete || !att.count
                  ? "Pending"
                  : "Review",
            current?.v.see ?? "—",
            current?.v.grade ?? "—",
            current?.v.outcome ?? "Pending",
          ],
        );
        if (manager || student) learners.add(p.id);
      }
      for (const e of manager ? list : published) {
        if (last("withdrawResult", e.id)) continue;
        const v = e.v,
          pub = last("publishResult", e.id);
        row(
          "Attempt history",
          "Subject|Student|Attempt|IA|SEE|Grade|Points|Outcome|Recognition|Status|Recorded|Attempt semester|Credits",
          [
            label,
            name(p.id),
            v.attempt,
            v.ia,
            v.see,
            v.grade,
            v.points,
            v.outcome,
            v.award,
            pub ? "Published" : "Draft",
            stamp(e.at),
            v.term || s.data.semester,
            v.credits,
          ],
        );
        if (hod && !pub)
          form(
            "publishResult:" + e.id,
            "Publish " + p.data.identifier + " · " + v.attempt + " · " + v.see,
            [reason],
            (d) => {
              check(
                ia?.stage === "Published" && ia.result?.score === v.ia,
                "Published IA changed or is incomplete. Re-enter after review.",
              );
              add("publishResult", e.id, d);
            },
            label,
          );
        if (manager && !pub && !last("withdrawResult", e.id))
          form(
            "withdrawResult:" + e.id,
            "Withdraw draft · " + p.data.identifier,
            [reason],
            (d) => add("withdrawResult", e.id, d),
            label,
          );
      }
    }
    if (manager || faculty) {
      const group = [o.batchLabel, "S" + s.data.semester, s.data.code, o.section].join(" · ");
      const stat = stats.get(group) ?? { n: 0, pass: 0, pending: 0 };
      for (const seat of k.enrollments) {
        const result = attempts.get(seat.student)?.current;
        if (result) {
          stat.n++;
          if (result.v.outcome === "Pass") stat.pass++;
        } else stat.pending++;
      }
      if (k.enrollments.length) stats.set(group, stat);
    }
    if (hod)
      for (const duty of o.duties) {
        const scope = k.enrollments.filter(
          (seat) => !duty.lab || seat.lab === duty.lab,
        );
        const grades = scope
          .map((seat) => attempts.get(seat.student)?.current)
          .filter(Boolean);
        const passed = grades.filter((r) => r?.v.outcome === "Pass").length;
        row(
          "Faculty subject performance",
          "Faculty|Course|Part|Lab|Roster|Published|Pass|Fail|Pass %",
          [
            name(duty.faculty),
            label,
            duty.part,
            duty.lab,
            scope.length,
            grades.length,
            passed,
            grades.length - passed,
            grades.length ? ((passed / grades.length) * 100).toFixed(2) : "—",
          ],
        );
      }
    if (hod && roster.length && c) {
      const prepare = (v: Fields, id: string, see: string) => {
        const p = roster.find((p) => p.data.identifier === id);
        check(p, "Unknown or out-of-scope USN " + id);
        const ia = marks.find((t) => t.id === p.id);
        check(
          ia?.result && ia.stage === "Published",
          "Publish all IA components for " + id + " first.",
        );
        const prior = all("result", o.id).filter(
          (e) => e.v.student === p.id && !last("withdrawResult", e.id),
        );
        check(
          !prior.some((e) => !last("publishResult", e.id)),
          "Resolve the existing draft for " + id + ".",
        );
        check(
          v.attempt === "Regular" ? !prior.length : prior.length,
          "Check the earlier verified attempt for " + id + ".",
        );
        const credits =
          rules.creditBasis === "Approved attempt credits"
            ? v.credits
            : s.data.credits;
        amount(credits, 100);
        check((+credits === 0) === (+s.data.credits === 0),
          "Check whether this course carries credits.");
        const term = rules.gpaPolicy === earnedGpa ? v.term : s.data.semester;
        const previousTerm = prior.at(-1)?.v.term || s.data.semester;
        if (rules.gpaPolicy === earnedGpa) {
          check(+term >= +s.data.semester && +term <= +p.data.semester,
            "The attempt must fall between the subject semester and the student's current semester.");
          check(v.attempt === "Revaluation" ? term === previousTerm : +term >= +previousTerm,
            "Revaluations retain their original semester. New attempts cannot precede the last one.");
          if (v.attempt === "Regular" && !o.seats.find(seat => seat.student === p.id)?.backlog)
            check(term === s.data.semester, "Regular results use the subject semester.");
        }
        add("result", o.id, {
          student: p.id,
          attempt: v.attempt,
          term,
          reason: v.reason,
          award: v.award,
          credits,
          see,
          ia: ia.result.score,
          ...grade(s.data, rules.bands, ia.result.score, see),
        });
      };
      const fields = [
        pick("attempt", "Attempt", ["Regular", "Revaluation", "Supplementary"]),
        ...(rules.gpaPolicy === earnedGpa ? [
          pick("term", "Semester of examination", ["3","4","5","6","7","8"].filter(t => +t >= +s.data.semester)),
        ] : []),
        ...(rules.creditBasis === "Approved attempt credits"
          ? [field("credits", "Verified credits", "number")]
          : []),
        field("award", "University rank or distinction", "text", "", true),
        reason,
      ];
      form(
        "result:" + o.id,
        "Record SEE marks",
        [
          pick(
            "usn",
            "Student",
            roster.map((p) => [p.data.identifier, pair(p)[1]]),
          ),
          field("see", "SEE marks", "number"),
          ...fields,
        ],
        (v) => prepare(v, v.usn, v.see),
        label,
      );
      form(
        "import:" + o.id,
        "Import results",
        [
          field("rows", "USN,SEE per row or load Excel / CSV", "textarea"),
          ...fields,
        ],
        (v) => {
          const rows = lines(v.rows);
          check(
            rows.length > 0 && rows.length <= 250 && !v.award,
            "Use up to 250 rows. Record individual distinctions separately.",
          );
          for (const r of rows) {
            const [id, score, ...more] = r.split(",").map((z) => z.trim());
            check(!more.length && score, "Use USN,SEE rows.");
            prepare(v, id, score);
          }
        },
        label,
      );
    }
  }
  for (const id of learners) academicProgress(x, id);
  for (const [group, t] of stats)
    row(
      "Batch performance",
      "Batch and subject|Published|Pass|Fail|Pending|Pass %",
      [
        group,
        t.n,
        t.pass,
        t.n - t.pass,
        t.pending,
        t.n ? ((100 * t.pass) / t.n).toFixed(2) : "—",
      ],
    );
  for (const e of all("exam")) {
    if (last("cancelExam", e.id)) continue;
    if (
      !last("publishExam", e.id) ||
      (!manager && !(faculty && e.v.staff === self))
    )
      continue;
    const label =
      x.offers.find((o) => o.id === e.ref)?.section +
      " · " +
      e.v.start +
      " · " +
      e.v.room;
    const seats = e.v.seats.split(","),
      reg = last("examAttendance", e.id);
    seats.forEach((id, i) =>
      row("Examination seats", "Exam|Seat|Student|Status", [
        label,
        i + 1,
        name(id),
        reg?.v[id] ?? "Pending",
      ]),
    );
    if (!reg && time(e.v.start) <= now)
      form(
        "examAttendance:" + e.id,
        "Submit exam attendance",
        seats.map((id) => pick(id, name(id), ["Present", "Absent"])),
        (v) => add("examAttendance", e.id, v),
        label,
      );
  }
}
