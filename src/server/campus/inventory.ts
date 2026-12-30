import {
  type Context,
  type Event,
  choice,
  field,
  files,
  pick,
  reason,
  multi,
} from "./core";
import { user, staffList } from "./operations";
import { stamp } from "@/shared/campus";
import { addDays } from "@/shared/timetable";
import { requireThat as check } from "../records/register";

const code = field("code", "Identifier"),
  name = field("name", "Name"),
  quantity = field("quantity", "Quantity", "number"),
  due = field("due", "Due date", "date");
const health = ["Working", "Needs repair", "Out of service"];
const canonical = (v: string) => v.toUpperCase().trim();
function units(value: string, zero = false) {
  const n = +value;
  check(Number.isInteger(n) && n >= (zero ? 0 : 1), "Use whole units.");
  return n;
}
export function labStaff(x: Context, e: Event) {
  return (
    x.hod ||
    (x.role === "office" && x.a.active.scope === "inventory:manage") ||
    ((x.role === "lab" || x.faculty) &&
      (x.last("assignLab", e.id) ?? e).v.staff.split(",").includes(x.uid))
  );
}
export function stockLevel(x: Context, e: Event) {
  return x
    .all("stockMovement", e.id)
    .reduce(
      (q, t) => q + (t.v.type === "Receive" ? 1 : -1) * Number(t.v.quantity),
      +e.v.quantity,
    );
}
export function physical(x: Context, e: Event) {
  const lab = x.last("transferAsset", e.id)?.v.lab ?? e.ref;
  const loan = x.last("issueAsset", e.id),
    out = loan && !x.last("returnAsset", loan.id) ? loan : undefined;
  const proposal = x.last("dispose", e.id),
    decision = proposal && x.last("disposalReview", proposal.id);
  const condition =
    x.events.findLast(
      (t) =>
        t.ref === e.id &&
        ["fault", "repair", "condition", "returnCondition"].includes(t.kind),
    )?.v.condition ?? e.v.condition;
  const fault = x.last("fault", e.id);
  const outstanding = fault && !x.last("closeFault", fault.id);
  const status =
    decision?.v.decision === "Approve"
      ? "Disposed"
      : proposal && !decision
        ? "Disposal pending"
        : out
          ? "Issued"
          : condition !== "Working" ||
              outstanding ||
              (e.v.type === "Software license" &&
                e.v.expiry &&
                e.v.expiry < x.today)
            ? "Unavailable"
            : "Available";
  return { lab, out, condition, status, proposal };
}
export function inventory(x: Context) {
  const { hod, form, row, add, last, all, today, uid } = x,
    labs = all("lab"),
    operators = staffList(x, ["lab", "faculty"]),
    managers =
      hod || (x.role === "office" && x.a.active.scope === "inventory:manage");
  const unique = (s: string) => {
    const c = canonical(s);
    check(
      /^[A-Z0-9-]{1,40}$/.test(c) &&
        !x.events.some(
          (e) => ["asset", "lab", "stock"].includes(e.kind) && e.v.code === c,
        ),
      "Use a unique ID with letters, digits or hyphens.",
    );
    return c;
  };
  const allocation = multi(
    "staff",
    "Lab staff and faculty in charge",
    operators,
  );
  if (hod && operators.length)
    form(
      "lab",
      "Create laboratory",
      [code, name, field("capacity", "Seats", "number"), allocation],
      (v) => {
        units(v.capacity);
        add("lab", "CSE", { ...v, code: unique(v.code) });
      },
    );
  x.screen.tips.push(
    labs.some((l) => labStaff(x, l))
      ? "Match the room identifier to the timetable. Do not store license keys. Warranty and license reminders cover the next 30 days."
      : "The HOD assigns faculty and lab staff to laboratories. Only assigned rooms appear here.",
  );
  const lessons = x.lessons();
  for (const lab of labs.filter((e) => labStaff(x, e))) {
    const group = lab.v.code + " · " + lab.v.name,
      operators = (last("assignLab", lab.id) ?? lab).v.staff.split(",");
    const scheduled = lessons.filter((l) => canonical(l.room) === lab.v.code);
    row(
      "Lab directory",
      "Room|Name|Seats|In charge|Scheduled sessions|Recorded hours",
      [
        lab.v.code,
        lab.v.name,
        lab.v.capacity,
        operators.map((id) => user(x, id)).join(", "),
        scheduled.length,
        all("usage", lab.id)
          .reduce((n, t) => n + Number(t.v.hours), 0)
          .toFixed(2),
      ],
    );
    for (const t of scheduled)
      row("Laboratory schedule", "Room|Date|Start|End|Course|Section|Batch", [
        group,
        t.date,
        t.start,
        t.end,
        t.title,
        t.section,
        t.lab,
      ]);
    if (hod)
      form(
        "assignLab:" + lab.id,
        "Change staff allocation",
        [allocation, reason],
        (v) => add("assignLab", lab.id, v),
        group,
      );
    form(
      "usage:" + lab.id,
      "Log utilization",
      [
        field("date", "Session date", "date"),
        field("hours", "Hours", "number"),
        field("seats", "Seats used", "number"),
        reason,
      ],
      (v) => {
        check(
          v.date <= today &&
            units(v.seats) <= +lab.v.capacity &&
            +v.hours > 0 &&
            all("usage", lab.id)
              .filter((t) => t.v.date === v.date)
              .reduce((n, t) => n + Number(t.v.hours), +v.hours) <= 24,
          "Check the date, hours and room capacity.",
        );
        add("usage", lab.id, v);
      },
      group,
    );
    form(
      "safety:" + lab.id,
      "Add safety documentation",
      [name, { ...files, optional: false }],
      (v, u) => add("safety", lab.id, v, u),
      group,
    );
    for (const t of all("usage", lab.id))
      row("Lab utilization", "Room|Date|Hours|Seats|Purpose", [
        group,
        t.v.date,
        t.v.hours,
        t.v.seats,
        t.v.reason,
      ]);
    for (const t of all("safety", lab.id))
      row(
        "Safety documentation",
        "Room|Title|Updated IST",
        [group, t.v.name, stamp(t.at)],
        t,
      );
    form(
      "stock:" + lab.id,
      "Register consumable",
      [code, name, quantity, field("minimum", "Reorder level", "number")],
      (v) => {
        units(v.quantity, true);
        units(v.minimum, true);
        add("stock", lab.id, { ...v, code: unique(v.code) });
      },
      group,
    );
    for (const s of all("stock", lab.id)) {
      const n = stockLevel(x, s);
      row("Consumables", "Room|ID|Item|Balance|Reorder level|Alert", [
        group,
        s.v.code,
        s.v.name,
        n,
        s.v.minimum,
        n <= +s.v.minimum ? "Low stock" : "—",
      ]);
      form(
        "stockMovement:" + s.id,
        "Update " + s.v.code,
        [pick("type", "Movement", ["Receive", "Consume"]), quantity, reason],
        (v) => {
          const count = units(v.quantity);
          check(v.type === "Receive" || count <= n, "Insufficient stock.");
          add("stockMovement", s.id, v);
        },
        group,
      );
      for (const t of all("stockMovement", s.id))
        row("Stock movements", "Room|Item|Time IST|By|Type|Units|Reason", [
          group,
          s.v.code,
          stamp(t.at),
          user(x, t.by),
          t.v.type,
          t.v.quantity,
          t.v.reason,
        ]);
    }
    form(
      "asset:" + lab.id,
      "Register equipment or software",
      [
        code,
        name,
        pick("type", "Category", ["Computer", "Equipment", "Software license"]),
        field("spec", "Hardware specifications or license terms", "textarea"),
        field("date", "Purchase date", "date"),
        field("purchase", "Order or purchase reference"),
        field("expiry", "Warranty or license expiry", "date", "", true),
        pick("condition", "Condition", health),
        files,
      ],
      (v, u) => {
        check(
          v.date <= today && (!v.expiry || v.expiry >= v.date),
          "Check purchase and expiry dates.",
        );
        add("asset", lab.id, { ...v, code: unique(v.code) }, u);
      },
      group,
    );
    for (const e of all("asset")) {
      const p = physical(x, e);
      if (p.lab !== lab.id) continue;
      const v = e.v,
        ref = v.code + " · " + v.name,
        disposed = p.status === "Disposed",
        pending = p.status === "Disposal pending",
        expired = v.expiry && v.expiry < today;
      row(
        "Asset register",
        "Room|ID|Asset|Type|Details|Bought|Reference|Condition|Status|Expiry|Reminder",
        [
          lab.v.code,
          v.code,
          v.name,
          v.type,
          v.spec,
          v.date,
          v.purchase,
          p.condition,
          p.status,
          v.expiry || "—",
          disposed || !v.expiry
            ? "—"
            : expired
              ? "Expired"
              : v.expiry <= addDays(today, 30)
                ? "Due within 30 days"
                : "—",
        ],
        e,
      );
      for (const t of x.events.filter((t) => t.ref === e.id)) {
        const decision = last("disposalReview", t.id);
        row(
          "Equipment history",
          "Asset|Time IST|Operator|Action|Details|Approval",
          [
            ref,
            stamp(t.at),
            user(x, t.by),
            t.kind,
            [
              t.v.condition,
              t.v.reason,
              t.v.lab && labs.find((l) => l.id === t.v.lab)?.v.code,
            ]
              .filter(Boolean)
              .join(" · "),
            decision ? decision.v.decision + " · " + decision.v.reason : "—",
          ],
          t,
        );
        if (t.kind === "issueAsset") {
          const returned = last("returnAsset", t.id);
          row("Issue and return", "Asset|Borrower|Issued|Due|Returned|Status", [
            ref,
            user(x, t.v.borrower),
            stamp(t.at),
            t.v.due,
            returned ? stamp(returned.at) : "—",
            returned ? "Returned" : t.v.due < today ? "Overdue" : "Issued",
          ]);
        }
        if (t.kind === "verifyStock")
          row(
            "Physical verification",
            "Asset|Room|Verified IST|By|Finding|Reference",
            [
              ref,
              t.v.room,
              stamp(t.at),
              user(x, t.by),
              t.v.finding,
              t.v.reason,
            ],
          );
      }
      if (disposed) continue;
      if (pending && p.proposal && hod && p.proposal.by !== uid)
        form(
          "disposalReview:" + p.proposal.id,
          "Decide disposal",
          [choice, reason],
          (d) => add("disposalReview", p.proposal!.id, d),
          ref,
        );
      if (pending) continue;
      form(
        "verifyStock:" + e.id,
        "Record physical verification",
        [
          pick("finding", "Finding", ["Verified", "Missing", "Mismatch"]),
          reason,
          files,
        ],
        (d, u) => {
          add("verifyStock", e.id, { ...d, room: lab.v.code }, u);
          if (d.finding !== "Verified")
            add("condition", e.id, {
              condition: "Out of service",
              reason: d.reason,
            });
        },
        ref,
      );
      if (p.out)
        form(
          "returnAsset:" + e.id,
          "Record return",
          [pick("condition", "Condition", health), reason],
          (d) => {
            add("returnAsset", p.out!.id, d);
            add("returnCondition", e.id, d);
          },
          ref,
        );
      if (p.status === "Available") {
        const borrowers = staffList(x);
        if (borrowers.length && !(expired && v.type === "Software license"))
          form(
            "issueAsset:" + e.id,
            "Issue asset",
            [pick("borrower", "Staff borrower", borrowers), due, reason],
            (d) => {
              check(
                d.due >= today &&
                  !(
                    v.type === "Software license" &&
                    v.expiry &&
                    d.due > v.expiry
                  ),
                "Check return date against validity.",
              );
              add("issueAsset", e.id, d);
            },
            ref,
          );
      }
      if (!p.out) {
        const destinations = labs.filter((l) => l.id !== lab.id);
        if (managers && destinations.length)
          form(
            "transferAsset:" + e.id,
            "Transfer to another lab",
            [
              pick(
                "lab",
                "Destination",
                destinations.map((l) => [l.id, l.v.code]),
              ),
              reason,
            ],
            (d) => add("transferAsset", e.id, { ...d, from: lab.id }),
            ref,
          );
        if (!hod)
          form(
            "dispose:" + e.id,
            "Request disposal",
            [reason, files],
            (d, u) => add("dispose", e.id, d, u),
            ref,
          );
      }
      const ticket = last("fault", e.id);
      if (!ticket || last("closeFault", ticket.id))
        form(
          "fault:" + e.id,
          "Report fault and request maintenance",
          [reason, files],
          (d, u) => add("fault", e.id, { ...d, condition: "Needs repair" }, u),
          ref,
        );
      else
        row("Pending maintenance", "Room|Asset|Since IST|Problem", [
          group,
          ref,
          stamp(ticket.at),
          ticket.v.reason,
        ]);
      if (
        !p.out &&
        (p.condition !== "Working" ||
          (ticket && !last("closeFault", ticket.id)))
      )
        form(
          "repair:" + e.id,
          "Record maintenance",
          [pick("condition", "Condition after service", health), reason, files],
          (d, u) => {
            add("repair", e.id, d, u);
            if (ticket && d.condition === "Working")
              add("closeFault", ticket.id, d);
          },
          ref,
        );
    }
  }
}
