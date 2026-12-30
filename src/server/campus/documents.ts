import { randomUUID } from "node:crypto";
import {
  type Context,
  type Event,
  field,
  files,
  pick,
  choice,
  reason,
  multi,
  pair,
} from "./core";
import { requireThat as check, type Stored } from "../records/register";
import { stamp } from "@/shared/campus";
import { user } from "./operations";
import type { Fields } from "@/shared/records";
import type { State } from "../auth/policy";
const types = [
  "Bonafide certificate",
  "Recommendation letter",
  "Internship permission",
  "Participation certificate",
  "Achievement certificate",
];
const title = field("title", "Document title"),
  attachment = { ...files, optional: false };
const label = (n: number) => String(n + 1).padStart(5, "0");
const policy = (x: Context) => x.last("letterhead", "CSE");
function issue(
  x: Context,
  p: Stored,
  type: string,
  body: string,
  source: string,
) {
  const h = x.state.campus?.events.findLast((e) => e.kind === "letterhead");
  check(
    h && p.owner && !p.archived && p.data.status === "active",
    "Configure a letterhead and check the recipient.",
  );
  check(body.split("\n").length <= 36, "Limit letters to 36 paragraphs.");
  const id = randomUUID(),
    number =
      "CSE/" +
      x.today.slice(0, 4) +
      "/" +
      label(
        x.state.campus!.events.filter((e) => e.kind === "issuedLetter").length,
      );
  const details =
    p.kind === "student"
      ? "Semester " +
        p.data.semester +
        " / " +
        p.data.section +
        " / " +
        p.data.batch
      : p.data.designation;
  x.add("issuedLetter", source, {
    number,
    id,
    type,
    body,
    name: p.data.name,
    identifier: p.data.identifier,
    details,
    holder: p.id,
    account: p.owner,
    date: x.today,
    heading: h.v.heading,
    signatory: h.v.signatory,
    seal: h.v.seal,
    template: h.id,
  });
}
export function automaticAward(
  x: Context,
  student: string,
  type: "Participation" | "Achievement",
  body: string,
  source: string,
) {
  const h = x.state.campus?.events.findLast((e) => e.kind === "letterhead");
  const p = x.students.find((p) => p.id === student);
  if (!h || !p?.owner || h.v[type] !== "Automatic") return;
  issue(x, p, type + " certificate", body, source);
}
export function verification(state: State, id: string) {
  if (!/^[a-f0-9-]{36}$/.test(id)) return null;
  const events = state.campus?.events ?? [],
    record = events.find((e) => e.kind === "issuedLetter" && e.v.id === id);
  if (!record) return null;
  const { number, type, date } = record.v;
  return {
    number,
    type,
    date,
    status: events.some((e) => e.kind === "revokeLetter" && e.ref === record.id)
      ? "Revoked"
      : "Valid sample",
  };
}
function repository(x: Context, editor: boolean) {
  const { form, row, all, last, add, hod, uid } = x;
  const material = [field("summary", "Summary", "textarea"), attachment];
  if (editor)
    form(
      "document",
      "Add document for approval",
      [
        title,
        field("category", "Category"),
        field("year", "Academic year e.g. 2026-27"),
        pick("audience", "Access", ["Confidential", "Staff", "Department"]),
        ...material,
      ],
      (v, u) => {
        check(
          /^20\d\d-\d\d$/.test(v.year) &&
            (+v.year.slice(0, 4) + 1) % 100 === +v.year.slice(-2),
          "Use a consecutive academic year.",
        );
        add(
          "document",
          "CSE",
          {
            ...v,
            number: "CSE/DOC/" + v.year + "/" + label(all("document").length),
          },
          u,
        );
      },
    );
  for (const e of all("document")) {
    const v = e.v,
      editions = [e, ...all("revisionDoc", e.id)],
      group = v.number + " · " + v.title;
    const canSee =
      v.audience === "Department" || (v.audience === "Staff" && !x.student);
    const control = hod || (editor && e.by === uid);
    if (!control && !canSee) continue;
    for (const [i, t] of editions.entries()) {
      const review = last("documentReview", t.id);
      if (!control && review?.v.decision !== "Approve") continue;
      row(
        "Document library",
        "Number|Title|Category|Year|Access|Version|Summary|Status|Reviewed IST",
        [
          v.number,
          v.title,
          v.category,
          v.year,
          v.audience,
          i + 1,
          t.v.summary,
          review?.v.decision ?? "Pending",
          review ? stamp(review.at) : "—",
        ],
        t,
      );
      if (!review && hod)
        form(
          "documentReview:" + t.id,
          "Review version " + (i + 1),
          [choice, reason],
          (d) => add("documentReview", t.id, d),
          group,
        );
      if (control && review)
        row("Document decisions", "Number|Version|Reviewer|Decision|Reason", [
          v.number,
          i + 1,
          user(x, review.by),
          review.v.decision,
          review.v.reason,
        ]);
    }
    if (control && last("documentReview", editions.at(-1)!.id))
      form(
        "revisionDoc:" + e.id,
        "Submit next version",
        material,
        (d, u) => add("revisionDoc", e.id, d, u),
        group,
      );
  }
}
export function documents(x: Context) {
  const { form, row, all, last, add, hod, uid, me } = x,
    office = x.role === "office" && x.a.active.scope === "documents:manage";
  repository(x, hod || office);
  const h = policy(x);
  x.screen.tips.push(
    "Development samples only. QR verification shows the number, category, date and revocation status. Search by year, category or number. File previews support text and images.",
  );
  if (hod) {
    form(
      "letterhead",
      "Configure letterhead and issuance",
      [
        field(
          "heading",
          "Letterhead",
          "text",
          h?.v.heading ?? "SIET · Computer Science and Engineering",
        ),
        field("signatory", "Authorized signatory label"),
        field("seal", "Seal reference"),
        ...["Participation", "Achievement"].map((t) =>
          pick(t, t + " issuance", ["Manual", "Automatic"]),
        ),
        reason,
      ],
      (v) => {
        check(
          [v.heading, v.signatory, v.seal].every((t) => t.length <= 90),
          "Keep each label within 90 characters.",
        );
        add("letterhead", "CSE", v);
      },
    );
    for (const t of all("letterhead"))
      row(
        "Letterhead history",
        "Time IST|Heading|Signatory|Seal|Participation|Achievement|Authorized by",
        [
          stamp(t.at),
          t.v.heading,
          t.v.signatory,
          t.v.seal,
          t.v.Participation,
          t.v.Achievement,
          user(x, t.by),
        ],
      );
  }
  const linked = [...x.students, ...x.staff].filter((p) => p.owner);
  if (me && !hod)
    form(
      "requestLetter",
      "Request a document",
      [
        pick("type", "Category", types),
        field("purpose", "Purpose and destination", "textarea"),
        files,
      ],
      (v, u) => add("requestLetter", me.id, v, u),
    );
  if ((office || hod) && !h)
    x.screen.tips.push(
      "The HOD must configure the letterhead before issuing documents.",
    );
  const body = field("body", "Approved wording", "textarea");
  if (hod && linked.length && h)
    form(
      "bulkLetters",
      "Issue verified certificates",
      [
        pick("type", "Category", types.slice(3)),
        multi("holders", "Recipients", linked.map(pair)),
        body,
        reason,
      ],
      (v) => {
        check(v.body.length <= 2400, "Use at most 2,400 characters.");
        const batch = add("bulkLetters", "CSE", v);
        for (const id of v.holders.split(","))
          issue(
            x,
            linked.find((p) => p.id === id)!,
            v.type,
            v.body,
            batch.id,
          );
      },
    );
  for (const e of all("requestLetter")) {
    const mine = e.by === uid && e.ref === x.self;
    if (!mine && !hod && !(office && e.v.type !== "Recommendation letter"))
      continue;
    const d = last("letterDecision", e.id),
      group = e.v.type + " · " + x.name(e.ref) + " · " + e.id.slice(0, 8);
    row(
      "Document requests",
      "Category|Applicant|Purpose|Requested IST|Status|Reason",
      [
        e.v.type,
        x.name(e.ref),
        e.v.purpose,
        stamp(e.at),
        d?.v.decision ?? "Pending",
        d?.v.reason ?? "—",
      ],
      e,
    );
    if (!d && office && !last("letterCheck", e.id))
      form(
        "letterCheck:" + e.id,
        "Record office check",
        [reason],
        (v) => add("letterCheck", e.id, v),
        group,
      );
    if (!mine && (hod || office) && last("letterCheck", e.id))
      row("Office checks", "Request|Review", [
        group,
        last("letterCheck", e.id)!.v.reason,
      ]);
    if (hod && e.by !== uid && !d)
      form(
        "letterDecision:" + e.id,
        "Decide request",
        [choice, { ...body, optional: true }, reason],
        (v) => {
          if (v.decision === "Approve") {
            const p = linked.find((t) => t.id === e.ref && t.owner === e.by);
            check(
              p && v.body && v.body.length <= 2400,
              "Check the applicant and supply up to 2,400 characters of approved wording.",
            );
            issue(x, p, e.v.type, v.body, e.id);
          }
          add("letterDecision", e.id, v);
        },
        group,
      );
  }
  for (const e of all("issuedLetter")) {
    const v = e.v,
      own = v.account === uid && x.self === v.holder;
    if (!hod && !own && !(office && v.type !== "Recommendation letter"))
      continue;
    const revoked = last("revokeLetter", e.id);
    const download: Event = {
      ...e,
      files: [
        {
          name: v.number.replaceAll("/", "-") + ".pdf",
          bytes: "",
          certificate: v as Fields,
        },
      ],
    };
    row(
      "Issued documents",
      "Number|Category|Recipient|ID|Issued|Verification ID|Status",
      [
        v.number,
        v.type,
        v.name,
        v.identifier,
        v.date,
        v.id,
        revoked ? "Revoked" : "Issued",
      ],
      revoked ? undefined : download,
    );
    if (hod && !revoked)
      form(
        "revokeLetter:" + e.id,
        "Revoke " + v.number,
        [reason],
        (d) => add("revokeLetter", e.id, d),
        v.type + " · " + v.name,
      );
    if (revoked)
      row("Revocations", "Number|Time IST|Reason", [
        v.number,
        stamp(revoked.at),
        revoked.v.reason,
      ]);
  }
}
