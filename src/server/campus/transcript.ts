import { earnedGpa } from "@/shared/academics";
import { ticks } from "@/shared/assessments";
import type { Fields } from "@/shared/records";
import type { Context, Event } from "./core";
import { hash } from "./core";

export function gpa(rows: (Fields | undefined)[], rules: Fields) {
  let credits = 0n,
    points = 0n;
  for (const v of rows) {
    if (!v) return "Incomplete";
    credits += ticks(v.credits);
    points += ticks(v.credits) * ticks(v.points);
  }
  if (!credits) return "Unavailable";
  const scale = Number(rules.scale),
    n = points * 10n ** BigInt(scale),
    d = credits * 10000n,
    q = n / d,
    r = n % d;
  const up =
    rules.round === "Ceiling"
      ? r > 0n
      : rules.round === "Half up"
        ? r * 2n >= d
        : rules.round === "Half even"
          ? r * 2n > d || (r * 2n === d && q % 2n === 1n)
          : false;
  return (Number(q + BigInt(up)) / 10 ** scale).toFixed(scale);
}

// History follows append order. A revaluation replaces the preceding attempt
// in the same offering only, even if another offering was published between them.
function effectiveAttempts(history: Event[]) {
  const superseded = new Set<string>();
  const prior = new Map<string, Event>();
  for (const event of history) {
    const previous = prior.get(event.ref);
    if (previous && event.v.attempt === "Revaluation") superseded.add(previous.id);
    prior.set(event.ref, event);
  }
  return history.filter(e => !superseded.has(e.id));
}

function select(attempts: Event[], repeat: string) {
  if (repeat !== "Best verified") return attempts.at(-1);
  return attempts.reduce<Event | undefined>((best, event) => {
    if (!best) return event;
    const delta = +event.v.points - +best.v.points || +event.v.see - +best.v.see;
    return delta >= 0 ? event : best;
  }, undefined);
}

export function currentResult(history: Event[], repeat: string) {
  return select(effectiveAttempts(history), repeat);
}

export type SubjectRecord = {
  student: string;
  scheme: string;
  label: string;
  term: number;
  code: string;
  rules: Fields;
  offers: string[];
  attempts: Event[];
  latestEntry?: string;
  draft: boolean;
  excluded: boolean;
};

export function exclusionState(x: Context, r: SubjectRecord) {
  const ref = hash([r.student, r.scheme, r.term, r.code]);
  const request = x.last("excludeGpa", ref);
  const review = request && x.last("reviewGpa", request.id);
  const revoked = request && x.last("revokeGpa", request.id);
  const snapshot = hash([[...r.offers].sort(), r.latestEntry]);
  const allowed = r.rules.incomplete === "Approved exclusion" && !r.attempts.length && !r.draft;
  const status = !request ? "None" : revoked ? "Revoked" :
    review?.v.decision === "Reject" ? "Rejected" :
    !allowed || request.v.snapshot !== snapshot ? "Superseded" :
    review?.v.decision === "Approve" ? "Approved" : "Awaiting HOD";
  return { ref, request, review, revoked, status, allowed, snapshot };
}

// Callers select the student from their authorized roster before reading.
export function recordsFor(x: Context, student: string) {
  const groups = new Map<string, SubjectRecord>();
  const byOffer = new Map<string, SubjectRecord>();
  for (const offer of x.offers) {
    if (!offer.seats.some(s => s.student === student)) continue;
    const subject = x.state.courses?.subjects.find(s => s.id === offer.subject);
    const rules = x.state.academics?.entries.find(e => e.id === subject?.scheme)?.data;
    if (!subject || !rules) continue;
    const term = +subject.data.semester, code = subject.data.code;
    const key = JSON.stringify([subject.scheme, term, code]);
    const r: SubjectRecord = groups.get(key) ?? {
      student, term, code, scheme: subject.scheme, label: subject.schemeLabel,
      rules, offers: [], attempts: [], draft: false, excluded: false,
    };
    r.offers.push(offer.id);
    groups.set(key, r);
    byOffer.set(offer.id, r);
  }
  for (const e of x.events) {
    if (e.kind !== "result" || e.v.student !== student) continue;
    const r = byOffer.get(e.ref);
    if (!r) continue;
    r.latestEntry = e.id;
    if (x.last("withdrawResult", e.id)) continue;
    if (x.last("publishResult", e.id)) r.attempts.push(e);
    else r.draft = true;
  }
  for (const r of groups.values()) {
    r.attempts = effectiveAttempts(r.attempts);
    if (r.rules.incomplete === "Approved exclusion")
      r.excluded = exclusionState(x, r).status === "Approved";
  }
  return [...groups.values()];
}

export function semesterOf(r: SubjectRecord, e: Event) {
  return r.rules.gpaPolicy === earnedGpa && e.v.term ? Number(e.v.term) : r.term;
}

export function selectedThrough(r: SubjectRecord, term: number) {
  return select(r.attempts.filter(e => semesterOf(r, e) <= term), r.rules.repeat);
}

export function creditPoints(v: Fields) {
  const product = ticks(v.credits) * ticks(v.points);
  const digits = product.toString().padStart(9, "0");
  return (digits.slice(0,-8) + "." + digits.slice(-8)).replace(/0+$/, "").replace(/\.$/, "");
}

export function progress(records: SubjectRecord[]) {
  const result = [];
  for (const subjects of Map.groupBy(records, r => r.scheme).values()) {
    const { rules, label, scheme } = subjects[0];
    const earnedOnly = rules.gpaPolicy === earnedGpa;
    const terms = new Set(subjects.flatMap(r => [r.term, ...r.attempts.map(e => semesterOf(r, e))]));
    for (const term of [...terms].sort((a,b) => a-b)) {
      const cumulative: (Fields | undefined)[] = [], semester: (Fields | undefined)[] = [];
      const failures: string[] = [], missing: string[] = [], excluded: string[] = [];
      for (const r of subjects) {
        if (r.term > term) continue;
        const v = selectedThrough(r, term)?.v;
        if (!v && r.excluded) {
          excluded.push(r.code);
          continue;
        }
        if (!v) missing.push(r.code);
        if (v?.outcome === "Fail") failures.push(r.code);
        if (!earnedOnly || v?.outcome !== "Fail") cumulative.push(v);
        const sitting = r.attempts.filter(e => semesterOf(r, e) === term);
        if (r.term === term || sitting.length) semester.push(select(sitting, rules.repeat)?.v);
      }
      result.push({
        term, scheme, label, rules, failures, missing, excluded,
        sgpa: gpa(semester, rules), cgpa: gpa(cumulative, rules),
        semesterCredits: credits(semester), cumulativeCredits: credits(cumulative),
      });
    }
  }
  return result;
}

function credits(rows: (Fields | undefined)[]) {
  return Number(rows.reduce((n, v) => n + (v ? ticks(v.credits) : 0n), 0n)) / 10000;
}

export function transcript(x: Context, student: string) {
  const records = recordsFor(x, student);
  const rows = progress(records);
  const mixed = new Set(records.map(r => r.scheme)).size !== 1;
  const failures = records.filter(r => selectedThrough(r, Infinity)?.v.outcome === "Fail")
    .map(r => r.term + " / " + r.code);
  // A GPA-only exception does not satisfy a placement eligibility check.
  const pending = mixed || records.some(r => !r.attempts.length);
  return { pending, failures, cgpa: mixed ? "Unavailable" : rows.at(-1)?.cgpa ?? "Unavailable" };
}
