import {
  type Context,
  type Event,
  choice,
  field,
  files,
  pick,
  reason,
} from "./core";
import { requireThat as check } from "../records/register";
import { stamp } from "@/shared/campus";
import { user } from "./operations";

// Store amounts in integer paise. Every decrease in spendable funds is checked again on submission.
const money = field("amount", "Amount in INR"),
  proof = { ...files, optional: false },
  category = field("category", "Category");
const key = (s: string) => s.trim().toUpperCase();
function paise(s: string) {
  check(
    /^(0|[1-9]\d{0,10})(\.\d{1,2})?$/.test(s),
    "Enter a positive INR amount with up to two decimal places.",
  );
  const [r, p = ""] = s.split(".");
  const n = Number(r) * 100 + Number(p.padEnd(2, "0"));
  check(n > 0, "Amount must be positive.");
  return n;
}
const rupees = (n: number) => (n / 100).toFixed(2);
export function accountTotals(x: Context, allocation: Event) {
  let spent = 0,
    reserved = 0;
  for (const p of x.all("purchase", allocation.id)) {
    if (x.last("purchaseReview", p.id)?.v.decision !== "Approve") continue;
    const paid = x
      .all("invoice", p.id)
      .find((b) => x.last("invoiceReview", b.id)?.v.decision === "Approve");
    if (paid) spent += paise(paid.v.amount);
    else if (!x.last("releaseOrder", p.id)) reserved += paise(p.v.amount);
  }
  return {
    spent,
    reserved,
    available: paise(allocation.v.amount) - spent - reserved,
  };
}
export function budget(x: Context) {
  const { form, add, row, last, all, hod, uid, today } = x,
    years = all("fiscal"),
    vendors = all("supplier");
  check(hod || (x.role === "office" && x.a.active.scope === "budget:manage"));
  x.screen.tips.push(
    "Amounts are in INR. Approval reserves funds. Once the final bill is approved the unused balance is released. Each purchase allows one final bill. No payments are sent.",
  );
  if (hod)
    form(
      "fiscal",
      "Set annual budget",
      [
        field(
          "year",
          "Financial year starts in",
          "number",
          String(
            Number(today.slice(0, 4)) - (today.slice(5, 7) < "04" ? 1 : 0),
          ),
        ),
        money,
        reason,
      ],
      (v) => {
        check(
          /^20\d\d$/.test(v.year) && !years.some((y) => y.v.year === v.year),
          "Select a new financial year.",
        );
        paise(v.amount);
        add("fiscal", "CSE", v);
      },
    );
  form(
    "supplier",
    "Register vendor",
    [
      field("name", "Vendor name"),
      field("contact", "Business contact"),
      field("reference", "Vendor reference"),
    ],
    (v) => {
      check(
        !vendors.some((e) => key(e.v.reference) === key(v.reference)),
        "Vendor reference in use.",
      );
      add("supplier", "CSE", v);
    },
  );
  for (const e of vendors)
    row("Vendors", "Reference|Vendor|Business contact", [
      e.v.reference,
      e.v.name,
      e.v.contact,
    ]);
  for (const y of years) {
    const year = y.v.year,
      label = "FY " + year + "–" + (+year + 1),
      categories = all("allocationBudget", y.id),
      total = paise(y.v.amount);
    const unallocated =
      total - categories.reduce((n, c) => n + paise(c.v.amount), 0);
    const during = (date: string) =>
      date >= year + "-04-01" && date <= +year + 1 + "-03-31" && date <= today;
    if (hod && unallocated > 0)
      form(
        "allocateBudget:" + y.id,
        "Allocate funds",
        [category, money, reason],
        (v) => {
          check(
            paise(v.amount) <= unallocated &&
              !categories.some((c) => key(c.v.category) === key(v.category)),
            "Check the unallocated balance and category name.",
          );
          add("allocationBudget", y.id, v);
        },
        label,
      );
    let spent = 0,
      reserved = 0;
    for (const c of categories) {
      const balance = accountTotals(x, c),
        group = label + " · " + c.v.category;
      spent += balance.spent;
      reserved += balance.reserved;
      row(
        "Category utilization",
        "Year|Category|Allocated|Reserved|Spent|Available|Used %",
        [
          label,
          c.v.category,
          c.v.amount,
          rupees(balance.reserved),
          rupees(balance.spent),
          rupees(balance.available),
          ((100 * balance.spent) / paise(c.v.amount)).toFixed(2),
        ],
      );
      if (!hod && vendors.length && balance.available > 0)
        form(
          "purchase:" + c.id,
          "Request purchase",
          [
            pick(
              "vendor",
              "Vendor",
              vendors.map((t) => [t.id, t.v.name + " · " + t.v.reference]),
            ),
            pick("type", "Expense type", ["Laboratory", "Event", "Department"]),
            field("item", "Item and lab or event reference"),
            money,
            { ...proof, label: "Quotation" },
            reason,
          ],
          (v, u) => {
            check(
              paise(v.amount) <= balance.available,
              "Insufficient available funds.",
            );
            add("purchase", c.id, v, u);
          },
          group,
        );
      for (const p of all("purchase", c.id)) {
        const v = p.v,
          review = last("purchaseReview", p.id),
          order = last("purchaseOrder", p.id),
          bill = last("invoice", p.id),
          decision = bill && last("invoiceReview", bill.id),
          released = last("releaseOrder", p.id);
        const ref = group + " · " + v.item + " · " + p.id.slice(0, 8);
        const paid = decision?.v.decision === "Approve";
        row(
          "Purchase register",
          "Reference|Type|Vendor|By|Amount|Purpose|Status|Order|Order date",
          [
            ref,
            v.type,
            vendors.find((t) => t.id === v.vendor)!.v.name,
            user(x, p.by),
            v.amount,
            v.reason,
            released
              ? "Released"
              : paid
                ? "Spent"
                : bill && !decision
                  ? "Bill submitted"
                  : order
                    ? "Ordered"
                    : (review?.v.decision ?? "Pending"),
            order?.v.number ?? "—",
            order?.v.date ?? "—",
          ],
          p,
        );
        if (!review && hod && p.by !== uid)
          form(
            "purchaseReview:" + p.id,
            "Decide purchase",
            [choice, reason],
            (d) => {
              check(
                d.decision === "Reject" || balance.available >= paise(v.amount),
                "Funds are no longer available.",
              );
              add("purchaseReview", p.id, d);
            },
            ref,
          );
        if (review?.v.decision !== "Approve" || (released && !order)) continue;
        if (!order)
          form(
            "purchaseOrder:" + p.id,
            "Record purchase order",
            [
              field("number", "Order number"),
              field("date", "Order date", "date"),
              files,
            ],
            (d, u) => {
              check(
                during(d.date) &&
                  !all("purchaseOrder").some(
                    (t) => key(t.v.number) === key(d.number),
                  ),
                "Check the order date and unique number.",
              );
              add("purchaseOrder", p.id, d, u);
            },
            ref,
          );
        else {
          row(
            "Purchase orders",
            "Order|Date|Reference|Amount",
            [order.v.number, order.v.date, ref, v.amount],
            order,
          );
          if (!released && !hod && (!bill || decision?.v.decision === "Reject"))
            form(
              "invoice:" + p.id,
              "Submit final bill",
              [
                field("number", "Invoice number"),
                field("date", "Invoice date", "date"),
                money,
                proof,
              ],
              (d, u) => {
                check(
                  paise(d.amount) <= paise(v.amount) &&
                    during(d.date) &&
                    d.date >= order.v.date,
                  "Check the approved limit and invoice date.",
                );
                check(
                  !all("invoice").some(
                    (t) =>
                      t.v.vendor === v.vendor &&
                      key(t.v.number) === key(d.number) &&
                      last("invoiceReview", t.id)?.v.decision !== "Reject",
                  ),
                  "Duplicate vendor invoice.",
                );
                add("invoice", p.id, { ...d, vendor: v.vendor }, u);
              },
              ref,
            );
          for (const b of all("invoice", p.id))
            row(
              "Bills and expenditure",
              "Year|Category|Type|Item|Order|Invoice|Date|INR|Decision",
              [
                label,
                c.v.category,
                v.type,
                v.item,
                order.v.number,
                b.v.number,
                b.v.date,
                b.v.amount,
                last("invoiceReview", b.id)?.v.decision ?? "Pending",
              ],
              b,
            );
          if (!released && bill && !decision && hod && bill.by !== uid)
            form(
              "invoiceReview:" + bill.id,
              "Approve expenditure",
              [choice, reason],
              (d) => add("invoiceReview", bill.id, d),
              ref,
            );
        }
        if (!released && hod && (!bill || decision?.v.decision === "Reject"))
          form(
            "releaseOrder:" + p.id,
            "Cancel commitment and release funds",
            [reason],
            (d) => add("releaseOrder", p.id, d),
            ref,
          );
      }
    }
    row(
      "Yearly budget",
      "Year|Total|Unallocated|Committed|Spent|Uncommitted|Used %",
      [
        label,
        rupees(total),
        rupees(unallocated),
        rupees(reserved),
        rupees(spent),
        rupees(total - spent - reserved),
        ((100 * spent) / total).toFixed(2),
      ],
    );
  }
  for (const t of x.events.filter((e) =>
    [
      "fiscal",
      "allocationBudget",
      "purchaseReview",
      "invoiceReview",
      "releaseOrder",
    ].includes(e.kind),
  )) {
    const item = x.events.find((e) => e.id === t.ref);
    row(
      "Financial history",
      "Time IST|Officer|Action|Reference|Decision|Reason",
      [
        stamp(t.at),
        user(x, t.by),
        t.kind,
        item?.v.number || item?.v.item || t.v.category || t.v.year || "—",
        t.v.decision || "Recorded",
        t.v.reason,
      ],
    );
  }
}
