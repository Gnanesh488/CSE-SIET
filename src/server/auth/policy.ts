import { availableResponsibilities, choices } from "@/shared/responsibilities";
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
// Match the full active grant, including the lifetime and scope, when a
// service receives an actor outside the normal session lookup.
export function activeGrant(account: Account, active: Grant, now: number) {
  return !account.temporary && active.revoked === undefined &&
    current(account, now).some(g => g.id === active.id && g.role === active.role &&
      g.department?.id === active.department?.id && g.scope === active.scope &&
      g.expires === active.expires);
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
      return availableResponsibilities("office", grants).length ? ["office"] : [];
    return [];
  }
  const options: Role[] =
    actor.role === "admin" ? [...delegable, "hod", "admin"] : delegable;
  return options.filter(role => {
    if (choices(role).length && !availableResponsibilities(role, grants).length) return false;
    return role === "office" || role === "coordinator" || !grants.some(g => g.role === role);
  });
}
export type Audit = {
  at: number;
  actor: string;
  action: string;
  subject: string;
  reason: string;
  role?: Role;
  department?: string;
  scope?: string;
  expires?: number;
};
const identityActions = new Set([
  "provision", "bulk-provision", "grant", "revoke", "deactivate", "reset", "first-login", "recovery",
]);

export function directoryHistory(audit: Audit[], viewer: Grant) {
  if (!privileged(viewer.role)) return [];
  return audit.filter(e => identityActions.has(e.action) && (
    viewer.role === "admin" ||
    (viewer.department?.id === CSE.id && e.department === CSE.id &&
      e.role !== "admin" && e.role !== "hod")
  )).slice(-20).reverse();
}
export type DirectoryFilter = { page: number; query: string; ending: boolean };
export type Directory = DirectoryFilter & {
  total: number;
  pages: number;
  asOf: number;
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
