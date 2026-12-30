import type { AttendanceView, Sheet } from "./attendance";
import { monday } from "./timetable";

// Only project fields required by the disconnected page. Keep timing and
// identity inside the encrypted payload, including for read-only entries.
export function offlineWeek(
  view: AttendanceView, current: Sheet, expires: number, now: number,
  pending: Set<string>, describe: (sheet: Sheet) => string,
) {
  if (view.mode === "hod" || now >= expires) throw Error("Unavailable");
  const week = monday(current.date);
  const lessons = view.sheets.filter(s => monday(s.date) === week)
    .sort((a,b) => a.opens - b.opens).map(s => {
      const label = [describe(s), s.room, s.kind].filter(Boolean).join(" · ");
      const summary = { session: s.id, label, opens: s.opens, due: s.due };
      if (view.mode !== "faculty" || !s.available || s.kind === "Cancelled" ||
          s.locked || s.history.length || pending.has(s.id) ||
          s.opens >= expires || now >= s.due) return summary;
      return {
        ...summary, key: crypto.randomUUID(), base: s.base, periods: s.periods,
        roster: s.roster.map(({ id, name, usn }) => ({ id, name, usn })),
      };
    });
  if (!lessons.some(l => l.session === current.id)) throw Error("Unknown class");
  return { week, selected: current.id, lessons, prepared: now };
}
