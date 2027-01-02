export const ROLES = [
  "hod",
  "faculty",
  "student",
  "mentor",
  "coordinator",
  "admin",
  "office",
  "lab",
] as const;
export type Role = (typeof ROLES)[number];
export const ROLE_LABELS: Record<Role, string> = {
  hod: "Head of department",
  faculty: "Faculty",
  student: "Student",
  mentor: "Mentor",
  coordinator: "Coordinator",
  admin: "Super administrator",
  office: "Office staff",
  lab: "Lab staff",
};
export type Department = { id: string; code: string; name: string };
export type Grant = {
  id: string;
  role: Role;
  department: Department | null;
  expires?: number;
  revoked?: number;
  scope?: string;
};
export type Account = {
  id: string;
  identifier: string;
  name: string;
  salt: string;
  hash: string;
  hosted?: { subject: string; salt: string };
  grants: Grant[];
  disabled?: boolean;
  temporary?: boolean;
  totp?: string;
  lastStep?: number;
  revision?: number;
};
export type PublicSession = {
  expires: number;
  name: string;
  identifier: string;
  active: Grant;
  grants: Grant[];
  csrf: string;
};
export function normalizeIdentifier(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toUpperCase();
  return /^[A-Z0-9-]{1,64}$/.test(normalized) ? normalized : null;
}
export function selectGrant(account: Account, id: string): Grant | undefined {
  return account.grants.find((grant) => grant.id === id);
}
export function syntheticEnabled(
  env: Record<string, string | undefined>,
): boolean {
  return env.NODE_ENV === "development" && env.SIET_SYNTHETIC_DEV === "1";
}
export function validOrigin(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return (
      url.origin === value &&
      url.protocol === "http:" &&
      ["127.0.0.1", "localhost"].includes(url.hostname) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}
// Includes inactive accounts retained for history. This is an input ceiling,
// separate from the measured operating capacity of a deployment.
export const DIRECTORY_LIMIT = 12000;
export function parseAccounts(raw: unknown): Account[] {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > DIRECTORY_LIMIT)
    throw new Error("Invalid fixture");
  const accounts = raw as Account[];
  const identifiers = new Set<string>(),
    accountIds = new Set<string>(),
    grantIds = new Set<string>();
  for (const account of accounts) {
    if (
      !account ||
      typeof account.id !== "string" ||
      !account.id ||
      typeof account.name !== "string" ||
      !account.name ||
      typeof account.identifier !== "string" ||
      normalizeIdentifier(account.identifier) !== account.identifier ||
      typeof account.salt !== "string" ||
      !/^[0-9a-f]{32}$/.test(account.salt) ||
      typeof account.hash !== "string" ||
      !/^[0-9a-f]{128}$/.test(account.hash) ||
      (account.hosted !== undefined && (!account.hosted ||
        !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(account.hosted.subject) ||
        !/^[a-f0-9]{32}$/.test(account.hosted.salt))) ||
      !Array.isArray(account.grants) ||
      account.grants.length < 1 ||
      identifiers.has(account.identifier) ||
      accountIds.has(account.id)
    )
      throw new Error("Invalid fixture");
    if (
      (account.disabled !== undefined &&
        typeof account.disabled !== "boolean") ||
      (account.temporary !== undefined &&
        typeof account.temporary !== "boolean") ||
      (account.totp !== undefined && !/^[A-Z2-7]{32}$/.test(account.totp)) ||
      (account.lastStep !== undefined &&
        !Number.isSafeInteger(account.lastStep))
    )
      throw new Error("Invalid identity");
    identifiers.add(account.identifier);
    accountIds.add(account.id);
    for (const grant of account.grants) {
      if (
        !grant ||
        (grant.expires !== undefined && !Number.isSafeInteger(grant.expires)) ||
        (grant.scope !== undefined && (typeof grant.scope !== "string" ||
          !grant.scope.trim() || grant.scope.length > 100)) ||
        (grant.revoked !== undefined && !Number.isSafeInteger(grant.revoked)) ||
        typeof grant.id !== "string" ||
        !grant.id ||
        grantIds.has(grant.id) ||
        !ROLES.includes(grant.role) ||
        (grant.role === "admin"
          ? grant.department !== null
          : !grant.department ||
            ![
              grant.department.id,
              grant.department.code,
              grant.department.name,
            ].every((x) => typeof x === "string" && x.length > 0))
      )
        throw new Error("Invalid grant");
      grantIds.add(grant.id);
    }
  }
  return accounts;
}
