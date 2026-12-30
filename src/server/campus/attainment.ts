import { lines, type Context, type Course, type Event } from "./core";
import { requireThat as check } from "../records/register";
import { currentResult } from "./exams";
import type { Fields } from "@/shared/records";
export const bloom = ["Remember", "Understand", "Apply", "Analyze", "Evaluate", "Create"];
export const kinds = ["IA question", "Assignment", "Quiz", "Lab experiment", "SEE question", "Component", "SEE"];
export const pct = (n: number | null) => n === null ? "Pending" : n.toFixed(2) + "%";
const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
const mean = (ns: number[]) => ns.length ? sum(ns) / ns.length : null;
export function codes(s: string, prefix: string) {
  const ids = lines(s).map(line => line.split(":")[0].trim());
  check(ids.length > 0 && ids.length <= 60 && new Set(ids).size === ids.length && lines(s).every(l => new RegExp("^(" + prefix + ")[1-9]\\d*:\\s*\\S").test(l)), "Give unique numbered definitions, one per line, such as PO1: Apply knowledge.");
  return ids;
}
export function matrix(s: string, source: string[], dest: string[], scale: number) {
  const used = new Set<string>();
  const result = lines(s).map(line => {
    const parts = line.split(",").map(t => t.trim()),
      [from, to, d] = parts,
      key = from + "/" + to;
    check(parts.length === 3 && source.includes(from) && dest.includes(to) && /^[1-9]\d?$/.test(d) && +d <= scale && !used.has(key), "Check the outcome codes, strength and duplicate links.");
    used.add(key);
    return {
      from,
      to,
      strength: +d
    };
  });
  check(source.every(c => result.some(r => r.from === c)), "Map every source outcome.");
  return result;
}
export function validateProgram(v: Fields) {
  const dest = codes(v.program, "PO|PSO"),
    peo = codes(v.peo, "PEO");
  check(dest.some(k => k.startsWith("PO")) && dest.some(k => k.startsWith("PSO")), "Define PO and PSO codes.");
  check(Number.isInteger(+v.scale) && +v.scale >= 1 && +v.scale <= 99, "Use an integer mapping scale from 1 to 99.");
  matrix(v.peoMap, peo, dest.filter(k => k.startsWith("PO")), +v.scale);
  const cut = v.levels.split(",").map(t => t.trim());
  check(cut.length >= 1 && cut.length <= 10 && cut.every((t, i) => /^\d{1,3}(\.\d{1,2})?$/.test(t) && +t <= 100 && +t > (i ? +cut[i - 1] : 0)), "Use ascending level thresholds up to 100.");
  check(+v.direct >= 0 && +v.target > 0 && +v.target <= 100 && +v.pass > 0 && +v.pass <= 100 && +v.direct <= 100, "Check percentages.");
}
export type Item = {
  label: string;
  kind: string;
  co: string;
  max: number;
  source: string;
};
export function readItems(s: string, cos: string[], k: Course) {
  const labels = new Set<string>(),
    sources = new Set<string>();
  const items = lines(s).map(line => {
    const parts = line.split(",").map(t => t.trim());
    const [co, kind, label, arg] = parts;
    check(parts.length === 4 && cos.includes(co) && kinds.includes(kind) && label && label.length <= 80 && !labels.has(label.toLowerCase()), "Use CO, type, unique label and maximum or component number.");
    labels.add(label.toLowerCase());
    const component = kind === "Component" ? k.c?.components.find(c => String(c.index + 1) === arg) : undefined;
    if (kind === "Component") check(component, "Check the IA component number.");
    if (kind === "SEE") check(arg === "total", "Use total for a complete SEE score.");
    const max = component ? +component.max : kind === "SEE" ? +k.s.data.see : +arg;
    const source = component ? "IA" + component.index : kind === "SEE" ? "SEE" : "";
    check(!source || !sources.has(source), "Do not count a component twice.");
    if (source) sources.add(source);
    check((source || /^\d{1,4}(\.\d{1,4})?$/.test(arg)) && max > 0 && max <= 10000, "Check the maximum marks.");
    return {
      co,
      kind,
      label,
      max,
      source
    };
  });
  check(items.length <= 100 && cos.every(c => items.some(i => i.co === c)), "Map each CO to at least one assessment, up to 100 items.");
  check(!sources.has("SEE") || !items.some(i => i.kind === "SEE question"), "Choose SEE total or question marks, not both.");
  return items;
}
export function itemValue(x: Context, k: Course, plan: Event, item: Item, index: number, id: string) {
  if (item.source === "SEE") return currentResult(x.all("result", k.o.id).filter(e => e.v.student === id && x.last("publishResult", e.id)), k.rules.repeat)?.v.see;
  if (item.source) {
    const c = k.c?.components.find(t => "IA" + t.index === item.source);
    return c?.stage === "Published" ? c.rows[id]?.history.at(-1)?.value : undefined;
  }
  return x.last("outcomeScore", plan.id + "/" + index + "/" + id)?.v.score;
}
export function weighted(values: {
  value: number | null;
  weight: number;
}[]) {
  if (!values.length || values.some(t => t.value === null)) return null;
  return sum(values.map(t => t.value! * t.weight)) / sum(values.map(t => t.weight));
}
export function combine(d: number | null, i: number | null, p: number) {
  if (p === 100) return d;
  if (p === 0) return i;
  return d === null || i === null ? null : (d * p + i * (100 - p)) / 100;
}
export function analysis(value: number | null, v: Fields) {
  const gap = value === null ? null : Math.max(0, +v.target - value);
  return {
    level: value === null ? "—" : String(v.levels.split(",").filter(t => value + 1e-9 >= +t).length),
    gap: gap === null ? "—" : gap.toFixed(2),
    status: gap === null ? "Incomplete" : gap < 1e-9 ? "Met" : "Action required"
  };
}
export function calculateCO(rows: {
  id: string;
  marks: (string | undefined)[];
}[], items: Item[], v: Fields, indirect: number | null) {
  let missing = 0;
  const students = rows.map(r => {
    let score = 0,
      max = 0,
      complete = true;
    items.forEach((item, i) => {
      const value = r.marks[i];
      if (value === "Exempted") return;
      if (value === "Absent") {
        max += item.max;
        return;
      }
      if (!value || !Number.isFinite(+value) || +value < 0 || +value > item.max) {
        missing++;
        complete = false;
        return;
      }
      score += Math.round(+value * 10000);
      max += item.max;
    });
    return {
      id: r.id,
      value: complete && max ? score / Math.round(max * 10000) * 100 : null
    };
  });
  const valid = students.flatMap(s => s.value === null ? [] : [s.value]);
  const direct = missing ? null : mean(valid.map(t => v.method === "Threshold" ? t + 1e-9 >= +v.pass ? 100 : 0 : t));
  const actual = combine(direct, indirect, +v.direct);
  return {
    students,
    direct,
    indirect,
    actual,
    missing,
    eligible: valid.length,
    ...analysis(actual, v)
  };
}
export type Result = ReturnType<typeof calculateCO> & {
  co: string;
};
export type Snapshot = {
  rows: Result[];
  matrix: ReturnType<typeof matrix>;
  subject: string;
  year: string;
  section: string;
  scheme: string;
  program: string;
  items: Item[];
  inputs: string[][];
};
export function locked(x: Context, offer: string) {
  const e = x.last("attainmentLock", offer);
  return e ? JSON.parse(e.v.snapshot) as Snapshot : undefined;
}
export function programScores(list: Snapshot[], dest: string[], v: Fields) {
  return dest.map(code => {
    const mapped = list.flatMap(s => s.matrix.filter(t => t.to === code).map(t => ({
      weight: t.strength,
      value: s.rows.find(r => r.co === t.from)?.actual ?? null
    })));
    const value = weighted(mapped);
    return {
      code,
      value,
      count: mapped.length,
      ...analysis(value, v)
    };
  });
}
