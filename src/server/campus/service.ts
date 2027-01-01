import { meetings, notices, calendar, tasks } from "./operations";
import { inventory } from "./inventory";
import { budget } from "./budget";
import { documents } from "./documents";
import { mentoring } from "./mentoring";
import { grievances } from "./grievances";
import { projects } from "./projects";
import { careers } from "./careers";
import { activities } from "./activities";
import { context, hash, inputs } from "./core";
import { exams } from "./exams";
import { workload, leave, validateCalendar } from "./staff";
import { learning, diary } from "./learning";
import { parents, enqueue } from "./parents";
import { allowed, type Area, type Upload } from "@/shared/campus";
import { requireThat as check, type Actor } from "../records/register";
import type { State } from "../auth/policy";
import { localDay } from "../academics/catalogue";
import { activeGrant } from "../auth/policy";
import { outcomes } from "./outcomes";
import { accreditation } from "./accreditation";
import { development, audits } from "./audits";
const builders = {
  outcomes,
  nba: accreditation,
  naac: accreditation,
  development,
  audits,
  meetings,
  notices,
  calendar,
  tasks,
  inventory,
  budget,
  documents,
  mentoring,
  grievances,
  projects,
  careers,
  activities,
  exams,
  workload,
  learning,
  diary,
  leave,
  parents,
};
export function build(
  state: State,
  a: Actor,
  now: number,
  area: Area,
  date = localDay(now),
) {
  check(
    allowed(a.active).includes(area) &&
      activeGrant(a.account, a.active, now),
  );
  check(
    /^20\d\d-\d\d-\d\d$/.test(date) &&
      Number.isFinite(Date.parse(date)) &&
      new Date(date).toISOString().slice(0, 10) === date,
    "Choose a valid date.",
  );
  const x = context(state, a, now, area, date);
  if (x.manager || x.me || x.role === "office" || x.role === "lab")
    builders[area](x);
  x.screen.version = hash([
    a.active.id,
    a.account.id,
    x.screen,
    state.campus?.events.length,
    state.courses?.revision,
    ((area === "learning" && x.faculty) || (area === "projects" && (x.faculty || x.hod))) ? x.catalog.map((k) => k.c?.base) : undefined,
    x.today,
  ]);
  return x;
}
export function update(
  state: State,
  a: Actor,
  now: number,
  b: Record<string, unknown>,
  uploads: Upload[] = [],
) {
  const area = b.area as Area,
    key = b.key;
  check(
    activeGrant(a.account, a.active, now) && allowed(a.active).includes(area) &&
      typeof b.date === "string" &&
      typeof b.command === "string" &&
      typeof key === "string" &&
      /^[a-zA-Z0-9_-]{16,80}$/.test(key),
  );
  const anonymous =
    (area==="outcomes"&&b.command.startsWith("privateRating:")) || area === "grievances" &&
    (["anonymous", "anonymousReply"].includes(b.command) ||
      b.command.startsWith("vote:"));
  const id = anonymous
      ? hash(["private", key])
      : hash([a.account.id, a.active.id, key]),
    signature = hash([b, uploads]),
    seen = state.campus?.receipts[id];
  if (seen) {
    check(seen === signature, "This request key is already used.");
    return;
  }
  const x = build(state, a, now, area, b.date);
  const command = x.commands.get(b.command),
    form = x.screen.forms.find((f) => f.id === b.command);
  check(
    command && form && b.version === x.screen.version,
    "The page changed or this action expired. Refresh and review before submitting.",
  );
  check(b.command !== "track");
  const v = inputs(form.fields, b.values, uploads);
  if ("reason" in v)
    check(v.reason.length >= 3, "Give a reason or verification reference.");
  command(v, uploads);
  if (["workload", "leave", "exams"].includes(area)) validateCalendar(state);
  check(state.campus);
  state.campus.receipts[id] = signature;
  state.audit.push({
    at: now,
    actor: anonymous ? "anonymous" : a.account.identifier,
    role: anonymous ? undefined : a.active.role,
    department: a.active.department!.id,
    action: area + "." + b.command.split(":")[0],
    subject: state.campus.events.at(-1)!.id,
    reason: "Department workflow recorded",
  });
  enqueue(state, now);
  check(
    Buffer.byteLength(JSON.stringify(state)) < 200 * 1024 * 1024,
    "Local data capacity reached. Contact the operator.",
  );
}
