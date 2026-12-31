import { randomBytes, scryptSync } from "node:crypto";
import { TOTP, Secret } from "otpauth";
import { describe, expect, it } from "vitest";
import { SyntheticStore, type Login } from "@/server/auth/store";
import { CSE, type Delivery } from "@/server/auth/policy";
import { DIRECTORY_LIMIT, parseAccounts, type Account, type Role } from "@/server/auth/domain";
const password = randomBytes(25).toString("hex"),
  salt = randomBytes(16).toString("hex");
const hash = scryptSync(password, salt, 64).toString("hex");
const replacement = randomBytes(24).toString("base64url");
const auth = new TOTP({ secret: new Secret({ size: 20 }) });
function fixture(includeOffice = false) {
  let now = 1800000000000;
  const inbox: Delivery[] = [];
  const roles: Role[] = ["hod", "admin", "faculty", "student"];
  if (includeOffice) roles.push("office");
  const accounts: Account[] = roles.map((role) => ({
    id: role,
    identifier: role.toUpperCase(),
    name: role,
    salt,
    hash,
    totp: auth.secret.base32,
    grants: [{ id: role, role, department: role === "admin" ? null : CSE }],
  }));
  accounts.push({
    ...accounts[2],
    id: "other",
    identifier: "OTHER",
    grants: [
      { id: "other", role: "faculty", department: { ...CSE, id: "other" } },
    ],
  });
  const store = new SyntheticStore(
    accounts,
    () => now,
    (_, messages) => inbox.push(...messages),
  );
  const code = () => auth.generate({ timestamp: now });
  return {
    store,
    inbox,
    code,
    advance: (ms: number) => (now += ms),
    expires: now + 60000,
    login: async (id: string) =>
      success(await store.login(id, password, code())),
  };
}
function success(result: Login) {
  if (!result || typeof result === "string")
    throw Error("Unexpected login rejection");
  return result;
}
const grant = {
  action: "grant",
  identifier: "FACULTY",
  role: "mentor",
  revision: 0,
  reason: "Mentor duty",
  scope: "Batch 1",
};
describe("identity lifecycle", () => {
  it("permits only role-specific temporary assignments and records exactly what changed", async () => {
    const {store,login,expires,advance} = fixture();
    const h = await login("hod");
    const assign = (scope:string) => store.manage(h.token,h.session.csrf,{
      ...grant,role:"coordinator",expires,scope,
    });
    expect(assign("budget:manage")).toBe(false);
    expect(assign("misspelled")).toBe(false);
    expect(assign("exams:manage")).toBe(true);
    const entry = store.directory(h.token)!.audit[0];
    expect(entry).toMatchObject({action:"grant",role:"coordinator",scope:"exams:manage",expires});
    const f = await login("faculty");
    const id = f.session.grants.find(g=>g.scope==="exams:manage")!.id;
    const switched = store.switch(f.token,f.session.csrf,id)!;
    expect(switched.expires).toBe(expires);
    expect(store.campus(f.token,switched.csrf,"exams")).toBeTruthy();
    expect(store.campus(f.token,switched.csrf,"budget")).toBeNull();
    advance(60000);
    expect(store.read(f.token)).toBeNull();
    expect(store.campus(f.token,switched.csrf,"exams")).toBeNull();
    expect(store.directory(h.token)!.accounts.find(t=>t.identifier==="FACULTY")!.roles).toHaveLength(1);
  });
  it("keeps office responsibilities separate and removes only the selected grant", async () => {
    const { store, login, expires } = fixture(true);
    const h = await login("hod");
    const request = (revision: number, scope: string, role = "office") =>
      store.manage(h.token, h.session.csrf, {
        ...grant,
        identifier: "OFFICE",
        revision,
        scope,
        role,
        expires,
      });
    expect(request(0, "budget:manage", "coordinator")).toBe(false);
    expect(request(0, "budget:manage")).toBe(true);
    expect(request(1, "budget:manage")).toBe(false);
    expect(request(1, "documents:manage")).toBe(true);
    const office = await login("office");
    const grantId = office.session.grants.find(
      (g) => g.scope === "budget:manage",
    )!.id;
    expect(
      store.manage(h.token, h.session.csrf, {
        action: "revoke",
        identifier: "OFFICE",
        revision: 2,
        grantId,
        reason: "Reassigned duties",
      }),
    ).toBe(true);
    expect(store.read(office.token)).toBeNull();
    expect((await login("office")).session.grants.map((g) => g.scope)).toEqual([
      undefined,
      "documents:manage",
    ]);
  });
  it("requires MFA and blocks reuse even after sign-out", async () => {
    const { store, login } = fixture();
    expect(await store.login("admin", password)).toBe("mfa");
    const r = await login("admin");
    store.logout(r.token, r.session.csrf);
    expect(
      await store.login(
        "admin",
        password,
        auth.generate({ timestamp: 1800000000000 }),
      ),
    ).toBe("mfa");
  });
  it("denies ordinary users and scopes HOD management to their department", async () => {
    const { store, login, expires } = fixture();
    const user = await login("faculty"),
      hod = await login("hod");
    expect(store.directory(user.token)).toBeNull();
    expect(
      store.manage(user.token, user.session.csrf, { ...grant, expires }),
    ).toBe(false);
    expect(
      store.directory(hod.token)?.accounts.map((x) => x.identifier),
    ).toEqual(["FACULTY", "STUDENT"]);
    for (const identifier of ["OTHER", "HOD", "ADMIN", "STUDENT"])
      expect(
        store.manage(hod.token, hod.session.csrf, {
          ...grant,
          expires,
          identifier,
        }),
      ).toBe(false);
    expect(
      store.manage(hod.token, hod.session.csrf, {
        ...grant,
        role: "admin",
        expires,
      }),
    ).toBe(false);
    expect(store.manage(hod.token, "invalid", { ...grant, expires })).toBe(
      false,
    );
  });
  it("invalidates sessions on grant, rejects stale revisions and expires the role", async () => {
    const { store, login, advance, expires } = fixture();
    const h = await login("hod"),
      before = await login("faculty");
    expect(store.manage(h.token, h.session.csrf, { ...grant, expires })).toBe(
      true,
    );
    expect(store.read(before.token)).toBeNull();
    expect(
      store.manage(h.token, h.session.csrf, { ...grant, role: "lab", expires }),
    ).toBe(false);
    const r = await login("faculty");
    expect(
      store.switch(r.token, r.session.csrf, r.session.grants[1].id)?.active
        .role,
    ).toBe("mentor");
    advance(60000);
    expect(store.read(r.token)).toBeNull();
    expect((await login("faculty")).session.grants).toHaveLength(1);
  });
  it("revokes a temporary grant, records an audit entry and rejects a disabled login", async () => {
    const { store, login, expires } = fixture();
    const h = await login("hod");
    const change = (data: Record<string, unknown>) =>
      store.manage(h.token, h.session.csrf, { ...grant, expires, ...data });
    expect(change({})).toBe(true);
    const r = await login("faculty");
    expect(
      change({
        action: "revoke",
        revision: 1,
        grantId: r.session.grants[1].id,
      }),
    ).toBe(true);
    expect(store.read(r.token)).toBeNull();
    expect(change({ action: "deactivate", revision: 2 })).toBe(true);
    expect(await store.login("faculty", password)).toBeNull();
    expect(store.directory(h.token)?.audit.map((x) => x.action)).toEqual([
      "deactivate",
      "revoke",
      "grant",
    ]);
  });
  it("requires fresh administrator MFA to issue privileged roles and enforces MFA across all contexts", async () => {
    const { store, login, advance, expires, inbox } = fixture();
    const a = await login("admin");
    const assignment = { ...grant, role: "hod", expires: expires + 600000 };
    advance(300000);
    expect(store.manage(a.token, a.session.csrf, assignment)).toBe(false);
    const b = await login("admin");
    expect(store.manage(b.token, b.session.csrf, assignment)).toBe(true);
    expect(inbox[0].kind).toBe("enrollment");
    expect(await store.login("faculty", password)).toBe("mfa");
  });
  it("provisions once, keeps temporary credentials private and enforces a change", async () => {
    const { store, login, inbox } = fixture();
    const a = await login("hod");
    const payload = {
      action: "provision",
      identifier: "SYN-123",
      name: "Dummy",
      role: "student",
      reason: "Admission",
    };
    expect(store.manage(a.token, a.session.csrf, payload)).toBe(true);
    expect(store.manage(a.token, a.session.csrf, payload)).toBe(false);
    const temp = inbox[0].value;
    expect(JSON.stringify(store.directory(a.token))).not.toContain(temp);
    expect(await store.login("SYN-123", temp)).toBe("temporary");
    expect(await store.login("SYN-123", temp, undefined, "short")).toBe("weak");
    expect(
      success(await store.login("SYN-123", temp, undefined, replacement))
        .session.identifier,
    ).toBe("SYN-123");
    expect(await store.login("SYN-123", temp)).toBeNull();
  });
  it("expires, replaces and consumes recovery tokens and revokes existing sessions", async () => {
    const { store, login, inbox, advance } = fixture();
    const r = await login("student");
    store.requestRecovery("unknown");
    expect(inbox).toHaveLength(0);
    store.requestRecovery("student");
    advance(900000);
    expect(store.recover("student", inbox[0].value, replacement)).toBe(false);
    store.requestRecovery("student");
    store.requestRecovery("student");
    expect(store.recover("student", inbox[1].value, replacement)).toBe(false);
    expect(store.recover("student", inbox[2].value, replacement)).toBe(true);
    expect(store.read(r.token)).toBeNull();
    expect(store.recover("student", inbox[2].value, password)).toBe(false);
    expect(await store.login("student", password)).toBeNull();
  });
  it("retains the MFA gate during password recovery", () => {
    const { store, inbox, code } = fixture();
    store.requestRecovery("hod");
    expect(store.recover("hod", inbox[0].value, replacement)).toBe(false);
    expect(store.recover("hod", inbox[0].value, replacement, code())).toBe(
      true,
    );
  });
});

