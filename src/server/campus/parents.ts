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
function valid(p: Stored, c?: Event) {
  return (
    !!c &&
    c.v.consent === "Granted" &&
    c.v.snapshot === hash([p.contact?.guardian, p.contact?.guardianPhone]) &&
    p.data.status === "active" &&
    !p.archived
  );
}
export function enqueue(state: State, now: number) {
  const store = state.campus;
  if (!store) return;
  const events = store.events,
    last = (kind: string, ref: string) =>
      events.findLast((e) => e.kind === kind && e.ref === ref);
  const queued = new Set(
    events.filter((e) => e.kind === "message").map((e) => e.v.key),
  );
  for (const p of state.register?.people ?? []) {
    if (p.kind !== "student") continue;
    const c = last("consent", p.id);
    if (!c || !valid(p, c)) continue;
    const queue = (topic: string, source: string, body: string, at: number) => {
      if (at < c.at || !c.v.topics.split(",").includes(topic)) return;
      for (const channel of c.v.channels.split(",")) {
        const key = hash([p.id, source, channel]);
        if (queued.has(key)) continue;
        queued.add(key);
        events.push({
          kind: "message",
          by: "system",
          person: "",
          ref: p.id,
          at: now,
          id: randomUUID(),
          files: [],
          v: {
            key,
            body,
            channel,
            topic,
            consent: c.id,
            language: c.v.language,
          },
        });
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
        if (approval?.v.decision === "Approve")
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
export function parents(x: Context) {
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
    "Synthetic outbox only. No external messages are sent. Consent must be renewed after a guardian contact change. Language is a routing preference.",
  );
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
        const status = last("delivery", e.id),
          attempts = all("delivery", e.id).length;
        const active = ok && e.v.consent === c!.id;
        const outcome =
          status?.v.status === "Simulated sent"
            ? "Simulated sent"
            : !active
              ? "Suppressed"
              : (status?.v.status ?? "Queued");
        row(
          "Delivery history",
          "Student|Time IST|Topic|Message|Channel|Language|Status|Attempts",
          [
            x.name(p.id),
            stamp(e.at),
            e.v.topic,
            e.v.body,
            e.v.channel,
            e.v.language,
            outcome,
            attempts,
          ],
        );
        if (hod && active && outcome !== "Simulated sent" && attempts < 3)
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
