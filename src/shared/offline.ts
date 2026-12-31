import type { AttendanceView, Sheet } from "./attendance";
import { monday } from "./timetable";

// Only project fields required by the disconnected page. Keep timing and
// identity inside the encrypted payload, including for read-only entries.
export function offlineWeek(
  view: AttendanceView, current: Sheet, expires: number, now: number,
  pending: Set<string>, describe: (sheet: Sheet) => string, includeCorrection = false,
) {
  if (view.mode === "hod" || now >= expires) throw Error("Unavailable");
  const week = monday(current.date);
  const lessons = view.sheets.filter(s => monday(s.date) === week)
    .sort((a,b) => a.opens - b.opens).map(s => {
      const label = [describe(s), s.room, s.kind].filter(Boolean).join(" · ");
      const summary = { session: s.id, label, opens: s.opens, due: s.due };
      const correction = includeCorrection && s.id === current.id && s.history.length > 0 && s.opens <= now;
      if (view.mode !== "faculty" || !s.available || s.kind === "Cancelled" ||
          pending.has(s.id) || s.opens >= expires ||
          (!correction && (s.locked || s.history.length || now >= s.due))) return summary;
      return {
        ...summary, correction, key: crypto.randomUUID(), base: s.base, periods: s.periods,
        roster: s.roster.map(({ id, name, usn }) => ({ id, name, usn })),
      };
    });
  if (!lessons.some(l => l.session === current.id)) throw Error("Unknown class");
  return { week, selected: current.id, lessons, prepared: now };
}

// Missing periods in a correction mean "leave unchanged". Only fill them
// from the authenticated online view of the exact version that was prepared.
export function correctionPreview(sheet: Sheet, base: string, changes: Record<string, string>) {
  const current = sheet.history.at(-1)?.marks;
  if (!current || sheet.base !== base) return;
  return Object.fromEntries(sheet.roster.map(({id}) => {
    const mask = changes[id] ?? "";
    return [id, Array.from(current[id] ?? "", (value, i) =>
      mask[i] === "P" || mask[i] === "A" ? mask[i] : value).join("")];
  }));
}
