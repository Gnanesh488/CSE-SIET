import { grievanceScope } from "@/shared/responsibilities";
import {
  type Context,
  type Event,
  field,
  pick,
  files,
  hash,
  lines,
  choice,
  reason,
} from "./core";
import { stamp } from "@/shared/campus";
import { requireThat as check } from "../records/register";
import { current, CSE } from "../auth/policy";
const priority = pick("priority", "Priority", ["Normal", "High", "Urgent"]);
const rating = pick("rating", "Rating", ["1", "2", "3", "4", "5"]);
const code = field("token", "Private tracking code", "password");
const categories = ["Academic", "Facilities", "Conduct", "Other"];
const details = [
  pick("category", "Category", categories),
  priority,
  field("description", "Description", "textarea"),
];
const days: Record<string, number> = { Normal: 7, High: 3, Urgent: 1 };
function anonymize(e: Event) {
  e.person = "";
  e.by = "";
  return e;
}
export function route(x: Context, e: Event) {
  const actions = x.all("response", e.id),
    last = actions.at(-1);
  const opened = x.last("reopenDecision", e.id);
  const reset =
    opened?.v.decision === "Approve" &&
    (!last ||
      (opened.at >= last.at &&
        x.events.indexOf(opened) > x.events.indexOf(last)))
      ? opened
      : undefined;
  const urgency = last?.v.priority ?? e.v.priority;
  const deadline = (reset?.at ?? e.at) + days[urgency] * 86400000;
  const status = reset ? "Reopened" : (last?.v.status ?? "Received");
  const escalated =
    status === "Escalated" || (status !== "Resolved" && x.now >= deadline);
  const pool = x.state.accounts
    .filter((a) => a.id !== e.by && a.identifier !== e.v.conflict)
    .flatMap((a) =>
      current(a, x.now).filter((g) => g.department?.id === CSE.id),
    );
  const reviewer =
    pool.find(
      (g) =>
        g.role === "coordinator" &&
        g.scope ===
          (escalated
            ? "grievances:escalate"
            : "grievances:" + e.v.category.toLowerCase()),
    ) ??
    pool.find((g) => g.role === "hod") ??
    pool.find(
      (g) => g.role === "coordinator" && g.scope === "grievances:escalate",
    );
  return {
    status,
    urgency,
    deadline,
    escalated,
    assigned: reviewer?.id === x.a.active.id,
    reviewer,
  };
}
export function track(x: Context, token: string) {
  const e = x.all("case").find((t) => t.v.digest === hash(token));
  check(e && token.length >= 32, "Tracking code unavailable.");
  const r = route(x, e);
  x.row("Private tracking result", "Reference|Category|Status|Due IST", [
    e.id,
    e.v.category,
    r.status,
    stamp(r.deadline),
  ]);
  for (const t of x.all("response", e.id))
    x.row("Replies", "When|Status|Response", [
      stamp(t.at),
      t.v.status,
      t.v.reply,
    ]);
  for (const t of x.all("reopenDecision", e.id))
    x.row("Reopening", "Decision|Reason", [t.v.decision, t.v.reason]);
  return e;
}
export function grievances(x: Context) {
  const { screen, form, add, row, all, last, uid, student, manager } = x;
  screen.tips.push(
    "Anonymous cases have no account link. Save your private code before submitting. Omit identifying details. Anonymous attachments are disabled. Deadlines use 1, 3 or 7 calendar days by priority.",
  );
  const conflict = field(
    "conflict",
    "Exclude staff login ID if involved",
    "text",
    "",
    true,
  );
  function checkReviewer(e: Event) {
    check(
      route(x, e).reviewer,
      "No independent handler is available. Assign an authorized grievance coordinator.",
    );
  }
  form(
    "identified",
    "File confidential grievance",
    [...details, conflict, files],
    (v, u) =>
      checkReviewer(
        add("case", "CSE", { ...v, conflict: v.conflict.toUpperCase() }, u),
      ),
  );
  const handler = current(x.a.account, x.now).some(
    (g) =>
      g.department?.id === CSE.id &&
      (g.role === "hod" || (g.role === "coordinator" && grievanceScope(g.scope))),
  );
  if (!handler)
    form(
      "anonymous",
      "File anonymously",
      [
        field("token", "Save this tracking code now", "secret"),
        ...details,
        conflict,
      ],
      (v) => {
        const { token, ...body } = v;
        check(
          /^[a-f0-9]{64}$/.test(token) &&
            !all("case").some((t) => t.v.digest === hash(token)),
          "Generate a new private tracking code.",
        );
        checkReviewer(
          anonymize(
            add("case", "CSE", {
              ...body,
              conflict: v.conflict.toUpperCase(),
              digest: hash(token),
            }),
          ),
        );
      },
    );
  form("track", "Track anonymous case", [code], () => {});
  form(
    "anonymousReply",
    "Rate or request reopening anonymously",
    [code, pick("action", "Action", ["Rate", "Reopen"]), rating, reason],
    (v) => {
      const e = track(x, v.token);
      check(
        route(x, e).status === "Resolved",
        "Only resolved cases can be rated or reopened.",
      );
      check(
        !last("reopen", e.id) ||
          last("reopenDecision", e.id)?.v.request === last("reopen", e.id)?.id,
        "Request already pending.",
      );
      anonymize(
        add(v.action === "Rate" ? "satisfaction" : "reopen", e.id, {
          rating: v.rating,
          reason: v.reason,
        }),
      );
    },
  );
  for (const e of all("case")) {
    const mine = e.by === uid,
      r = route(x, e);
    if (!mine && !r.assigned) continue;
    const label = e.v.category + " · " + e.id.slice(0, 8);
    row(
      "Grievances",
      "Reference|Category|Submitted by|Priority|Status|Due IST|Routing|Description",
      [
        e.id,
        e.v.category,
        !e.by ? "Anonymous" : mine ? "You" : x.name(e.person),
        r.urgency,
        r.status,
        stamp(r.deadline),
        !r.reviewer
          ? "Unassigned"
          : r.escalated
            ? "Escalated"
            : r.deadline - x.now < 86400000 && r.status !== "Resolved"
              ? "Due within 24 h"
              : "Assigned",
        e.v.description,
      ],
      e,
    );
    for (const t of all("response", e.id))
      row("Case history", "Reference|When|Status|Response", [
        label,
        stamp(t.at),
        t.v.status,
        t.v.reply,
      ]);
    if (r.assigned && r.status !== "Resolved")
      form(
        "respond:" + e.id,
        "Respond to case",
        [
          priority,
          pick("status", "Status", ["In review", "Escalated", "Resolved"]),
          field("reply", "Response or resolution", "textarea"),
        ],
        (v) => add("response", e.id, v),
        label,
      );
    const request = last("reopen", e.id);
    const pending =
      request &&
      !all("reopenDecision", e.id).some((t) => t.v.request === request.id);
    if (mine && r.status === "Resolved" && !pending) {
      form(
        "reopen:" + e.id,
        "Request reopening",
        [reason],
        (v) => add("reopen", e.id, v),
        label,
      );
      form(
        "rate:" + e.id,
        "Rate resolution",
        [rating],
        (v) => add("satisfaction", e.id, v),
        label,
      );
    }
    if (pending && r.assigned)
      form(
        "reopenDecision:" + e.id,
        "Review reopening",
        [choice, reason],
        (v) => add("reopenDecision", e.id, { ...v, request: request.id }),
        label,
      );
    if (request)
      row("Reopening requests", "Case|Reason|Status|Response", [
        label,
        request.v.reason,
        pending ? "Pending" : (last("reopenDecision", e.id)?.v.decision ?? "—"),
        pending ? "—" : (last("reopenDecision", e.id)?.v.reason ?? "—"),
      ]);
    if (last("satisfaction", e.id))
      row("Satisfaction", "Case|Rating", [
        label,
        last("satisfaction", e.id)!.v.rating,
      ]);
  }
  const canReview = manager && (x.hod || x.a.active.scope === "grievances:surveys");
  if (canReview || student)
    screen.tips.push(
      "Rate each survey item from 1 (lowest) to 5 (highest). Submit once. Only averages are shown after closing, with at least five responses.",
    );
  if (canReview)
    form(
      "survey",
      "Open feedback survey",
      [
        pick("type", "Survey type", ["Department", "Faculty", "Course end"]),
        field("question", "Questions · one per line, up to 12", "textarea"),
        pick(
          "course",
          "Course for faculty or course-end feedback",
          x.catalog.map((k) => [k.o.id, k.label]),
          true,
        ),
        field("until", "Closes on", "date"),
      ],
      (v) => {
        check(
          v.until >= x.today &&
            (v.type === "Department" ? !v.course : !!v.course),
          "Check the closing date and audience.",
        );
        const questions = lines(v.question);
        const unique = new Set(questions.map((q) => q.replace(/\s+/g, " ").toLowerCase()));
        check(
          questions.length > 0 && questions.length <= 12 &&
          questions.every((q) => q.length <= 360) && unique.size === questions.length,
          "Use 1–12 distinct questions, each up to 360 characters.",
        );
        add("survey", "CSE", { ...v, question: questions[0], items: questions.join("\n") });
      },
    );
  for (const e of all("survey")) {
    const scope = e.v.course
      ? x.catalog.find((k) => k.o.id === e.v.course)
      : undefined;
    // Keep historical forms and their first aggregate under the original keys.
    const questions = e.v.items ? lines(e.v.items) : [e.v.question];
    const items = questions.map((question, i) => ({
      question,
      key: i ? "rating" + (i + 1) : "rating",
      aggregate: i ? e.id + "." + (i + 1) : e.id,
    }));
    if (student && (!e.v.course || scope?.roster.some((p) => p.id === x.self)) && x.today <= e.v.until) {
      const key = hash([e.id, uid]);
      if (!x.state.campus?.participation?.[e.id]?.includes(key))
        form(
          "vote:" + e.id,
          items.length === 1 ? e.v.question : e.v.question + " · " + items.length + " questions",
          items.map(({ key, question }, i) => ({
            ...rating, key, label: items.length === 1 ? "Rating" : (i + 1) + ". " + question,
          })),
          (v) => {
            const store = x.state.campus!;
            const voters = ((store.participation ??= {})[e.id] ??= []);
            voters.push(key);
            voters.sort();
            for (const item of items) {
              const total = ((store.ratings ??= {})[item.aggregate] ??= { count: 0, sum: 0 });
              total.count++;
              total.sum += Number(v[item.key]);
            }
            anonymize(add("vote", e.id, {}));
          },
          e.v.type + " · " + (scope?.label ?? "CSE"),
        );
    }
    if (!canReview) continue;
    for (const { aggregate, question } of items) {
      const votes = x.state.campus?.ratings?.[aggregate];
      row("Survey reports", "Survey|Course|Question|Closes|Mean rating", [
        e.v.type,
        scope?.label ?? (e.v.course ? "Unavailable course" : "Department"),
        question,
        e.v.until,
        x.today <= e.v.until
          ? "Open"
          : !votes || votes.count < 5
            ? "Withheld below 5 responses"
            : (votes.sum / votes.count).toFixed(2),
      ]);
    }
  }
}
