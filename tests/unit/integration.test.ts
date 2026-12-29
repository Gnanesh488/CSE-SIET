import { it, expect, describe } from "vitest";
import { randomBytes, scryptSync } from "node:crypto";
import { Secret, TOTP } from "otpauth";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { SyntheticStore } from "@/server/auth/store";
import { CSE, type State, type Delivery } from "@/server/auth/policy";
import { overview, assignMentor } from "@/server/integration/overview";
import { empty, type Actor } from "@/server/records/register";
import type { Role } from "@/server/auth/domain";
const now = Date.parse("2026-10-05T09:30:00Z");
const password = randomBytes(28).toString("base64url"),
  salt = randomBytes(16).toString("hex"),
  hash = scryptSync(password, salt, 64).toString("hex");
const auth = new TOTP({ secret: new Secret({ size: 20 }) });
function actor(role: Role): Actor {
  const active = { id: role, role, department: role === "admin" ? null : CSE };
  return {
    active,
    account: {
      id: role,
      name: "Demo " + role,
      identifier: "SYN-" + role.toUpperCase(),
      totp: role === "hod" ? auth.secret.base32 : undefined,
      grants: [active],
      hash,
      salt,
    },
  };
}
function fixture() {
  const head = actor("hod"),
    faculty = actor("faculty"),
    mentor = actor("mentor");
  mentor.account = faculty.account;
  faculty.account.grants.push(mentor.active);
  const register = empty();
  for (const id of ["F1", "S1", "S2"]) {
    const staff = id === "F1";
    register.people.push({
      id,
      revision: 1,
      history: [],
      owner: staff ? faculty.account.id : undefined,
      kind: staff ? "faculty" : "student",
      data: {
        status: "active",
        name: "Demo " + id,
        identifier: id,
        semester: "3",
        section: "A",
        mentor: "F1",
      },
      contact: { mobile: "restricted-mobile" },
    });
  }
  const state: State = {
    accounts: [head.account, faculty.account],
    audit: [],
    register,
  };
  return { state, register, head, faculty, mentor };
}
describe("P1 integration", () => {
  it("requires an explicit HOD assignment, honors expiry, and never treats imported text as authority", () => {
    const { state, head, mentor, faculty } = fixture();
    const read = () => overview(state, mentor, now);
    expect(read().mentees).toEqual([]);
    const assign = {
      grant: mentor.active.id,
      students: [{ id: "S1", revision: 1 }],
      reason: "Reviewed assignment",
    };
    expect(() => assignMentor(state, faculty, assign, now)).toThrow();
    assignMentor(state, head, assign, now);
    expect(read().mentees).toEqual(["S1 · Demo S1"]);
    expect(JSON.stringify(read())).not.toMatch(/restricted-mobile|Demo S2/);
    expect(() => assignMentor(state, head, assign, now)).toThrow();
    mentor.active.expires = now;
    expect(read().mentees).toEqual([]);
  });
  it("returns no academic summaries for unscoped roles and other departments", () => {
    const { state } = fixture();
    for (const role of [
      "admin",
      "office",
      "coordinator",
      "student",
      "faculty",
      "lab",
      "mentor",
    ] as const) {
      const summary = overview(state, actor(role), now);
      expect(summary.unlinked).toEqual([]);
      expect(JSON.stringify(summary)).not.toMatch(/Demo S1|restricted-mobile/);
    }
    const foreign = actor("hod");
    foreign.active.department = { ...CSE, id: "other" };
    expect(overview(state, foreign, now).students).toEqual([]);
  });
  it("atomically provisions linked accounts from records with separate first-login secrets", async () => {
    const { state, register } = fixture();
    const deliveries: Delivery[] = [];
    const store = new SyntheticStore(
      state.accounts,
      () => now,
      (_s, m) => deliveries.push(...m),
      [],
      undefined,
      register,
    );
    const login = await store.login(
      "SYN-HOD",
      password,
      auth.generate({ timestamp: now }),
    );
    if (!login || typeof login === "string") throw Error("HOD sign-in failed");
    const { token, session } = login;
    const records = store.overview(token, session.csrf)!.unlinked;
    expect(records).toHaveLength(2);
    const b = { action: "provision", records, reason: "Checked records" };
    expect(() => store.updateOverview(token, "wrong", b)).toThrow();
    expect(() =>
      store.updateOverview(token, session.csrf, {
        ...b,
        records: [records[0], records[0]],
      }),
    ).toThrow();
    expect(deliveries).toHaveLength(0);
    const next = store.updateOverview(token, session.csrf, b);
    expect(next!.unlinked).toHaveLength(0);
    expect(new Set(deliveries.map((d) => d.value)).size).toBe(2);
    expect(JSON.stringify(next)).not.toContain(deliveries[0].value);
    expect(await store.login("S1", deliveries[0].value)).toBe("temporary");
    expect(() => store.updateOverview(token, session.csrf, b)).toThrow();
  });
  it("restores encrypted state exactly, rejects changed archives and never overwrites a recovery", () => {
    const cwd = mkdtempSync(join(tmpdir(), "siet-drill-"));
    try {
      const { state } = fixture(),
        path = join(cwd, "data/private");
      mkdirSync(path, { recursive: true });
      const bytes = Buffer.from(JSON.stringify(state));
      writeFileSync(join(path, "identity-v2.json"), bytes);
      const env = {
        ...process.env,
        SIET_BACKUP_PASSPHRASE: randomBytes(32).toString("hex"),
      };
      const run = (...args: string[]) =>
        spawnSync(
          process.execPath,
          [resolve("scripts/snapshot.mjs"), ...args],
          { cwd, env },
        ).status;
      expect(run("backup", "archive.bin")).toBe(0);
      const daily = () =>
        spawnSync(process.execPath, [resolve("scripts/daily-backup.mjs")], {
          cwd,
          env,
        }).status;
      expect(daily()).toBe(0);
      expect(daily()).toBe(0);
      const log = readFileSync(
        join(cwd, "backups/synthetic/runs.jsonl"),
        "utf8",
      )
        .trim()
        .split("\n");
      expect(log).toHaveLength(2);
      expect(log.every((x) => JSON.parse(x).verified)).toBe(true);
      const file = join(cwd, "archive.bin"),
        archive = readFileSync(file);
      expect(archive.includes("restricted-mobile")).toBe(false);
      expect(run("restore", "archive.bin", "recovered")).toBe(0);
      expect(readFileSync(join(cwd, "recovered/identity-v2.json"))).toEqual(
        bytes,
      );
      expect(run("restore", "archive.bin", "recovered")).not.toBe(0);
      archive[archive.length - 1] ^= 1;
      writeFileSync(file, archive);
      expect(run("restore", "archive.bin", "tampered")).not.toBe(0);
      expect(existsSync(join(cwd, "tampered"))).toBe(false);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  }, 30000);
});

import { calculate, assessmentGroups } from "@/shared/assessments";
import { validate } from "@/server/academics/validation";
import { example } from "@/shared/academics";
import { forecast } from "@/shared/attendance";
import { decode } from "@/server/records/files";
import { fields } from "@/shared/records";
describe("P1 calculation and migration regressions", () => {
  const grouped = {
    count: 4,
    maximum: "50",
    minimum: "20",
    method: "Grouped best of N",
    scheme: "test",
    pattern: "2/3@60,1/1@40",
    round: "Half up",
    scale: 0,
  };
  const items = ["16", "18", "10", "15"].map((value) => ({ max: "20", value }));
  it("CALC-IA-01 combines the best two tests with an assignment before rounding", () => {
    const scheme = {
      ...example.scheme,
      method0: grouped.method,
      pattern0: grouped.pattern,
      count0: "4",
    };
    expect(() => validate("scheme", scheme, [])).not.toThrow();
    expect(calculate({ ...grouped, scale: 1 }, items)?.score).toBe("40.5");
    expect(calculate(grouped, items)?.score).toBe("41");
    expect(
      calculate(grouped, [
        ...items.slice(0, 3),
        { max: "20", value: "Pending" },
      ]),
    ).toBeNull();
  });
  it.each([
    "2/3@60,1/1@30",
    "4/3@60,1/1@40",
    "2/2@100",
    "2/3@100,1/1@0",
    "one",
  ])("rejects malformed groups %s", (pattern) => {
    expect(assessmentGroups(pattern, 4)).toBeNull();
    expect(() =>
      validate(
        "scheme",
        {
          ...example.scheme,
          method0: grouped.method,
          pattern0: pattern,
          count0: "4",
        },
        [],
      ),
    ).toThrow();
  });
  it("CALC-IA-02 and CALC-IA-04 handle weighted percentages and reject bad totals", () => {
    const r = {
      ...grouped,
      count: 2,
      method: "Weighted",
      maximum: "100",
      pattern: "60,40",
    };
    const data = ["85", "75"].map((value) => ({ max: "100", value }));
    expect(calculate(r, data)?.score).toBe("81");
    expect(calculate({ ...r, pattern: "80,30" }, data)).toBeNull();
  });
  it("CALC-ATT-04 checks future attendance at an inclusive 85 percent", () => {
    expect(
      forecast(
        { comparison: "At least", threshold: "85", adjustment: "Actual only" },
        8,
        10,
        10,
      ),
    ).toMatchObject({ needed: 4, allowable: 1 });
  });
  it("accepts the previous faculty CSV header and defaults the newly added field", async () => {
    const old = fields.faculty
      .slice(0, -1)
      .map((x) => x.label)
      .join(",");
    const data = await decode(
      "faculty",
      "csv",
      Buffer.from(old + "\nEMP1,Example,Prof,PhD,DB,4,2020-01-01,active"),
    );
    expect(data[0]).toMatchObject({ identifier: "EMP1", employment: "" });
  });
});
