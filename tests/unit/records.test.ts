import sharp from "sharp";
import { thumbnail } from "@/server/records/photo";
import { describe, it, expect } from "vitest";
import { randomBytes, scryptSync } from "node:crypto";
import { TOTP, Secret } from "otpauth";
import ExcelJS from "exceljs";
import { fields } from "@/shared/records";
import { decode, template, MAX_FILE } from "@/server/records/files";
import { reviewRows, empty } from "@/server/records/register";
import { SyntheticStore } from "@/server/auth/store";
import { CSE, type State } from "@/server/auth/policy";
import type { Account, Role } from "@/server/auth/domain";

const row = {
  identifier: "STUDENT",
  name: "Synthetic person",
  admission: "R-1",
  year: "2024",
  batch: "2024-28",
  scheme: "Example",
  semester: "3",
  section: "A",
  entry: "lateral",
  status: "active",
  mentor: "",
};
const faculty = {
  identifier: "FACULTY",
  name: "Synthetic person",
  designation: "Teacher",
  qualifications: "MTech",
  specialization: "DB",
  experience: "4",
  joined: "2024-03-14",
  status: "active",
  employment: "Full-time",
};
const password = randomBytes(24).toString("hex"),
  salt = randomBytes(16).toString("hex");
const hash = scryptSync(password, salt, 64).toString("hex");
const auth = new TOTP({ secret: new Secret({ size: 20 }) });
const roles: Role[] = [
  "hod",
  "office",
  "student",
  "faculty",
  "admin",
  "mentor",
];
const records: Account[] = roles.map((role) => ({
  id: role,
  name: row.name,
  identifier: role.toUpperCase(),
  hash,
  salt,
  totp: auth.secret.base32,
  grants: [
    {
      id: role,
      role,
      department: role === "admin" ? null : CSE,
      scope: role === "office" ? "records:prepare" : undefined,
    },
  ],
}));
const now = 1800000000000;
function fixture() {
  let t = now,
    saved: State | undefined;
  const store = new SyntheticStore(
    records,
    () => t,
    (state) => {
      saved = state;
    },
  );
  async function login(name: string) {
    const result = await store.login(
      name,
      password,
      auth.generate({ timestamp: t }),
    );
    if (!result || typeof result === "string") throw Error("Login failed");
    const token = result.token,
      csrf = result.session.csrf;
    return {
      token,
      csrf,
      read: () => store.records(token),
      run: (body: Record<string, unknown>) =>
        store.changeRecords(token, csrf, body),
      preview: (inputs: unknown) =>
        store.preview(token, csrf, "student", inputs),
    };
  }
  return { store, login, advance: () => (t += 600000), saved: () => saved };
}
const create = { action: "create", kind: "student", data: row };
describe("file handling", () => {
  it("rejects invalid images and strips metadata from private thumbnails", async () => {
    await expect(thumbnail(Buffer.from("invalid"))).rejects.toThrow();
    const png = await sharp({
      create: { width: 32, height: 32, channels: 3, background: "white" },
    })
      .withMetadata()
      .png()
      .toBuffer();
    const photo = await thumbnail(png);
    const info = await sharp(
      Buffer.from(photo.split(",")[1], "base64"),
    ).metadata();
    expect(info.width).toBe(192);
    expect(info.format).toBe("jpeg");
    expect(info.exif).toBeUndefined();
  });
  it.each(["student", "faculty"] as const)(
    "round trips %s XLSX templates and UTF-8 CSV",
    async (kind) => {
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(await template(kind));
      const data = kind === "student" ? row : faculty;
      const values = Object.values(data);
      book.worksheets[0].getRow(2).values = values;
      expect(
        await decode(kind, "xlsx", Buffer.from(await book.xlsx.writeBuffer())),
      ).toEqual([data]);
      const csv =
        "\ufeff" +
        fields[kind].map((c) => c.label).join(",") +
        "\r\n" +
        values.join(",");
      expect(await decode(kind, "csv", Buffer.from(csv))).toEqual([data]);
    },
  );
  it("rejects malformed, oversized, wrong-header and formula files", async () => {
    await expect(
      decode("student", "xlsx", Buffer.from("invalid")),
    ).rejects.toThrow();
    await expect(
      decode("student", "csv", Buffer.from("Bad header\nX")),
    ).rejects.toThrow();
    await expect(
      decode("student", "csv", Buffer.alloc(MAX_FILE + 1)),
    ).rejects.toThrow();
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await template("faculty"));
    book.worksheets[0].getCell("A2").value = { formula: "1+1", result: 2 };
    await expect(
      decode("faculty", "xlsx", Buffer.from(await book.xlsx.writeBuffer())),
    ).rejects.toThrow(/literal/);
  });
  it("identifies duplicate IDs, admissions, invalid semesters and unexpected fields", () => {
    const r = reviewRows(empty(), "student", [
      row,
      { ...row, identifier: "student" },
      { ...row, identifier: "X" },
      { ...row, semester: "2" },
      { ...row, blood: "A+" },
      { ...row, name: "=bad" },
    ]);
    expect(r.errors.map((e) => e.row)).toEqual([3, 4, 5, 6, 7]);
    expect(
      reviewRows(empty(), "faculty", [
        faculty,
        { ...faculty, joined: "2025-02-29" },
      ]).errors[0].message,
    ).toMatch(/date/);
  });
});
describe("record permissions and history", () => {
  it("denies unrelated roles, departments, missing office grants and CSRF", async () => {
    const { store, login } = fixture();
    for (const id of ["admin", "mentor"]) {
      const a = await login(id);
      expect(a.read()).toBeNull();
      expect(() => a.run(create)).toThrow();
    }
    const h = await login("hod");
    expect(() => store.changeRecords(h.token, "bad", create)).toThrow();
    for (const active of [
      { ...records[0].grants[0], department: { ...CSE, id: "other" } },
      { ...records[1].grants[0], scope: undefined },
    ]) {
      const other = new SyntheticStore(
        [{ ...records[0], grants: [active] }],
        () => now,
      );
      const r = await other.login(
        "hod",
        password,
        auth.generate({ timestamp: now }),
      );
      if (!r || typeof r === "string") throw Error("Login failed");
      expect(other.records(r.token)).toBeNull();
    }
  });
  it("only exposes private fields to the linked owner and preserves them across restarts", async () => {
    const { login, saved } = fixture(),
      h = await login("hod"),
      student = await login("student"),
      f = await login("faculty");
    const p = h.run(create)!.people[0];
    expect(student.read()?.people).toHaveLength(0);
    h.run({
      action: "link",
      id: p.id,
      revision: 1,
      reason: "Verified test account",
    });
    const action = {
      action: "profile",
      id: p.id,
      revision: 2,
      data: { blood: "AB+", email: "test@example.invalid" },
    };
    expect(() => f.run(action)).toThrow();
    expect(() => h.run(action)).toThrow();
    expect(() => student.run({ ...action, data: { semester: "7" } })).toThrow();
    expect(student.run(action)?.people[0].contact?.blood).toBe("AB+");
    expect(JSON.stringify(h.read())).not.toContain("test@example.invalid");
    expect(f.read()?.people).toHaveLength(0);
    const s = saved()!;
    const fresh = new SyntheticStore(
      s.accounts,
      () => now,
      undefined,
      s.audit,
      undefined,
      s.register,
    );
    const r = await fresh.login("student", password);
    if (!r || typeof r === "string") throw Error("Expected restored login");
    expect(fresh.records(r.token)?.people[0].contact?.blood).toBe("AB+");
  });
  it("requires independent approval and preserves the semester and section history", async () => {
    const { login } = fixture(),
      h = await login("hod"),
      office = await login("office");
    const p = h.run(create)!.people[0];
    const change = {
      action: "propose",
      id: p.id,
      revision: 1,
      data: { ...row, semester: "4", section: "B" },
      reason: "Eligibility verified",
    };
    expect(() =>
      office.run({ ...change, data: { ...row, semester: "5" } }),
    ).toThrow();
    const proposal = office.run(change)!.people[0];
    const decision = {
      action: "approve",
      id: p.id,
      change: proposal.pending!.id,
      revision: 2,
      reason: "Approved progression",
    };
    expect(() => office.run(decision)).toThrow();
    expect(() => h.run({ ...decision, revision: 1 })).toThrow();
    const updated = h.run(decision)!.people[0];
    expect(updated.data.semester).toBe("4");
    expect(updated.history[1].data.section).toBe("A");
    expect(updated.history[1].data.semester).toBe("3");
    const own = h.run({
      ...change,
      revision: 3,
      data: { ...row, semester: "4", section: "C" },
    })!.people[0];
    expect(() =>
      h.run({ ...decision, revision: 4, change: own.pending!.id }),
    ).toThrow(/different/);
  });
  it("revokes an employee session on approved departure", async () => {
    const { login } = fixture(),
      h = await login("hod"),
      office = await login("office"),
      f = await login("faculty");
    const p = h.run({ action: "create", kind: "faculty", data: faculty })!
      .people[0];
    h.run({
      action: "link",
      id: p.id,
      revision: 1,
      reason: "Verified identity",
    });
    const change = office.run({
      action: "propose",
      id: p.id,
      revision: 2,
      reason: "Departure",
      data: { ...faculty, status: "departed" },
    })!.people[0];
    h.run({
      action: "approve",
      id: p.id,
      revision: 3,
      reason: "Verified departure",
      change: change.pending!.id,
    });
    expect(f.read()).toBeNull();
    await expect(login("faculty")).rejects.toThrow();
  });
  it("binds previews to the session, prevents replay and archives untouched batches", async () => {
    const { login } = fixture(),
      h = await login("hod"),
      office = await login("office");
    expect(h.preview([row, row]).ticket).toBeUndefined();
    const ticket = h.preview([row]).ticket,
      commit = { action: "import", kind: "student", ticket };
    expect(() => office.run(commit)).toThrow();
    expect(h.read()?.people).toHaveLength(0);
    const b = h.run(commit)!.batches[0];
    expect(() => h.run(commit)).toThrow();
    const view = h.run({ action: "rollback", id: b.id, reason: "Wrong batch" });
    expect(view?.people).toHaveLength(0);
    expect(view?.batches[0].rolledBack).toBe(now);
  });
  it("rechecks duplicates at commit, expires previews and blocks rollback after linking", async () => {
    const { login, advance } = fixture(),
      h = await login("hod");
    const commit = {
      action: "import",
      kind: "student",
      ticket: h.preview([row]).ticket,
    };
    advance();
    expect(() => h.run(commit)).toThrow(/Preview/);
    const ticket = h.preview([row]).ticket;
    h.run(create);
    expect(() => h.run({ ...commit, ticket })).toThrow(/Duplicate/);
    const batch = h.run({
      ...commit,
      ticket: h.preview([{ ...row, identifier: "SECOND", admission: "R-2" }])
        .ticket,
    })!;
    const p = batch.people[1];
    h.run({
      action: "propose",
      id: p.id,
      revision: 1,
      data: { ...p.data, section: "C" },
      reason: "Change section",
    });
    expect(() =>
      h.run({
        action: "rollback",
        id: batch.batches[0].id,
        reason: "Wrong batch",
      }),
    ).toThrow();
  });
});
