import type { Grant } from "@/server/auth/domain";
export function assessmentAccess(g: Grant) {
  if (g.department?.id !== "synthetic-cse") return null;
  if (
    g.role === "hod" ||
    (g.role === "coordinator" && g.scope === "assessments:review")
  )
    return "review";
  return g.role === "faculty" || g.role === "student" ? g.role : null;
}
export const kinds = [
  "Internal test",
  "Assignment",
  "Quiz",
  "Seminar",
  "Presentation",
  "Lab record",
  "Practical",
  "Project",
  "Custom",
];
export const statuses = ["Absent", "Pending", "Exempted"];
export const attempts = ["Regular", "Makeup", "Improvement"];
export type Rules = {
  scheme: string;
  method: string;
  pattern: string;
  count: number;
  round: string;
  scale: number;
  maximum: string;
  minimum: string;
};
export type Definition = {
  name: string;
  kind: string;
  part: string;
  max: string;
  due: string;
};
export type Entry = { value: string; attempt: string };
export type Revision = Entry & {
  source?: string;
  at: number;
  by: string;
  reason: string;
};
export type Cell = { history: Revision[]; draft?: Entry; editable: boolean };
export type RequestItem = {
  id: string;
  student: string;
  at: number;
  by: string;
  reason: string;
  proposed: Entry;
  status: "Pending" | "Approved" | "Rejected" | "Superseded";
  decision?: string;
};
export type Component = Definition & {
  index: number;
  stage: "Open" | "Locked" | "Published";
  rows: Record<string, Cell>;
  requests: RequestItem[];
  events: { by: string; action: string; at: number; reason: string }[];
};
export type Person = { id: string; name: string; usn: string; lab: string };
export type Course = {
  id: string;
  title: string;
  base: string;
  rules: Rules;
  parts: string[];
  end: string;
  start: string;
  closed: boolean;
  configured: boolean;
  students: Person[];
  components: Component[];
};
export type View = {
  mode: "review" | "student" | "faculty";
  today: string;
  courses: Course[];
};
export const current = (c: Component, id: string) => c.rows[id]?.history.at(-1);
export const decimal = /^(0|[1-9]\d{0,3})(\.\d{1,4})?$/;
export const blank = (): Entry => ({ value: "", attempt: "Regular" });
export const isScore = (value: string) => decimal.test(value);
export const ticks = (s: string) =>
  BigInt(s.split(".")[0]) * 10000n +
  BigInt((s.split(".")[1] ?? "").padEnd(4, "0"));
