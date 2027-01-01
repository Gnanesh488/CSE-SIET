import {
  type Context,
  type Event,
  field,
  pick,
  pair,
  reason,
  hash,
} from "./core";
import { requireThat as check, type Stored } from "../records/register";
import { results } from "@/shared/assessments";
import { stamp } from "@/shared/campus";
import type { State } from "../auth/policy";
import { randomUUID } from "node:crypto";
import { localDay } from "../academics/catalogue";
import { forecast } from "@/shared/attendance";

const channels = ["Email", "SMS", "WhatsApp", "In-app", "Push"];
const topics = [
  "Attendance",
  "Assessments",
  "University results",
  "Leave",
  "Announcements",
];
export function valid(p: Stored, c?: Event) {
  return (
    !!c &&
    c.v.consent === "Granted" &&
    c.v.snapshot === hash([p.contact?.guardian, p.contact?.guardianPhone]) &&
    p.data.status === "active" &&
    !p.archived
  );
}
function eligible(state: State, visit: (student: string, values: Event["v"]) => void) {
  const store = state.campus;
  if (!store) return;
  const events = store.events,
    last = (kind: string, ref: string) =>
      events.findLast((e) => e.kind === kind && e.ref === ref);
  for (const p of state.register?.people ?? []) {
    if (p.kind !== "student" || !(+p.data.semester >= 3)) continue;
    const c = last("consent", p.id);
    if (!c || !valid(p, c)) continue;
    const queue = (topic: string, source: string, body: string, at: number) => {
      if (at < c.at || !c.v.topics.split(",").includes(topic)) return;
      for (const channel of c.v.channels.split(",")) {
        const key = hash([p.id, source, channel]);
        if (channels.includes(channel))
          visit(p.id, { key, body, channel, topic, consent:c.id, language:c.v.language });
      }
    };
    const absent = new Map<string, { at: number; subjects: Set<string> }>();
    for (const o of state.courses?.offers ?? []) {
      if (!o.seats.some((s) => s.student === p.id)) continue;
      const code =
        state.courses!.subjects.find((s) => s.id === o.subject)?.data.code ??
        "Subject";
      const registers = Object.values(state.attendance?.records ?? {}).filter(
        (r) => r.meeting.offer === o.id && r.history.at(-1)?.marks[p.id],
      );
      let total = 0,
        present = 0,
        at = 0;
      for (const r of registers) {
        const h = r.history.at(-1)!,
          m = h.marks[p.id];
        total += m.length;
        present += (h.adjusted?.[p.id] ?? m).split("P").length - 1;
        at = Math.max(at, h.at);
        if (m.includes("A")) {
          const day = r.meeting.date,
            item = absent.get(day) ?? { at: 0, subjects: new Set<string>() };
          item.at = Math.max(item.at, h.at);
          item.subjects.add(code);
          absent.set(day, item);
        }
      }
      if (
        total &&
        forecast(registers[0].meeting, present, total, 0).status === "Shortage"
      )
        queue(
          "Attendance",
          "short:" + o.id + localDay(at),
          code + " · Attendance below threshold. Please review.",
          at,
        );
      for (const t of state.assessments?.[o.id]?.components ?? []) {
        const h = t.rows[p.id]?.history.at(-1);
        if (t.stage === "Published" && h)
          queue(
            "Assessments",
            "ia:" + o.id + ":" + t.index + ":" + t.rows[p.id].history.length,
            code + " · " + t.name + " · " + h.value + " / " + t.max,
            Math.max(h.at, t.events.at(-1)?.at ?? 0),
          );
      }
    }
    for (const [day, r] of absent)
      queue(
        "Attendance",
        "absent:" + day,
        "Absence recorded on " + day + ". Check the daily attendance register.",
        r.at,
      );
    for (const e of events.filter(
      (e) =>
        (e.kind === "result" && e.v.student === p.id) ||
        (e.kind === "leave" && e.ref === p.id) ||
        (e.kind === "notice" && e.ref === p.id),
    )) {
      if (e.kind === "notice") queue("Announcements", e.id, e.v.body, e.at);
      else if (e.kind === "result") {
        const publish = last("publishResult", e.id);
        if (publish)
          queue(
            "University results",
            e.id,
            e.v.attempt +
              " result published · " +
              e.v.grade +
              " · " +
              e.v.outcome,
            publish.at,
          );
      } else {
        const approval = last("leaveDecision", e.id);
        if (approval?.v.decision === "Approve" && !last("cancelled", e.id))
          queue(
            "Leave",
            e.id,
            "Application approved for " + e.v.start + " to " + e.v.end,
            approval.at,
          );
        const cancel = last("cancelled", e.id);
        if (cancel)
          queue(
            "Leave",
            cancel.id,
            "Application cancelled for " + e.v.start + " to " + e.v.end,
            cancel.at,
          );
      }
    }
  }
}
export function enqueue(state: State, now: number, mode = process.env.SIET_NOTICE_MODE ?? "simulate") {
  if (!["simulate","sandbox"].includes(mode)) throw Error("Unknown notice mode.");
  const events = state.campus?.events;
  if (!events) return;
  const queued = new Set(events.filter(e => e.kind === "message").map(e => e.v.key));
  eligible(state, (ref, v) => {
    if (queued.has(v.key)) return;
    queued.add(v.key);
    events.push({ kind:"message", by:"system", person:"", ref,
      at:now, id:randomUUID(), files:[], v:mode === "sandbox" ? {...v,transport:"sandbox"} : v });
  });
}

