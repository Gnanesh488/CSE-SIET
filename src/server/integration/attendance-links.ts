import type { Account, Grant } from "../auth/domain";
import { activeGrant, type State } from "../auth/policy";
import { attendanceAccess } from "@/shared/attendance";
import { assessmentAccess } from "@/shared/assessments";
import { studentRecord } from "./student-progress";

type Module = "attendance" | "assessment";
type Pin = { identifier:string; grantId:string; role:Grant["role"]; module:Module };
export type AcademicPins = ReadonlyMap<string,Pin>;

// Read each module separately. A binding in one register never enables the other.
export function academicPins(rows:unknown, module:Module):AcademicPins {
  if (!Array.isArray(rows)) throw Error("Missing academic bindings.");
  const pins=new Map<string,Pin>();
  const roles=["faculty","student","hod"];
  if (module==="assessment") roles.push("coordinator");
  for (const row of rows) {
    const pin=row[module];
    if (pin===undefined) continue;
    if (!pin || typeof pin.grantId!=="string" || !pin.grantId.trim() || pin.grantId.length>128 ||
        !roles.includes(pin.role) || pins.has(row.accountId))
      throw Error("Invalid "+module+" binding.");
    pins.set(row.accountId,{identifier:row.identifier,grantId:pin.grantId,role:pin.role,module});
  }
  return pins;
}

export function permittedRegister(module:Module, state:State, pins:AcademicPins, account:Account, grant:Grant, now:number) {
  const pin=pins.get(account.id);
  const access=module==="attendance" ? attendanceAccess : assessmentAccess;
  if (!pin || pin.module!==module || pin.identifier!==account.identifier || grant.id!==pin.grantId ||
      grant.role!==pin.role || !access(grant) || !activeGrant(account,grant,now)) return false;
  if (grant.role==="hod" || grant.role==="coordinator") return true;
  if (grant.role==="student") return !!studentRecord(state,account.id);
  const matches=state.register?.people.filter(person=>person.kind==="faculty" &&
    person.owner===account.id && !person.archived && person.data.status==="active") ?? [];
  if (matches.length!==1 || !matches[0].data.identifier) return false;
  return !state.register?.people.some(p=>p!==matches[0] && p.kind==="faculty" && !p.archived &&
    p.data.status==="active" && p.data.identifier===matches[0].data.identifier);
}
