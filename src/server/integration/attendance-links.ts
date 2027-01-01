import type { Account, Grant } from "../auth/domain";
import { activeGrant, type State } from "../auth/policy";
import { attendanceAccess } from "@/shared/attendance";
import { studentRecord } from "./student-progress";

type AttendancePin = { identifier:string; grantId:string; role:"faculty"|"student"|"hod" };
export type AttendancePins = ReadonlyMap<string,AttendancePin>;

// Call only after validating the provider directory and immutable account IDs.
// Unlisted accounts retain the normal read-only dashboard.
export function attendancePins(rows:unknown) {
  if (!Array.isArray(rows)) throw Error("Missing attendance bindings.");
  const pins=new Map<string,AttendancePin>();
  for (const row of rows) {
    if (row.attendance === undefined) continue;
    const pin=row.attendance;
    if (!pin || typeof pin.grantId!=="string" || !pin.grantId.trim() || pin.grantId.length>128 ||
        !["faculty","student","hod"].includes(pin.role) || pins.has(row.accountId))
      throw Error("Invalid attendance binding.");
    pins.set(row.accountId,{identifier:row.identifier,grantId:pin.grantId,role:pin.role});
  }
  return pins;
}

export function permittedAttendance(state:State, pins:AttendancePins, account:Account, grant:Grant, now:number) {
  const pin=pins.get(account.id);
  if (!pin || pin.identifier!==account.identifier || grant.id!==pin.grantId ||
      grant.role!==pin.role || !attendanceAccess(grant) || !activeGrant(account,grant,now)) return false;
  if (grant.role==="hod") return true;
  if (grant.role==="student") return !!studentRecord(state,account.id);
  const matches=state.register?.people.filter(person=>person.kind==="faculty" &&
    person.owner===account.id && !person.archived && person.data.status==="active") ?? [];
  if (matches.length!==1 || !matches[0].data.identifier) return false;
  return !state.register?.people.some(p=>p!==matches[0] && p.kind==="faculty" && !p.archived &&
    p.data.status==="active" && p.data.identifier===matches[0].data.identifier);
}