// Reconstruct eligibility from the latest source rows, including corrections.
// Never fall back to an old consent after a change in preferences or recipient.
export function deliveryIndex(state: State) {
  const live = new Map<string, Event["v"]>();
  eligible(state, (_, v) => live.set(v.key, v));
  const history = new Map<string, { attempts:number; cycle:number; last?:Event; sent:string; receipt:string }>();
  for (const e of state.campus?.events ?? []) {
    if (e.kind !== "delivery" && e.kind !== "retryDelivery") continue;
    const item = history.get(e.ref) ?? { attempts:0, cycle:0, sent:"", receipt:"" };
    if (e.kind === "retryDelivery") item.cycle = 0;
    else {
      item.attempts++;
      item.cycle++;
      if (e.v.status === "Simulated sent" || e.v.status === "Sandbox confirmed") item.sent = e.v.status;
      if (e.v.receipt) item.receipt = e.v.receipt;
    }
    item.last = e;
    history.set(e.ref, item);
  }
  return (message: Event) => {
    const v = live.get(message.v.key);
    const record = history.get(message.id);
    const attempts = record?.attempts ?? 0, cycle = record?.cycle ?? 0;
    const active = v && v.consent === message.v.consent && v.body === message.v.body &&
      v.topic === message.v.topic && v.channel === message.v.channel && v.language === message.v.language;
    const receipt = record?.receipt ?? "";
    const status = record?.sent ? record.sent : !active ? "Suppressed" :
      message.v.transport === "sandbox" ? (cycle ? record!.last!.v.status : "Queued") :
      cycle >= 3 ? "Needs review" : cycle ? "Retry scheduled" : "Queued";
    const next = cycle && (status === "Retry scheduled" || status === "Awaiting receipt")
      ? record!.last!.at + 60000 * 2 ** (cycle - 1) : 0;
    // A manual restart starts a new waiting period, even for an old notice.
    const dueAt = status === "Queued" ? (record?.last?.at ?? message.at) : next;
    return { status, attempts, next, receipt, cycle, dueAt };
  };
}

export const deliveryColumns = "Date|Channel|Transport|Topic|Status|Count|Overdue";
export const deliveryGrace = 5 * 60000;