describe("Department directory capacity", () => {
  function cohort(count: number) {
    return Array.from({length:count}, (_, n): Account => ({
      id: "id" + n, identifier: "CSE-" + n, name: "Learner " + n, salt, hash,
      grants: [{ id:"grant" + n, role:"student", department:CSE }],
    }));
  }
  it("validates the future cohort and checks duplicates at the tail", () => {
    const people = cohort(10100);
    expect(parseAccounts(people)).toHaveLength(10100);
    people.at(-1)!.identifier = people[0].identifier;
    expect(() => parseAccounts(people)).toThrow();
    expect(() => parseAccounts(Array(DIRECTORY_LIMIT + 1))).toThrow();
  });
  it("filters before paging and never counts another department's records", async () => {
    const people = cohort(1102);
    people[0].grants[0].role = "hod";
    people[0].totp = auth.secret.base32;
    people[1].grants[0].department = {...CSE, id:"foreign"};
    people.at(-1)!.grants[0].expires = Date.now()+86400000;
    const store = new SyntheticStore(people);
    const {token} = success(await store.login("CSE-0",password,auth.generate()));
    const find = (query:string, page=1, ending=false) => store.directory(token, {query,page,ending})!;
    expect(find("")).toMatchObject({total:1100, pages:22, page:1});
    expect(find("").accounts).toHaveLength(50);
    expect(find("",999).accounts.at(-1)!.identifier).toBe("CSE-1101");
    expect(find(" learner 1101 ").accounts[0].identifier).toBe("CSE-1101");
    expect(find("cse-1").accounts.some(a => a.identifier === "CSE-1")).toBe(false);
    expect(find("",1,true).total).toBe(1);
    expect(JSON.stringify(find(""))).not.toContain(hash);
  });
  it("isolates successful sessions and retains the failed and per-user limits", async () => {
    let now = 1800000000000;
    const accounts = cohort(1100);
    const store = new SyntheticStore(accounts, () => now, undefined, [], async () => "verified");
    for (let i=0;i<200;i++) {
      const {token} = success(await store.login("CSE-"+i,password));
      expect(store.read(token)?.identifier).toBe("CSE-"+i);
    }
    expect(await store.login("CSE-201", password)).toBe("rate-limit");
    now += 300001;
    for (let i=0;i<12;i++) success(await store.login("CSE-201",password));
    expect(await store.login("CSE-201",password)).toBe("rate-limit");
    success(await store.login("CSE-202",password));
    for (let i=0;i<11;i++) expect(await store.login(null,null)).toBeNull();
    expect(await store.login("CSE-203",password)).toBe("rate-limit");
    now += 60001;
    success(await store.login("CSE-203",password));
  });
});
