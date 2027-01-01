import { parseAccounts } from "../auth/domain";
import { current, CSE, privileged, type State } from "../auth/policy";
import { pinnedBindings } from "../auth/supabase";
import type { repository } from "../auth/persistence";
import { attendancePins, permittedAttendance } from "./attendance-links";
import { studentRecord } from "./student-progress";

export function identitySummary(state: State, raw: unknown, now: number) {
  const accounts = new Map(parseAccounts(state.accounts).map(a => [a.identifier, a]));
  const pins = pinnedBindings(raw);
  const attendance=attendancePins(raw);
  const totals = {attendancePins:attendance.size, invalidAttendancePins:0, bindings:pins.size, unmatched:0, unavailable:0, privileged:0,
    studentProfiles:0, invalidStudentLinks:0};
  for (const [identifier, id] of pins) {
    const account = accounts.get(identifier);
    if (!account || account.id !== id) {
      totals.unmatched++;
      continue;
    }
    const grants = current(account,now);
    if (account.temporary || !grants.length) {
      totals.unavailable++;
      continue;
    }
    if (attendance.has(account.id) && !grants.some(g=>permittedAttendance(state,attendance,account,g,now)))
      totals.invalidAttendancePins++;
    if (grants.some(g => privileged(g.role))) totals.privileged++;
    if (grants.some(g => g.role === "student" && g.department?.id === CSE.id)) {
      if (studentRecord(state,account.id)) totals.studentProfiles++;
      else totals.invalidStudentLinks++;
    }
  }
  const ok = !totals.invalidAttendancePins && !totals.unmatched && !totals.unavailable && !totals.invalidStudentLinks;
  return {ok,totals};
}

// Use one immutable revision, with no live provider login or credential output.
export async function inspectIdentityLinks(db: ReturnType<typeof repository>, raw: unknown, now = Date.now()) {
  if (db.revision !== -1) throw Error("Use a fresh storage connection.");
  await db.assertPrivateStorage();
  const state = await db.read();
  if (!state || !db.linked) throw Error("Linked storage required.");
  const revision = db.revision;
  const summary = identitySummary(state,raw,now);
  if (await db.read() !== undefined || db.revision !== revision)
    throw Error("Directory changed during verification.");
  return {revision,...summary};
}