// Only fixed labels and counts may enter the reporting and monitoring paths.
// The grouping date refers to queue insertion in IST, not the receipt date.
export function deliverySummary(state: State, now: number, lookup = deliveryIndex(state)) {
  const groups = new Map<string, { labels: string[]; count: number; overdue: number }>();
  const totals = { queued:0, retries:0, awaiting:0, review:0, overdue:0, pendingSandbox:0, invalid:0 };
  for (const message of state.campus?.events ?? []) {
    if (message.kind !== "message" || message.at > now) continue;
    const info = lookup(message);
    const {channel, topic, transport} = message.v;
    const route = !transport ? "Simulation" : transport === "sandbox" ? "Sandbox" : "Unknown";
    const status = ["Queued", "Retry scheduled", "Awaiting receipt", "Needs review",
      "Suppressed", "Sandbox confirmed", "Simulated sent"].includes(info.status) ? info.status : "Unknown";
    const labels = [localDay(message.at), channels.includes(channel) ? channel : "Unknown", route,
      topics.includes(topic) ? topic : "Unknown", status];
    if (labels.includes("Unknown")) totals.invalid++;
    const key = JSON.stringify(labels);
    const group = groups.get(key) ?? { labels, count:0, overdue:0 };
    group.count++;
    if (status === "Queued") totals.queued++;
    if (status === "Retry scheduled") totals.retries++;
    if (status === "Awaiting receipt") totals.awaiting++;
    if (status === "Needs review") totals.review++;
    if (["Queued","Retry scheduled","Awaiting receipt"].includes(status)) {
      if (route === "Sandbox") totals.pendingSandbox++;
      if (now - info.dueAt >= deliveryGrace) {
        group.overdue++;
        totals.overdue++;
      }
    }
    groups.set(key, group);
  }
  const rows = Array.from(groups.values(),g => [...g.labels, String(g.count), String(g.overdue)]);
  return { totals, rows };
}

export function processDeliveries(state: State, now: number,
  unavailable = process.env.SIET_SIMULATED_UNAVAILABLE_CHANNELS ?? "") {
  const events = state.campus?.events ?? [];
  const summary = { simulated:0, deferred:0, exhausted:0 };
  const messages = events.filter(e => e.kind === "message" && !e.v.transport && e.at <= now);
  if (!messages.length) return summary;
  const failed = new Set(unavailable.split(",").map(s => s.trim().toLowerCase()));
  const status = deliveryIndex(state);
  const seen = new Set<string>();
  for (const message of messages) {
    const info = status(message);
    if (seen.has(message.v.key) || info.next > now ||
        (info.status !== "Queued" && info.status !== "Retry scheduled")) continue;
    seen.add(message.v.key);
    // No provider calls. Attempts and their outcomes share one workspace commit.
    const down = failed.has(message.v.channel.toLowerCase());
    events.push({kind:"delivery", by:"system", person:"", ref:message.id, at:now,
      id:randomUUID(), files:[], v:{status:down ? "Failed" : "Simulated sent"}});
    if (!down) summary.simulated++;
    else if (info.attempts % 3 === 2) summary.exhausted++;
    else summary.deferred++;
    if (seen.size >= 50) break;
  }
  return summary;
}


