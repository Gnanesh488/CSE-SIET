import { activeGrant, CSE, type State } from "../auth/policy";
import type { Actor } from "../records/register";
import { localDay } from "../academics/catalogue";
import { attendance } from "../attendance/service";
import { reports } from "@/shared/attendance";
import { results } from "@/shared/assessments";
import { duties } from "../timetable/engine";
import { context } from "../campus/core";
import { progress, recordsFor, selectedThrough, semesterOf } from "../campus/transcript";

// A record owner comes from the authenticated account, never a URL or form.
// Ambiguous links must be repaired before a student can view a statement.
export function studentRecord(state: State, account: string) {
  const matches = state.register?.people.filter(p => p.owner === account &&
    p.kind === "student" && !p.archived && p.data.status === "active") ?? [];
  const person = matches[0];
  return matches.length === 1 && Number(person.data.semester) >= 3 ? person : null;
}

export function studentProgress(state: State, actor: Actor, now: number) {
  const current = state.accounts.find(account => account.id === actor.account.id);
  if (!current || actor.active.role !== "student" || actor.active.department?.id !== CSE.id ||
      !activeGrant(current, actor.active, now)) return null;
  const person = studentRecord(state, actor.account.id);
  if (!person) return null;
  const today = localDay(now);
  const x = context(state, actor, now, "exams", today);
  if (x.self !== person.id) return null;
  const records = recordsFor(x, person.id);
  const attendanceRows = reports(attendance(state, actor, now, duties), undefined, false).summary;
  const byOffer = new Map(attendanceRows.filter(r => r.student.id === person.id)
    .map(r => [r.sheet.offer, r]));
  const subjects = records.map(r => {
    const selected = selectedThrough(r, Infinity);
    const offers = r.offers.flatMap(id => {
      const course = x.catalog.find(k => k.o.id === id);
      if (!course?.c) return [];
      const c = course.c;
      const ia = results(c).find(m => m.id === person.id);
      if (!ia) return [];
      const a = byOffer.get(id);
      return [{
        name: course.s.data.name, year: course.o.yearLabel, section: course.o.section,
        attendance: a ? {
          total:a.total, attended:a.present, adjusted:a.credited, missing:a.missing,
          actual:a.actual, percent:a.percent, status:a.status, needed:a.needed,
          threshold:a.sheet.threshold, comparison:a.sheet.comparison,
        } : null,
        internal: {
          stage: c.configured ? ia.stage : "Not configured",
          score: ia.result?.score, maximum: c.rules.maximum,
          components:c.components.map(t => ({
            name:t.name, maximum:t.max, stage:t.stage,
            value:t.rows[person.id]?.history.at(-1)?.value ?? "Pending",
          })),
        },
      }];
    });
    return {
      code:r.code, term:r.term, scheme:r.label, offers,
      result:selected ? {
        outcome:selected.v.outcome, grade:selected.v.grade, points:selected.v.points,
        ia:selected.v.ia, see:selected.v.see, credits:selected.v.credits,
        attempt:selected.v.attempt, semester:semesterOf(r, selected),
      } : null,
      excluded:r.excluded,
    };
  });
  // A subject can be registered more than once. Group by scheme identity
  // before dropping internal identifiers, even if two scheme labels coincide.
  const terms = progress(records).map(t => ({
    semester:t.term, scheme:t.label, sgpa:t.sgpa, cgpa:t.cgpa,
    credits:t.semesterCredits, cumulativeCredits:t.cumulativeCredits,
    backlogs:t.failures, pending:t.missing, exclusions:t.excluded,
    subjects: subjects.filter((_,i) => records[i].scheme === t.scheme && records[i].term === t.term),
  }));
  return {today, terms};
}
