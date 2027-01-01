import {
  type Context,
  field,
  pick,
  pair,
  files,
  choice,
  reason,
  amount,
  time,
} from "./core";
import { requireThat as check } from "../records/register";
import { stamp } from "@/shared/campus";
import { projectMarks, projectScore, reviewScores } from "./project-marks";
import { similarity } from "./learning";
import { changeAssessment } from "../assessments/service";
const link = field("link", "Repository or demo URL", "url", "", true);
const title = field("title", "Project title");
export function projects(x: Context) {
  const {
    manager,
    hod,
    student,
    faculty,
    form,
    row,
    all,
    last,
    add,
    uid,
    self,
    state,
    now,
    name,
  } = x;
  x.screen.tips.push(
    "Use the USNs of enrolled teammates. A guide approves after every member accepts. Text overlap helps reviewers compare proposals and does not determine grades.",
  );
  if (hod || faculty) x.screen.tips.push(
    "Reviews have equal weight after scaling. A guide can transfer marks only when every team member has an empty, editable Project entry. Resolve discrepancies through Internal assessment.",
  );
  if (student)
    for (const k of x.catalog.filter((k) => !k.o.closed)) {
      form(
        "project:" + k.o.id,
        "Propose a project",
        [
          pick("type", "Type", ["Mini", "Major"]),
          title,
          field("domain", "Domain"),
          field("abstract", "Proposal", "textarea"),
          field("members", "Other USNs, comma separated", "text", "", true),
          files,
        ],
        (v, u) => {
          const members = [
            self,
            ...(v.members
              ? v.members.split(",").map((t) => {
                  const p = x.students.find(
                    (p) => p.data.identifier === t.trim().toUpperCase(),
                  );
                  check(
                    p && p.owner && k.o.seats.some((s) => s.student === p.id),
                    "Every member must have a linked account and be enrolled.",
                  );
                  return p.id;
                })
              : []),
          ];
          check(
            members.length === new Set(members).size,
            "Duplicate team member.",
          );
          add("project", k.o.id, { ...v, members: members.join(",") }, u);
        },
        k.label,
      );
    }
  for (const e of all("project")) {
    const v = e.v,
      team = v.members.split(","),
      mine = student && team.includes(self),
      leader = mine && e.by === uid;
    const o = x.offers.find((t) => t.id === e.ref);
    if (!o) continue;
    const subject = state.courses?.subjects.find(
      (s) => s.id === o.subject,
    )?.data;
    const group = v.title + " · " + e.id.slice(0, 8),
      allocation = last("guide", e.id),
      guide = faculty && allocation?.v.guide === self;
    const reviews = all("review", e.id),
      panel = faculty && reviews.some((t) => t.v.panel === self);
    const approval = last("proposalDecision", e.id),
      final = last("projectApproval", e.id);
    if (!manager && !mine && !guide && !panel) continue;
    const replies = all("joinTeam", e.id);
    const declined = replies.some((t) => t.v.decision === "Decline");
    const ready = team.every(
      (p) =>
        p === e.person ||
        replies.some((t) => t.person === p && t.v.decision === "Accept"),
    );
    const active = approval?.v.decision === "Approve";
    row(
      "Project register",
      "Project|Course|Type|Domain|Team|Proposal|Guide|Stage|Decision notes",
      [
        group,
        subject?.code ?? "",
        v.type,
        v.domain,
        team.map(name).join(", "),
        v.abstract,
        allocation ? name(allocation.v.guide) : "Pending",
        final
          ? "Completed"
          : declined
            ? "Declined"
            : !ready
              ? "Invitations pending"
              : (approval?.v.decision ?? "Awaiting approval"),
        approval?.v.reason ?? "",
      ],
      e,
    );
    if (declined || approval?.v.decision === "Reject") continue;
    if (mine && !leader && !replies.some((t) => t.person === self))
      form(
        "joinTeam:" + e.id,
        "Answer invitation",
        [pick("decision", "Decision", ["Accept", "Decline"])],
        (d) => add("joinTeam", e.id, d),
        group,
      );
    if (!ready) continue;
    if (manager && !approval && x.staff.length)
      form(
        "guide:" + e.id,
        "Assign guide",
        [
          pick(
            "guide",
            "Project guide",
            x.staff.filter((p) => p.owner).map(pair),
          ),
          reason,
        ],
        (d) => add("guide", e.id, d),
        group,
      );
    if (guide && !approval && e.by !== uid)
      form(
        "proposalDecision:" + e.id,
        "Decide proposal",
        [choice, reason],
        (d) => {
          if (d.decision === "Approve") {
            check(
              !o.closed &&
                team.every(
                  (id) =>
                    o.seats.some((t) => t.student === id) &&
                    x.students.some((p) => p.id === id),
                ),
              "Check membership and enrolment.",
            );
            check(
              !all("project", o.id).some(
                (p) =>
                  p.v.type === v.type &&
                  last("proposalDecision", p.id)?.v.decision === "Approve" &&
                  p.v.members.split(",").some((id) => team.includes(id)),
              ),
              "A student already has an approved project of this type.",
            );
          }
          add("proposalDecision", e.id, d);
        },
        group,
      );
    if (guide || manager) {
      const scores = all("project")
        .filter((t) => t.id !== e.id)
        .map((t) => similarity(v.abstract, t.v.abstract));
      row("Proposal comparison", "Project|Highest vocabulary overlap", [
        group,
        scores.length ? Math.max(...scores) + "%" : "No other proposal",
      ]);
    }
    if (!active) continue;
    if (guide && !final) {
      form(
        "milestone:" + e.id,
        "Set milestone",
        [field("task", "Deliverable"), field("due", "Target", "date")],
        (d) => {
          check(d.due >= x.today);
          add("milestone", e.id, d);
        },
        group,
      );
      form(
        "guideNote:" + e.id,
        "Give guide feedback",
        [field("body", "Shared feedback", "textarea")],
        (d) => add("guideNote", e.id, d),
        group,
      );
    }
    for (const m of all("milestone", e.id))
      row("Milestones", "Project|Deliverable|Due|Status", [
        group,
        m.v.task,
        m.v.due,
        last("milestoneUpdate", m.id)?.v.status ?? "Pending",
      ]);
    if (mine && !final)
      form(
        "progress:" + e.id,
        "Submit work",
        [
          pick("kind", "Type", [
            "Progress",
            "Report",
            "Presentation",
            "Source repository",
            "Demo",
          ]),
          pick(
            "milestone",
            "Milestone",
            all("milestone", e.id).map((t) => [t.id, t.v.task]),
            true,
          ),
          field("body", "Update", "textarea"),
          link,
          files,
        ],
        (d, u) => {
          if (
            ["Report", "Presentation", "Source repository", "Demo"].includes(
              d.kind,
            )
          )
            check(u.length || d.link, "Attach a file or link.");
          add("progress", e.id, d, u);
          if (d.milestone)
            add("milestoneUpdate", d.milestone, { status: "Submitted" });
        },
        group,
      );
    for (const t of [...all("progress", e.id), ...all("guideNote", e.id)])
      row(
        "Project history",
        "Project|Date|Type|Update|Link",
        [
          group,
          stamp(t.at),
          t.v.kind ?? "Guide feedback",
          t.v.body,
          t.v.link ?? "",
        ],
        t,
      );
    if (manager && !final)
      form(
        "review:" + e.id,
        "Schedule panel review",
        [
          field("date", "Review time IST", "datetime-local"),
          pick(
            "panel",
            "Review faculty",
            x.staff
              .filter((p) => p.owner && p.id !== allocation?.v.guide)
              .map(pair),
          ),
          field("rubric", "Evaluation rubric", "textarea"),
          field("max", "Maximum", "number"),
        ],
        (d) => {
          check(time(d.date) > now, "Choose a future time.");
          amount(d.max, 9999, 1);
          add("review", e.id, d);
        },
        group,
      );
    for (const t of reviews) {
      const mark = last("reviewMark", t.id);
      row("Panel reviews", "Project|Time|Reviewer|Rubric|Score|Feedback", [
        group,
        t.v.date,
        name(t.v.panel),
        t.v.rubric,
        mark ? mark.v.score + "/" + t.v.max : "Pending",
        mark?.v.body ?? "",
      ]);
      if (
        faculty &&
        t.v.panel === self &&
        !mark &&
        time(t.v.date) <= now &&
        !final
      )
        form(
          "reviewMark:" + t.id,
          "Publish review · " + t.v.date,
          [
            field("score", "Score", "number"),
            field("body", "Review feedback", "textarea"),
          ],
          (d) => {
            amount(d.score, +t.v.max);
            add("reviewMark", t.id, d);
          },
          group,
        );
    }
    const scores = hod && !final && reviewScores(x, e);
    if (scores) {
      const components =
        x.catalog
          .find((k) => k.o.id === o.id)
          ?.c?.components.filter(
            (c) => c.kind === "Project" && c.stage === "Open",
          ) ?? [];
      form(
        "projectApproval:" + e.id,
        "Approve final score · " + projectScore(scores, "100") + "%",
        [
          pick(
            "index",
            "Project IA component if applicable",
            components.map((c) => [String(c.index), c.name + " · " + projectScore(scores, c.max) + "/" + c.max]),
            !components.length,
          ),
          reason,
        ],
        (d) => {
          const max =
            components.find((t) => String(t.index) === d.index)?.max ?? "100";
          add("projectApproval", e.id, {
            ...d,
            score: projectScore(scores, max),
            max,
          });
        },
        group,
      );
    }
    if (final) {
      const link = projectMarks(x, e, final),
        exhibition = last("exhibition", e.id);
      row("Completed repository", "Project|Final score|IA|Exhibition|Venue", [
        group,
        final.v.score + "/" + final.v.max,
        !final.v.index ? "Standalone" : link?.status ?? "Linked",
        exhibition?.v.date ?? "",
        exhibition?.v.venue ?? "",
      ]);
      if (manager)
        form(
          "exhibition:" + e.id,
          "Schedule exhibition",
          [field("date", "Date", "date"), field("venue", "Venue")],
          (d) => {
            check(d.date >= x.today);
            add("exhibition", e.id, d);
          },
          group,
        );
      if (link) {
        for (const item of link.rows) {
          row("Project IA reconciliation", "Project|Student|Component|Approved mark|Maximum|Current IA|Stage|Status", [
            group, name(item.id), link.component.name, final.v.score, final.v.max,
            item.current, link.component.stage, item.status,
          ]);
        }
      } else if (final.v.index && (guide || hod)) {
        row("Project IA exceptions", "Project|Status", [
          group, "Check teaching allocation, enrolment and Project component",
        ]);
      }
      if (guide && link?.ready) {
        const {course: c, component: t} = link;
        form(
          "projectSync:" + e.id,
          "Submit verified marks to IA · " + final.v.score + "/" + final.v.max + " · " + team.length + " students",
          [reason],
          (d) => {
            changeAssessment(
              state,
              x.a,
              {
                action: "submit",
                course: c.id,
                base: c.base,
                index: t.index,
                verified: true,
                reason: d.reason,
                entries: Object.fromEntries(
                  team.map((id) => [
                    id,
                    { value: final.v.score, attempt: "Regular" },
                  ]),
                ),
              },
              now,
            );
            add("projectSync", e.id, { ...d, approval: final.id, index: final.v.index, score: final.v.score });
          },
          group,
        );
      }
    }
  }
}