export function parents(x: Context) {
  const delivery = deliveryIndex(x.state);
  const {
    manager,
    hod,
    student,
    self,
    students,
    catalog,
    row,
    form,
    add,
    all,
    last,
    screen,
  } = x;
  screen.tips.push(
    "No family contacts are used. Sandbox confirmation refers only to a test template. Consent must be renewed after a guardian contact change. Language is a routing preference. Failed attempts retry after one and two minutes. Pending sandbox receipts are checked up to six times including submission.",
  );
  if (hod) {
    screen.tips.push("Delivery summary groups notices by their original queue date in IST. Overdue means at least five minutes past the next scheduled check. Sandbox and simulation results do not confirm contact with a family.");
    for (const cells of deliverySummary(x.state, x.now, delivery).rows)
      row("Delivery summary", deliveryColumns, cells);
  }
  const targets = students.filter(
    (p) =>
      manager ||
      (student
        ? p.id === self
        : catalog.some((k) => k.roster.some((t) => t.id === p.id))),
  );
  const recipients: Stored[] = [];
  for (const p of targets) {
    const c = last("consent", p.id),
      ok = valid(p, c);
    if (ok && c!.v.topics.split(",").includes("Announcements"))
      recipients.push(p);
    if (manager || student)
      row(
        "Parent preferences",
        "Student|Guardian|Phone|Consent|Channels|Language|Topics",
        [
          x.name(p.id),
          p.contact?.guardian ?? "—",
          p.contact?.guardianPhone
            ? "••••" + p.contact.guardianPhone.slice(-4)
            : "Missing",
          ok ? "Verified" : "Inactive",
          c?.v.channels ?? "—",
          c?.v.language ?? "—",
          c?.v.topics ?? "—",
        ],
      );
    if (manager && p.contact?.guardian && p.contact.guardianPhone)
      form(
        "consent:" + p.id,
        "Record verified consent",
        [
          field("phone", "Independently confirmed guardian number"),
          field(
            "email",
            "Verified test email at example.invalid",
            "email",
            "",
            true,
          ),
          pick("language", "Language", ["English", "Kannada", "Hindi"]),
          ...channels.map((t) => pick(t, t, ["No", "Yes"])),
          ...topics.map((t) => pick(t, t, ["No", "Yes"])),
          reason,
        ],
        (v) => {
          check(
            v.phone === p.contact?.guardianPhone,
            "Phone does not match the protected record.",
          );
          const selected = channels.filter((t) => v[t] === "Yes"),
            preferences = topics.filter((t) => v[t] === "Yes");
          check(
            selected.length &&
              preferences.length &&
              (!selected.includes("Email") ||
                /^[\w.+-]+@example\.invalid$/i.test(v.email)),
            "Select topics and channels. Email requires a verified test address.",
          );
          add("consent", p.id, {
            consent: "Granted",
            reason: v.reason,
            language: v.language,
            channels: selected.join(","),
            topics: preferences.join(","),
            snapshot: hash([p.contact?.guardian, p.contact?.guardianPhone]),
            email: v.email,
          });
        },
        x.name(p.id),
      );
    if (ok && (manager || student))
      form(
        "revoke:" + p.id,
        "Withdraw consent",
        [reason],
        (v) => add("consent", p.id, { ...v, consent: "Revoked" }),
        x.name(p.id),
      );
    if (hod || student)
      for (const e of all("message", p.id)) {
        const {status:outcome, attempts, next} = delivery(e);
        row(
          "Delivery history",
          "Student|Time IST|Topic|Message|Channel|Language|Status|Attempts|Retry IST",
          [
            x.name(p.id),
            stamp(e.at),
            e.v.topic,
            e.v.body,
            e.v.channel,
            e.v.language,
            outcome,
            attempts,
            next ? stamp(next) : "—",
          ],
        );
        if (hod && outcome === "Needs review")
          form("retryDelivery:" + e.id,
            "Restart delivery check · " + e.v.topic + " / " + e.v.channel + " / " + stamp(e.at),
            [reason], (v) => add("retryDelivery", e.id, v), x.name(p.id));
        if (hod && outcome === "Queued" && !e.v.transport)
          form(
            "delivery:" + e.id,
            "Test delivery · " +
              e.v.topic +
              " / " +
              e.v.channel +
              " / " +
              stamp(e.at),
            [pick("status", "Test outcome", ["Simulated sent", "Failed"])],
            (v) => add("delivery", e.id, v),
            x.name(p.id),
          );
      }
  }
  if ((hod || x.faculty) && recipients.length)
    form(
      "notice",
      "Queue an announcement",
      [
        pick("student", "Recipient", [
          ...(hod
            ? [["*", "All consenting CSE families"] as [string, string]]
            : []),
          ...recipients.map(pair),
        ]),
        pick("category", "Type", [
          "Meeting",
          "Announcement",
          "Progress summary",
        ]),
        field("body", "Message", "textarea"),
      ],
      (v) => {
        check(
          v.student !== "*" || v.category !== "Progress summary",
          "Select one student for academic progress.",
        );
        for (const p of recipients.filter(
          (p) => p.id === v.student || v.student === "*",
        )) {
          if (v.category !== "Progress summary") {
            add("notice", p.id, v);
            continue;
          }
          const consent = last("consent", p.id)!.v.topics.split(",");
          const summary: string[] = [];
          for (const k of catalog.filter((k) =>
            k.roster.some((r) => r.id === p.id),
          )) {
            const parts: string[] = [];
            const att = x.attendance(k.o.id, p.id);
            if (att.count && consent.includes("Attendance"))
              parts.push("Attendance " + att.percent);
            const result = k.c && results(k.c).find((r) => r.id === p.id);
            if (
              result?.stage === "Published" &&
              consent.includes("Assessments")
            )
              parts.push(
                "Published IA " + result.result!.score + "/" + k.s.data.ia,
              );
            if (parts.length)
              summary.push(k.s.data.code + " · " + parts.join(", "));
          }
          check(
            summary.length,
            "No eligible progress data. Check consent, attendance and published marks.",
          );
          add("notice", p.id, {
            ...v,
            body: v.body + "\n" + summary.join("\n"),
          });
        }
      },
    );
}
