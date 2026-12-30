import { automaticAward } from "./documents";
import {
  type Context,
  field,
  pick,
  reason,
  choice,
  files,
  time,
  amount,
  pair,
} from "./core";
import { requireThat as check } from "../records/register";
import { stamp, type Upload } from "@/shared/campus";

function certificate(
  name: string,
  title: string,
  date: string,
  id: string,
): Upload {
  const safe = (s: string) =>
    s.replace(/[&<>"']/g, (t) => "&#" + t.charCodeAt(0) + ";");
  const body =
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;; style-src &apos;unsafe-inline&apos;"><title>SIET participation</title><style>@page{size:landscape;margin:12mm}body{text-align:center;font-family:Georgia;color:#153650;border:7px double #198579;padding:5%;overflow-wrap:anywhere}h1{font-size:40px}h2{font-size:32px;color:#08786a}small{font:14px Arial;letter-spacing:1px}</style><body><small>SIET · COMPUTER SCIENCE AND ENGINEERING</small><h1>Certificate of participation</h1><p>This certifies that</p><h2>' +
    safe(name) +
    "</h2><p>participated in</p><h2>" +
    safe(title) +
    "</h2><p>" +
    safe(date) +
    "</p><small>DEVELOPMENT SAMPLE · " +
    safe(id) +
    "</small></body></html>";
  return {
    name: "participation-" + id.slice(0, 8) + ".html",
    bytes: Buffer.from(body).toString("base64"),
  };
}
export function activities(x: Context) {
  const {
    form,
    student,
    faculty,
    manager,
    all,
    add,
    last,
    name,
    row,
    self,
    now,
    today,
    uid,
  } = x;
  const totals = new Map<string, number>();
  function credit(id: string, n: string) {
    totals.set(id, (totals.get(id) ?? 0) + +n);
  }
  if (student)
    form(
      "achievement",
      "Submit achievement",
      [
        pick("category", "Category", [
          "Technical",
          "Non-technical",
          "Hackathon",
          "Competition",
          "Sports",
          "Cultural",
          "Online certification",
          "Publication",
          "Patent",
        ]),
        field("title", "Achievement title"),
        field("date", "Date", "date"),
        field("body", "Description or citation", "textarea"),
        field("link", "Verification link", "url", "", true),
        { ...files, optional: false },
      ],
      (v, u) => {
        check(v.date <= today, "Use a past or current date.");
        check(
          !all("achievement", self).some(
            (e) =>
              e.v.title === v.title &&
              e.v.date === v.date &&
              last("verifyAchievement", e.id)?.v.decision !== "Reject",
          ),
          "This achievement is already recorded.",
        );
        add("achievement", self, v, u);
      },
    );
  for (const e of all("achievement")) {
    const v = e.v,
      own = student && self === e.ref;
    const staff =
      manager ||
      (faculty && x.catalog.some((k) => k.roster.some((p) => p.id === e.ref)));
    if (!own && !staff) continue;
    const decision = last("verifyAchievement", e.id);
    row(
      "Achievement register",
      "Student|Category|Achievement|Date|Details|Link|Status|Decision note",
      [
        name(e.ref),
        v.category,
        v.title,
        v.date,
        v.body,
        v.link,
        decision?.v.decision ?? "Pending",
        decision?.v.reason ?? "",
      ],
      e,
    );
    if (staff && !decision && e.by !== uid)
      form(
        "verifyAchievement:" + e.id,
        "Review " + v.title,
        [
          choice,
          field("points", "Verified activity points", "number", "0"),
          reason,
        ],
        (d) => {
          amount(d.points, 1000);
          check(
            d.decision === "Approve" || +d.points === 0,
            "Rejected items receive zero points.",
          );
          add("verifyAchievement", e.id, d);
          if (d.decision === "Approve")
            automaticAward(
              x,
              e.ref,
              "Achievement",
              "Verified achievement · " + v.title + " · " + v.date,
              e.id,
            );
        },
        name(e.ref),
      );
    if (decision?.v.decision === "Approve") {
      credit(e.ref, decision.v.points);
      row("Digital portfolio", "Student|Achievement|Category|Date|Points", [
        name(e.ref),
        v.title,
        v.category,
        v.date,
        decision.v.points,
      ]);
    }
  }
  const clubs = all("club");
  if (manager && x.staff.length)
    form(
      "club",
      "Create club",
      [
        field("name", "Club name"),
        field("description", "Purpose", "textarea"),
        pick(
          "lead",
          "Faculty coordinator",
          x.staff.filter((p) => p.owner).map(pair),
        ),
      ],
      (v) => {
        check(
          !clubs.some((t) => t.v.name.toLowerCase() === v.name.toLowerCase()),
          "Club already exists.",
        );
        add("club", "CSE", v);
      },
    );
  const managed = clubs.filter(
    (c) => manager || (faculty && c.v.lead === self),
  );
  for (const e of clubs) {
    const joined = all("member", e.id);
    row("Student clubs", "Club|Purpose|Coordinator|Members", [
      e.v.name,
      e.v.description,
      name(e.v.lead),
      joined.length,
    ]);
    if (student && !joined.some((t) => t.person === self))
      form(
        "member:" + e.id,
        "Join " + e.v.name,
        [pick("accept", "Share membership with club coordinator", ["Accept"])],
        (v) => add("member", e.id, v),
        e.v.name,
      );
    for (const t of joined)
      if (managed.includes(e) || (student && t.person === self))
        row("Membership", "Club|Member|Joined", [
          e.v.name,
          name(t.person),
          stamp(t.at),
        ]);
  }
  if (manager || managed.length)
    form(
      "event",
      "Announce an event",
      [
        pick("type", "Format", [
          "Workshop",
          "Seminar",
          "Competition",
          "Hackathon",
          "Club activity",
        ]),
        pick(
          "club",
          "Club",
          managed.map((c) => [c.id, c.v.name]),
          manager,
        ),
        field("title", "Event title"),
        field("body", "Details", "textarea"),
        field("date", "Start IST", "datetime-local"),
        field("place", "Venue"),
        field("limit", "Capacity", "number"),
        field("points", "Proposed points", "number", "0"),
      ],
      (v) => {
        check(
          time(v.date) > now && Number.isInteger(amount(v.limit, 10000, 1)),
          "Check event time and capacity.",
        );
        amount(v.points, 1000);
        add("event", v.club || "CSE", v);
      },
    );
  for (const e of all("event")) {
    const v = e.v,
      group = v.title + " · " + v.date,
      lead = manager || managed.some((t) => t.id === e.ref);
    const attendees = all("registerEvent", e.id),
      open = time(v.date) > now && attendees.length < +v.limit;
    row("Events", "Event|Format|Details|Venue|Registered|Capacity", [
      group,
      v.type,
      v.body,
      v.place,
      attendees.length,
      v.limit,
    ]);
    if (student && open && !attendees.some((t) => t.person === self))
      form(
        "registerEvent:" + e.id,
        "Register for event",
        [pick("confirm", "Confirm attendance", ["Yes"])],
        (d) => add("registerEvent", e.id, d),
        group,
      );
    if (lead && time(v.date) <= now) {
      const pending = attendees.filter((t) => !last("presence", t.id));
      if (pending.length)
        form(
          "presence:" + e.id,
          "Record event attendance",
          pending.map((t) => pick(t.id, name(t.person), ["Present", "Absent"])),
          (d) => {
            for (const t of pending) add("presence", t.id, { status: d[t.id] });
          },
          group,
        );
      form(
        "documentEvent:" + e.id,
        "Document event",
        [field("notes", "Event report", "textarea"), files],
        (d, u) => add("documentEvent", e.id, d, u),
        group,
      );
      const present = attendees.filter(
        (t) => last("presence", t.id)?.v.status === "Present",
      );
      const feedback = attendees.flatMap((t) => all("eventFeedback", t.id));
      row("Event reports", "Event|Registered|Attended|Feedback|Mean rating", [
        group,
        attendees.length,
        present.length,
        feedback.length,
        feedback.length
          ? (
              feedback.reduce((s, t) => s + +t.v.rating, 0) / feedback.length
            ).toFixed(2)
          : "—",
      ]);
      for (const t of all("documentEvent", e.id))
        row(
          "Event documentation",
          "Event|Notes|When",
          [group, t.v.notes, stamp(t.at)],
          t,
        );
      if (manager && present.length && !last("issue", e.id))
        form(
          "issue:" + e.id,
          "Verify points and issue certificates",
          [
            field("points", "Points for each attendee", "number", v.points),
            reason,
          ],
          (d) => {
            amount(d.points, 1000);
            const issued = add("issue", e.id, d);
            for (const t of present)
              automaticAward(
                x,
                t.person,
                "Participation",
                "Participated in " + v.title + " on " + v.date,
                t.id,
              );
            for (const t of present)
              add("certificate", t.id, { points: d.points, issue: issued.id }, [
                certificate(name(t.person), v.title, v.date, t.id),
              ]);
          },
          group,
        );
    }
    for (const t of attendees.filter(
      (t) => lead || (student && t.person === self),
    )) {
      const status = last("presence", t.id),
        issued = last("certificate", t.id);
      // Both the legacy sample and the QR document reference this registration.
      const letter = issued && last("issuedLetter", t.id);
      const revoked = letter && last("revokeLetter", letter.id);
      row(
        "Participation",
        "Event|Participant|Status|Points|Certificate",
        [
          group,
          name(t.person),
          status?.v.status ?? "Registered",
          issued?.v.points ?? "—",
          revoked ? "Revoked" : issued ? "Issued sample" : "—",
        ],
        revoked ? undefined : issued,
      );
      if (issued) credit(t.person, issued.v.points);
      if (
        student &&
        status?.v.status === "Present" &&
        !last("eventFeedback", t.id)
      )
        form(
          "eventFeedback:" + t.id,
          "Rate event",
          [
            pick("rating", "Rating", ["1", "2", "3", "4", "5"]),
            field("body", "Feedback", "textarea"),
          ],
          (d) => add("eventFeedback", t.id, d),
          group,
        );
      const feedback = last("eventFeedback", t.id);
      if (lead && feedback)
        row("Event feedback", "Event|Rating|Feedback", [
          group,
          feedback.v.rating,
          feedback.v.body,
        ]);
    }
  }
  if (manager || student)
    for (const [person, n] of totals)
      row("Verified activity points", "Student|Total", [
        name(person),
        +n.toFixed(4),
      ]);
}
