import type { Grant, Role } from "@/server/auth/domain";

const shared = {
  "academics:prepare": "Prepare academic structure",
  "courses:prepare": "Prepare subjects and allocations",
  "meetings:manage": "Manage department meetings",
  "notices:publish": "Publish circulars",
  "calendar:manage": "Manage the academic calendar",
};

const grievances = {
  "grievances:academic": "Academic grievances",
  "grievances:facilities": "Facilities grievances",
  "grievances:conduct": "Conduct grievances",
  "grievances:other": "Other grievances",
  "grievances:escalate": "Escalated grievances",
  "grievances:surveys": "Feedback surveys",
};

const activities: Partial<Record<Role, Record<string, string>>> = {
  coordinator: {
    ...shared,
    "timetable:prepare": "Prepare timetables and substitutions",
    "assessments:review": "Review internal assessments",
    "exams:manage": "Manage university examinations",
    "parents:verify": "Verify guardian consent",
    "projects:manage": "Coordinate projects",
    "placements:manage": "Coordinate placements",
    "activities:manage": "Coordinate student activities",
    ...grievances,
    "obe:manage": "Manage outcomes and attainment",
    "audit:manage": "Manage academic audits",
    "nba:coordinate": "Coordinate assigned NBA criteria",
    "naac:coordinate": "Coordinate assigned NAAC criteria",
    "reports:review": "Review scheduled reports",
  },
  office: {
    ...shared,
    "records:prepare": "Prepare student and faculty records",
    "documents:manage": "Manage documents and certificates",
    "budget:manage": "Manage department finances",
    "inventory:manage": "Manage department inventory",
  },
  lab: {
    "lab:assigned": "Support assigned laboratories",
    "courses:prepare": shared["courses:prepare"],
  },
};

export function grievanceScope(scope?: string) {
  return !!scope && Object.hasOwn(grievances, scope);
}

export function choices(role: Role) {
  return Object.entries(activities[role] ?? {});
}

export function validResponsibility(role: Role, scope: string) {
  // Mentor, HOD and administrator labels describe the appointment. They do
  // not confer a separate module permission or expand the person's roster.
  if (!scope.trim() || scope.length > 100 || /[\r\n\t]/.test(scope)) return false;
  if (role === "mentor" || role === "admin" || role === "hod") return true;
  return Object.hasOwn(activities[role] ?? {}, scope);
}

export function availableResponsibilities(role: Role, grants: Grant[]) {
  return choices(role).filter(([scope]) => !grants.some(g =>
    g.role === role && g.department?.id === "synthetic-cse" && g.scope === scope));
}

export function responsibilityLabel(role: Role, scope: string) {
  return choices(role).find(([id]) => id === scope)?.[1] ?? scope;
}

export function expiryIST(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return NaN;
  const ms = Date.parse(value + ":00+05:30");
  return Number.isFinite(ms) && new Date(ms + 19800000).toISOString().slice(0,16) === value
    ? ms : NaN;
}
