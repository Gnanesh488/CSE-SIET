import type { Register } from "../records/register";
import { type Account, type Grant, type Role } from "./domain";

export function current(account: Account, now: number) {
  return account.disabled
    ? []
    : account.grants.filter(
        (g) =>
          g.revoked === undefined &&
          (g.expires === undefined || now < g.expires),
      );
}
export function privileged(role: Role) {
  return role === "admin" || role === "hod";
}
export function manages(actor: Grant, target: Account, now: number) {
  if (actor.role === "admin") return true;
  const grants = current(target, now);
  return (
    actor.role === "hod" &&
    !!actor.department &&
    grants.length > 0 &&
    grants.every(
      (g) => g.department?.id === actor.department?.id && !privileged(g.role),
    )
  );
}
// Sandbox identity catalogue. Department and authority come from server state.
export const CSE = {
  id: "synthetic-cse",
  code: "CSE",
  name: "Computer Science & Engineering",
};
export const delegable: Role[] = ["mentor", "coordinator", "lab", "office"];
export function allowedRoles(
  actor: Grant,
  account: Account,
  now: number,
): Role[] {
  if (account.disabled || !manages(actor, account, now)) return [];
  const grants = current(account, now);
  if (
    !grants.some((g) => g.role === "faculty" && g.department?.id === CSE.id)
  ) {
    // Existing office staff may be assigned additional office duties only.
    if (
      grants.some(
        (g) =>
          g.role === "office" &&
          g.department?.id === CSE.id &&
          g.expires === undefined,
      )
    )
      return ["office"];
    return [];
  }
  const options: Role[] =
    actor.role === "admin" ? [...delegable, "hod", "admin"] : delegable;
  return options.filter(
    (role) =>
      role === "office" ||
      role === "coordinator" ||
      !grants.some((g) => g.role === role),
  );
}
export type Audit = {
  at: number;
  actor: string;
  action: string;
  subject: string;
  reason: string;
  role?: Role;
  department?: string;
};
export type Directory = {
  accounts: {
    identifier: string;
    name: string;
    disabled: boolean;
    revision: number;
    roles: Grant[];
    options: Role[];
    editable: boolean;
  }[];
  audit: Audit[];
};
export type State = {
  reporting?: import("../reports/service").Archive;
  campus?: import("../campus/core").Archive;
  accounts: Account[];
  audit: Audit[];
  register?: Register;
  calendar?: import("@/shared/timetable").Calendar;
  attendance?: import("../attendance/service").Ledger;
  assessments?: import("../assessments/service").Gradebook;
  courses?: import("@/shared/courses").CourseState;
  academics?: import("@/shared/academics").Catalogue;
};
export type Delivery = {
  identifier: string;
  kind: "temporary" | "recovery" | "enrollment";
  value: string;
};
