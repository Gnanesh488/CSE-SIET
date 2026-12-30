import {
  type Context,
  field,
  pick,
  files,
  reason,
  choice,
  amount,
  time,
} from "./core";
import { stamp } from "@/shared/campus";
import { requireThat as check } from "../records/register";
import { transcript } from "./transcript";
const required = { ...files, optional: false };
export function careers(x: Context) {
  const {
    student,
    self,
    manager,
    hod,
    form,
    all,
    last,
    row,
    add,
    now,
    today,
    name,
    students,
  } = x;
  const coordinator = x.role === "coordinator";
  const people = students.filter((p) => manager || p.id === self);
  const scores = new Map(people.map((p) => [p.id, transcript(x, p.id)]));
  x.screen.tips.push(
    "Academic eligibility uses published attempts. Missing results block a required academic check. A placement coordinator can review submitted profiles. Applications and offers are never sent to employers here.",
  );
  if (student) {
    const prior = last("profile", self);
    form(
      "profile",
      "Save placement profile",
      [
        field("skills", "Technical skills", "textarea", prior?.v.skills),
        field("interests", "Preferred roles", "text", prior?.v.interests),
        pick("share", "Allow coordinator access", ["No", "Yes"]),
        { ...files, label: "Resume", optional: !!prior },
      ],
      (v, u) => add("profile", self, v, u.length ? u : prior?.files),
    );
    form(
      "path",
      "Record next steps",
      [
        pick("type", "Path", ["Higher education", "Entrepreneurship"]),
        field("name", "Institution or venture"),
        field("body", "Programme or activity", "textarea"),
        files,
      ],
      (v, u) => add("path", self, v, u),
    );
  }
  for (const p of people) {
    const profile = last("profile", p.id);
    if (profile && (student || (coordinator && profile.v.share === "Yes")))
      row(
        "Placement profiles",
        "Student|Skills|Interests|Sharing",
        [name(p.id), profile.v.skills, profile.v.interests, profile.v.share],
        profile,
      );
    if (coordinator || student)
      for (const e of all("path", p.id))
        row(
          "Progression",
          "Student|Path|Organization|Details",
          [name(p.id), e.v.type, e.v.name, e.v.body],
          e,
        );
  }
  const companies = all("company");
  if (manager) {
    form(
      "company",
      "Add company",
      [field("name", "Company"), field("url", "Website", "url")],
      (v) => {
        check(
          !companies.some(
            (t) => t.v.name.toLowerCase() === v.name.toLowerCase(),
          ),
          "Company already exists.",
        );
        add("company", "CSE", v);
      },
    );
    for (const e of companies)
      row("Companies", "Company|Link", [e.v.name, e.v.url]);
    if (companies.length)
      form(
        "opening",
        "Publish opportunity",
        [
          pick(
            "company",
            "Company",
            companies.map((e) => [e.id, e.v.name]),
          ),
          pick("type", "Type", ["Job", "Internship"]),
          field("role", "Position"),
          field("body", "Description", "textarea"),
          field("semester", "Minimum semester", "number", "3"),
          field("cgpa", "Minimum CGPA · 0 disables", "number", "0"),
          field(
            "backlogs",
            "Maximum backlogs · blank disables",
            "number",
            "",
            true,
          ),
          field("close", "Registration closes IST", "datetime-local"),
          field("drive", "Drive time IST", "datetime-local"),
          field("venue", "Venue or meeting details"),
        ],
        (v) => {
          check(
            time(v.close) > now && v.drive >= v.close,
            "Check registration and drive times.",
          );
          check(
            Number.isInteger(amount(v.semester, 8, 3)) &&
              (!v.backlogs || Number.isInteger(+v.backlogs)),
          );
          amount(v.cgpa, 10);
          add("opening", v.company, v);
        },
      );
  }
  for (const e of all("opening")) {
    const v = e.v,
      label =
        companies.find((t) => t.id === e.ref)!.v.name +
        " · " +
        v.role +
        " · " +
        v.close;
    const eligible = people.filter((p) => {
      const score = scores.get(p.id)!;
      return (
        +p.data.semester >= +v.semester &&
        (!+v.cgpa || (!score.pending && Number(score.cgpa) >= +v.cgpa)) &&
        (!v.backlogs ||
          (!score.pending && score.failures.length <= +v.backlogs))
      );
    });
    const applications = all("application", e.id);
    const mine = applications.find((r) => r.person === self);
    if (student && !eligible.length && !mine) continue;
    row(
      "Opportunities",
      "Employer and deadline|Type|Description|Minimum semester|Minimum CGPA|Backlogs allowed|Drive IST|Venue|Registration",
      [
        label,
        v.type,
        v.body,
        v.semester,
        v.cgpa,
        v.backlogs || "Any",
        v.drive,
        v.venue,
        student
          ? mine
            ? "Registered"
            : now >= time(v.close)
              ? "Closed"
              : "Open"
          : applications.length + " / " + eligible.length,
      ],
    );
    if (coordinator)
      for (const p of eligible)
        row("Eligible students", "Position|Student|Batch|Registered", [
          label,
          name(p.id),
          p.data.batch,
          applications.some((t) => t.person === p.id) ? "Yes" : "No",
        ]);
    if (student && !mine && time(v.close) > now)
      form(
        "applyJob:" + e.id,
        "Register interest",
        [pick("confirm", "Share profile for recruitment", ["Confirm"])],
        (d) => {
          check(
            last("profile", self)?.v.share === "Yes",
            "First save a profile with coordinator access.",
          );
          add("application", e.id, d);
        },
        label,
      );
    for (const r of applications.filter((t) =>
      student ? t.person === self : coordinator,
    )) {
      const group = label + " / " + name(r.person);
      const rounds = all("round", r.id);
      row("Applications", "Position|Student|Registered IST|Latest round", [
        label,
        name(r.person),
        stamp(r.at),
        rounds.at(-1)?.v.outcome ?? "Registered",
      ]);
      if (coordinator)
        form(
          "round:" + r.id,
          "Record recruitment round",
          [
            field("stage", "Round or interview"),
            pick("outcome", "Status", [
              "Scheduled",
              "Shortlisted",
              "Selected",
              "On hold",
              "Rejected",
            ]),
            field("date", "Time in IST", "datetime-local"),
            field("feedback", "Feedback", "textarea"),
          ],
          (d) => add("round", r.id, d),
          group,
        );
      for (const t of rounds)
        row("Recruitment rounds", "Applicant|Round|Time|Outcome|Notes", [
          group,
          t.v.stage,
          t.v.date,
          t.v.outcome,
          t.v.feedback,
        ]);
      if (student && v.type === "Job")
        form(
          "offer:" + r.id,
          "Record job offer",
          [
            field("date", "Offer date", "date"),
            field("details", "Offer details", "textarea"),
            required,
          ],
          (d, u) => add("offer", r.id, d, u),
          group,
        );
      for (const t of all("offer", r.id)) {
        const decision = last("offerReview", t.id);
        row(
          "Job offers",
          "Applicant|Date|Details|Verification",
          [group, t.v.date, t.v.details, decision?.v.decision ?? "Pending"],
          t,
        );
        if (coordinator && !decision && t.by !== x.uid)
          form(
            "offerReview:" + t.id,
            "Review offer · " + t.v.date,
            [choice, reason],
            (d) => add("offerReview", t.id, d),
            group,
          );
      }
    }
  }
  const internships = all("internship");
  if (student)
    form(
      "internship",
      "Register internship",
      [
        field("org", "Organization"),
        field("role", "Role"),
        field("start", "From", "date"),
        field("end", "Through", "date"),
        required,
      ],
      (v, u) => {
        check(v.start <= v.end, "Check duration.");
        check(
          !internships.some(
            (e) =>
              e.person === self &&
              last("internDecision", e.id)?.v.decision !== "Reject" &&
              v.start <= e.v.end &&
              v.end >= e.v.start,
          ),
          "Internship dates overlap.",
        );
        add("internship", self, v, u);
      },
    );
  for (const e of internships.filter((e) =>
    student ? e.person === self : manager,
  )) {
    const v = e.v,
      group = name(e.person) + " / " + v.org + " · " + v.start,
      review = last("internDecision", e.id),
      evaluation = last("internEvaluation", e.id);
    row(
      "Internships",
      "Student and organization|Role|Start|End|Days|Decision|Reason",
      [
        group,
        v.role,
        v.start,
        v.end,
        (Date.parse(v.end) - Date.parse(v.start)) / 86400000 + 1,
        review?.v.decision ?? "Pending",
        review?.v.reason ?? "—",
      ],
      e,
    );
    if (manager && !review && x.uid !== e.by)
      form(
        "internDecision:" + e.id,
        "Review internship",
        [choice, reason],
        (d) => add("internDecision", e.id, d),
        group,
      );
    if (review?.v.decision !== "Approve") continue;
    if (student && !evaluation)
      form(
        "internWork:" + e.id,
        "Submit internship update",
        [
          pick("kind", "Type", ["Progress", "Certificate"]),
          field("notes", "Work completed", "textarea"),
          files,
        ],
        (d, u) => {
          check(
            d.kind !== "Certificate" || (today >= v.end && u.length),
            "Attach the certificate after the end date.",
          );
          add("internWork", e.id, d, u);
        },
        group,
      );
    const work = all("internWork", e.id);
    for (const t of work)
      row(
        "Internship evidence",
        "Internship|When|Type|Details",
        [group, stamp(t.at), t.v.kind, t.v.notes],
        t,
      );
    if (
      manager &&
      !evaluation &&
      work.some((t) => t.v.kind === "Certificate") &&
      e.by !== x.uid
    )
      form(
        "internEvaluation:" + e.id,
        "Evaluate internship",
        [
          field("score", "Score out of 100", "number"),
          field("feedback", "Feedback", "textarea"),
        ],
        (d) => {
          amount(d.score, 100);
          add("internEvaluation", e.id, d);
        },
        group,
      );
    if (evaluation)
      row("Internship evaluations", "Internship|Score|Feedback", [
        group,
        evaluation.v.score,
        evaluation.v.feedback,
      ]);
  }
  if (manager) {
    const allPeople = x.people.filter(
      (p) => p.kind === "student" && !p.archived && +p.data.semester >= 3,
    );
    for (const [batch, ps] of Map.groupBy(allPeople, (p) => p.data.batch)) {
      const members = new Set(ps.map((p) => p.id));
      const offers = all("offer").filter(
        (t) =>
          members.has(t.person) &&
          last("offerReview", t.id)?.v.decision === "Approve",
      );
      const placed = new Set(offers.map((t) => t.person));
      row(
        "Batch outcomes",
        "Batch|Students|Placed|Verified offers|Approved internships|Higher education|Entrepreneurs",
        [
          batch,
          members.size,
          placed.size,
          offers.length,
          internships.filter(
            (t) =>
              members.has(t.person) &&
              last("internDecision", t.id)?.v.decision === "Approve",
          ).length,
          ...["Higher education", "Entrepreneurship"].map(
            (path) =>
              ps.filter((p) => all("path", p.id).some((t) => t.v.type === path))
                .length,
          ),
        ],
      );
    }
  }
  if (hod)
    x.screen.tips.push(
      "Job offer letters and resumes are restricted to students and authorized placement coordinators.",
    );
}
