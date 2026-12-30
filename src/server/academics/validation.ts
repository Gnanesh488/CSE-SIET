import { assessmentGroups } from "@/shared/assessments";
import {
  groups, standardGpa,
  weekdays,
  categories,
  teachingDays,
  approved,
  type Kind,
  type Edition,
} from "@/shared/academics";
import type { Fields } from "@/shared/records";
import { requireThat as check } from "../records/register";
import { normalizeIdentifier } from "../auth/domain";

function isDate(v: string) {
  return (
    /^(19|20|21)\d\d-\d\d-\d\d$/.test(v) &&
    Number.isFinite(Date.parse(v)) &&
    new Date(v).toISOString().slice(0, 10) === v
  );
}
const decimal = /^(0|[1-9]\d{0,3})(\.\d{1,4})?$/;
const list = (v: string) => v.split(",").map((s) => s.trim());
function unique(items: string[]) {
  return items.length === new Set(items).size;
}
export function plain(v: unknown, limit = 120, lines = false) {
  check(
    typeof v === "string" &&
      v.trim().length <= limit &&
      !(lines ? /[\x00-\x09\x0b-\x1f\x7f]/ : /[\x00-\x1f\x7f]/).test(v),
    "Use plain text within the field length limit.",
  );
  return v.trim();
}
function calendar(d: Fields, entries: Edition[]) {
  check(
    d.start <= d.oddStart &&
      d.oddStart < d.oddEnd &&
      d.oddEnd < d.evenStart &&
      d.evenStart < d.evenEnd &&
      d.evenEnd <= d.end &&
      Date.parse(d.end) - Date.parse(d.start) < 400 * 86400000,
    "Check the year dates and non-overlapping odd and even terms.",
  );
  check(
    !entries.some(
      (e) =>
        e.kind === "year" &&
        e.code !== d.code &&
        approved(entries, "year", e.code)?.id === e.id &&
        e.data.start <= d.end &&
        e.data.end >= d.start,
    ),
    "An approved academic year already covers these dates.",
  );
  const days = list(d.week);
  check(
    days.every((s) => weekdays.includes(s)) && unique(days),
    "Select working days.",
  );
  d.week = weekdays.filter((x) => days.includes(x)).join(",");
  const used = new Set<string>();
  for (const k of ["holidays", "extra"]) {
    const lines = d[k]
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    for (const line of lines) {
      const date = line.split(" ")[0];
      check(
        isDate(date) && date >= d.start && date <= d.end && !used.has(date),
        "Each exception needs a unique date within the year.",
      );
      if (k === "extra")
        check(
          !days.includes(weekdays[(new Date(date).getUTCDay() + 6) % 7]),
          "Extra dates must be outside the normal working week.",
        );
      used.add(date);
    }
    d[k] = lines.sort().join("\n");
  }
  check(
    teachingDays(d, "odd") && teachingDays(d, "even"),
    "Each term needs a teaching day.",
  );
}
function scheme(d: Fields) {
  check(
    +d.threshold <= 100 &&
      !(d.comparison === "Strictly above" && +d.threshold === 100),
    "Choose an attainable attendance threshold up to 100%.",
  );
  for (const [i, label] of categories.entries()) {
    const ia = +d["ia" + i],
      see = +d["see" + i],
      count = +d["count" + i],
      method = d["method" + i],
      pattern = d["pattern" + i];
    check(
      ia > 0 &&
        +d["pass" + i] <= ia &&
        +d["exam" + i] <= see &&
        +d["overall" + i] <= Math.round((ia + see) * 10000) / 10000,
      label + " marks must fit the configured maxima.",
    );
    check(count > 0 && count <= 100, label + " needs 1 to 100 assessments.");
    if (method === "Best of N")
      check(
        /^[1-9]\d{0,2}$/.test(pattern) && +pattern <= count,
        label + " best count exceeds the assessment count or is invalid.",
      );
    if (method === "Grouped best of N")
      check(
        assessmentGroups(pattern, count),
        label + " groups must cover all components and total 100%.",
      );
    if (method === "Average")
      check(!pattern, label + " average needs an empty pattern.");
    if (method === "Weighted") {
      const weights = list(pattern);
      check(
        weights.length === count &&
          weights.every((w) => decimal.test(w) && +w > 0) &&
          weights.reduce((sum, w) => sum + Math.round(+w * 10000), 0) ===
            1000000,
        label + " weights must be positive and total 100%.",
      );
    }
  }
  const bands = d.bands.split("\n").map(list);
  let last = 101,
    fail = false;
  const codes = new Set<string>();
  for (const [index, band] of bands.entries()) {
    const [min, grade, points, result] = band;
    check(
      band.length === 4 &&
        decimal.test(min) &&
        +min <= 100 &&
        +min < last &&
        /^[A-Z0-9+-]{1,12}$/i.test(grade) &&
        !codes.has(grade.toUpperCase()) &&
        decimal.test(points) &&
        +points <= 10 &&
        (result !== "fail" || +points === 0) &&
        ["pass", "fail"].includes(result) &&
        (!fail || result === "fail"),
      "Check grade band " +
        (index + 1) +
        ". Use descending thresholds, unique codes, 0–10 points and zero for failures.",
    );
    codes.add(grade.toUpperCase());
    last = +min;
    fail = result === "fail";
  }
  check(
    last === 0 && fail && bands[0][3] === "pass",
    "Start with a passing band and end at a failing 0%.",
  );
  const targets = list(d.targets);
  check(
    +d.scale <= 6 && unique(targets) && targets.every((v) => /^[3-8]$/.test(v)),
    "Use 0–6 decimal places and unique CSE semester targets from 3 to 8.",
  );
  d.targets = targets.join(",");
}
export function validate(kind: Kind, input: unknown, entries: Edition[]) {
  check(
    input && typeof input === "object" && !Array.isArray(input),
    "Missing academic fields.",
  );
  const columns = groups[kind].flatMap((g) => g.fields);
  check(
    Object.keys(input).every((k) => columns.some((f) => f.key === k)),
    "Unexpected academic field.",
  );
  const d: Fields = {};
  for (const f of columns) {
    const lines = f.type === "textarea";
    const v = plain(
      (input as Fields)[f.key] ?? (f.key === "gpaPolicy" ? standardGpa : ""),
      lines ? 4000 : f.key.startsWith("pattern") ? 900 : 120,
      lines,
    );
    const message = "Check " + f.label + ".";
    check(v || f.optional, message);
    if (f.options) check(f.options.includes(v), message);
    if (f.type === "date") check(isDate(v), message);
    if (f.type === "decimal") check(decimal.test(v), message);
    if (f.type === "numeric") check(/^(0|[1-9]\d{0,3})$/.test(v), message);
    d[f.key] = v;
  }
  d.code = d.code.toUpperCase();
  check(
    /^[A-Z0-9][A-Z0-9._ /()-]{0,63}$/.test(d.code),
    "Use a short alphanumeric code or label.",
  );
  if (kind === "year") calendar(d, entries);
  if (kind === "scheme") scheme(d);
  if (kind === "batch" || kind === "handover")
    check(+d.year >= 1900 && +d.year <= 2199, "Check the admission year.");
  if (kind === "batch") {
    const sections = list(d.sections.toUpperCase());
    check(
      sections.every((s) => /^[A-Z0-9-]{1,12}$/.test(s)) && unique(sections),
      "Use unique section codes.",
    );
    d.sections = sections.join(",");
    const regulation = entries.find(
      (e) =>
        e.kind === "scheme" && e.id === d.scheme && e.status === "approved",
    );
    check(
      regulation &&
        regulation.data.effective <= d.effective &&
        d.effective.slice(0, 4) >= d.year,
      "Select an approved scheme effective on the batch assignment date.",
    );
  }
  if (kind === "handover") {
    check(
      normalizeIdentifier(d.code) &&
        normalizeIdentifier(d.admission) &&
        /^[A-Z0-9-]{1,12}$/i.test(d.section),
      "Check student ID, admission number and section.",
    );
    for (const k of ["batch", "section", "scheme", "admission"])
      d[k] = d[k].toUpperCase();
  }
  return d;
}