export function assessmentGroups(pattern: string, count: number) {
  const groups = [];
  for (const token of pattern.split(",")) {
    const match = /^([1-9]\d{0,2})\/([1-9]\d{0,2})@([0-9.]+)$/.exec(
      token.trim(),
    );
    if (
      !match ||
      +match[1] > +match[2] ||
      !isScore(match[3]) ||
      ticks(match[3]) === 0n
    )
      return null;
    groups.push({ best: +match[1], size: +match[2], weight: ticks(match[3]) });
  }
  if (
    groups.reduce((n, x) => n + x.size, 0) !== count ||
    groups.reduce((n, x) => n + x.weight, 0n) !== 1000000n
  )
    return null;
  return groups;
}
// Keep ratios exact until the scheme's final rounding step.
export function calculate(r: Rules, items: { max: string; value: string }[]) {
  if (items.length !== r.count || !items.length) return null;
  const weights = r.pattern.split(",").map((v) => v.trim());
  if (
    r.method === "Weighted" &&
    (weights.length !== items.length ||
      weights.some((w) => !isScore(w) || ticks(w) <= 0n) ||
      weights.reduce((n, w) => n + ticks(w), 0n) !== 1000000n)
  )
    return null;
  if (
    r.method === "Best of N" &&
    (!Number.isInteger(+r.pattern) || +r.pattern < 1 || +r.pattern > r.count)
  )
    return null;
  let terms: { num: bigint; den: bigint; weight: bigint; index: number }[] = [];
  for (const [i, item] of items.entries()) {
    const { max, value } = item;
    if (value === "Exempted") continue;
    if (
      (value !== "Absent" && !isScore(value)) ||
      !isScore(max) ||
      ticks(max) <= 0n
    )
      return null;
    const num = value === "Absent" ? 0n : ticks(value),
      den = ticks(max);
    if (num > den) return null;
    terms.push({
      index: i,
      num,
      den,
      weight: r.method === "Weighted" ? ticks(weights[i]) : 1n,
    });
  }
  if (!terms.length) return null;
  if (r.method === "Grouped best of N") {
    const groups = assessmentGroups(r.pattern, r.count);
    if (!groups) return null;
    let offset = 0;
    const combined: typeof terms = [];
    for (const group of groups) {
      const ranked = terms
        .filter((x) => x.index >= offset && x.index < offset + group.size)
        .sort((a, b) => Number(b.num * a.den - a.num * b.den));
      if (ranked.length < group.best) return null;
      let num = 0n,
        den = 1n;
      for (const t of ranked.slice(0, group.best)) {
        num = num * t.den + t.num * den;
        den *= t.den;
      }
      combined.push({
        index: offset,
        num,
        den: den * BigInt(group.best),
        weight: group.weight,
      });
      offset += group.size;
    }
    terms = combined;
  }
  if (r.method === "Best of N") {
    if (terms.length < Number(r.pattern)) return null;
    terms.sort((a, b) => Number(b.num * a.den - a.num * b.den));
    terms.length = Number(r.pattern);
  }
  let numerator = 0n,
    denominator = 1n,
    totalWeight = 0n;
  for (const term of terms) {
    numerator = numerator * term.den + term.num * term.weight * denominator;
    denominator *= term.den;
    totalWeight += term.weight;
  }
  const scaling = 10n ** BigInt(r.scale);
  numerator *= ticks(r.maximum) * scaling;
  denominator *= totalWeight * 10000n;
  let units = numerator / denominator;
  const rem = numerator % denominator;
  if (
    (r.round === "Ceiling" && rem > 0n) ||
    (r.round === "Half up" && rem * 2n >= denominator) ||
    (r.round === "Half even" &&
      (rem * 2n > denominator ||
        (rem * 2n === denominator && units % 2n === 1n)))
  )
    units++;
  const max = ticks(r.maximum);
  const capped = units * 10000n > max * scaling;
  const score = capped
    ? r.maximum
    : String(units / scaling) +
      (r.scale ? "." + String(units % scaling).padStart(r.scale, "0") : "");
  return {
    score,
    eligible: capped
      ? max >= ticks(r.minimum)
      : units * 10000n >= ticks(r.minimum) * scaling,
  };
}
export function results(course: Course) {
  return course.students.map((p) => {
    const entries = course.components.map((c) => ({
      max: c.max,
      value: current(c, p.id)?.value ?? "",
    }));
    const result = calculate(course.rules, entries);
    const stage = !result
      ? "Incomplete"
      : course.components.every((c) => c.stage === "Published")
        ? "Published"
        : course.components.every((c) => c.stage !== "Open")
          ? "Locked"
          : "Provisional";
    return { ...p, entries, result, stage };
  });
}
export function statistics(course: Course) {
  const rows = results(course),
    complete = rows.flatMap((x) => (x.result ? [x.result] : []));
  const scores = complete.map((x) => Number(x.score)),
    count = scores.length;
  const passed = complete.filter((x) => x.eligible).length;
  return {
    rows,
    count,
    passed,
    average: count
      ? (scores.reduce((a, b) => a + b, 0) / count).toFixed(2)
      : "—",
    highest: count ? Math.max(...scores).toString() : "—",
    pass: count ? ((100 * passed) / count).toFixed(1) + "%" : "—",
    fail: count ? ((100 * (count - passed)) / count).toFixed(1) + "%" : "—",
  };
}
