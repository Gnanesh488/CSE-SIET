import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { PGlite } from "@electric-sql/pglite";
import { parse } from "csv-parse/sync";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
let db: PGlite;
let i1: string, i2: string, d1: string, p1: string;
describe("initial identity migration (isolated PGlite)", () => {
  beforeAll(async () => {
    db = new PGlite({ extensions: { btree_gist } });
    await db.exec("CREATE ROLE authenticated NOSUPERUSER NOBYPASSRLS");
    await db.exec(
      readFileSync(
        "supabase/migrations/202612280001_identity_foundation.sql",
        "utf8",
      ),
    );
    await db.exec(
      readFileSync(
        "supabase/migrations/202612280002_scoped_identity.sql",
        "utf8",
      ),
    );
    await db.exec(
      readFileSync(
        "supabase/migrations/202612280003_people_and_imports.sql",
        "utf8",
      ),
    );
    await db.exec(
      readFileSync(
        "supabase/migrations/202612280004_academic_versions.sql",
        "utf8",
      ),
    );
    await db.exec(
      readFileSync("supabase/migrations/202612280005_courses.sql", "utf8"),
    );
    await db.exec(
      readFileSync("supabase/migrations/202612280006_timetable.sql", "utf8"),
    );
    await db.exec(
      readFileSync("supabase/migrations/202612280007_attendance.sql", "utf8"),
    );
    await db.exec(
      readFileSync(
        "supabase/migrations/202612290008_internal_assessments.sql",
        "utf8",
      ),
    );
    await db.exec(
      readFileSync(
        "supabase/migrations/202612290009_mentor_assignments.sql",
        "utf8",
      ),
    );
    await db.exec(
      readFileSync(
        "supabase/migrations/202612290010_academic_services.sql",
        "utf8",
      ),
    );
    await db.exec(
      readFileSync(
        "supabase/migrations/202612300011_student_services.sql",
        "utf8",
      ),
    );
    await db.exec(
      readFileSync(
        "supabase/migrations/202612300012_administration.sql",
        "utf8",
      ),
    );
    await db.exec(readFileSync("supabase/migrations/202612300013_quality.sql", "utf8"));
    await db.exec(readFileSync("supabase/migrations/202612300014_reporting.sql", "utf8"));
    const ins = await db.query<{ id: string }>(
      "INSERT INTO app_private.institutions(code,name,timezone,status) VALUES ('SYN1','Dummy One','Asia/Kolkata','active'),('SYN2','Dummy Two','Asia/Kolkata','active') RETURNING id",
    );
    [i1, i2] = ins.rows.map((row) => row.id);
    d1 = (
      await db.query<{ id: string }>(
        "INSERT INTO app_private.departments(institution_id,code,name,status) VALUES ($1,'CSE','Dummy CSE','active') RETURNING id",
        [i1],
      )
    ).rows[0].id;
    p1 = (
      await db.query<{ id: string }>(
        "INSERT INTO app_private.people(institution_id,full_name,status) VALUES ($1,'Dummy Person','active') RETURNING id",
        [i1],
      )
    ).rows[0].id;
  }, 120000);
  afterAll(async () => {
    await db?.close();
  });
  it("maps every private column through migration 016 exactly once", async () => {
    const files = ["202612300015_preview_storage.sql","202612300016_linked_storage.sql"];
    await db.exec("BEGIN");
    try {
      for (const file of files) {
        const script = readFileSync("supabase/migrations/" + file,"utf8");
        await db.exec(script.replace(/^BEGIN;$/m,"").replace(/^COMMIT;$/m,""));
      }
      const columns = await db.query<{signature:string}>(`
        SELECT concat_ws('/',table_name,column_name,data_type,is_nullable) AS signature
        FROM information_schema.columns WHERE table_schema='app_private'`);
      const mapping: string[][] = parse(readFileSync("docs/implementation/database-mapping.csv"),{from_line:2});
      expect(mapping.every(row => row.length === 8 && row.every(Boolean))).toBe(true);
      expect(mapping.map(row => row.slice(1,5).join("/")).sort())
        .toEqual(columns.rows.map(c => c.signature).sort());
    } finally {
      await db.exec("ROLLBACK");
    }
  });
  it("enables and forces RLS on every initial table", async () => {
    const r = await db.query<{
      name: string;
      enabled: boolean;
      forced: boolean;
    }>(
      "SELECT relname AS name,relrowsecurity AS enabled,relforcerowsecurity AS forced FROM pg_class JOIN pg_namespace ON relnamespace=pg_namespace.oid WHERE nspname='app_private' AND relkind='r'",
    );
    expect(r.rows).toHaveLength(50);
    expect(r.rows.every((x) => x.enabled && x.forced)).toBe(true);
  });
  it("forbids cross-institution person and department references", async () => {
    await expect(
      db.query(
        "INSERT INTO app_private.department_memberships(institution_id,department_id,person_id,membership_type,valid_from,status) VALUES ($1,$2,$3,'student',now(),'active')",
        [i2, d1, p1],
      ),
    ).rejects.toThrow();
    await expect(
      db.query(
        "INSERT INTO app_private.identity_identifiers(institution_id,person_id,kind,normalized_value,valid_from) VALUES($1,$2,'usn','SYN-001',now())",
        [i2, p1],
      ),
    ).rejects.toThrow();
  });
  it("rejects duplicate identifiers and invalid validity windows", async () => {
    const q =
      "INSERT INTO app_private.identity_identifiers(institution_id,person_id,kind,normalized_value,valid_from) VALUES($1,$2,'usn','SYN-001',now())";
    await db.query(q, [i1, p1]);
    await expect(db.query(q, [i1, p1])).rejects.toThrow();
    await expect(
      db.query(
        "INSERT INTO app_private.department_memberships(institution_id,department_id,person_id,membership_type,valid_from,valid_until,status) VALUES($1,$2,$3,'student',now(),now()-interval '1 day','active')",
        [i1, d1, p1],
      ),
    ).rejects.toThrow();
  });
  it("grants no authenticated access, and RLS denies rows even with explicit table select", async () => {
    await db.exec("SET ROLE authenticated");
    await expect(
      db.query("SELECT * FROM app_private.people"),
    ).rejects.toThrow();
    await db.exec(
      "RESET ROLE; GRANT USAGE ON SCHEMA app_private TO authenticated; GRANT SELECT ON app_private.people TO authenticated; SET ROLE authenticated",
    );
    expect(
      (await db.query("SELECT * FROM app_private.people")).rows,
    ).toHaveLength(0);
    await db.exec(
      "RESET ROLE; REVOKE ALL ON app_private.people FROM authenticated; REVOKE USAGE ON SCHEMA app_private FROM authenticated",
    );
  });

  it("protects audit entries from edits, deletion and truncation", async () => {
    await db.query(
      "INSERT INTO app_private.audit_events(institution_id,action_code,resource_type) VALUES($1,'test','grant')",
      [i1],
    );
    for (const sql of [
      "UPDATE app_private.audit_events SET action_code='other'",
      "DELETE FROM app_private.audit_events",
      "TRUNCATE app_private.audit_events",
    ])
      await expect(db.exec(sql)).rejects.toThrow(/append-only/);
  });
  it("prevents downgrading privileged roles and cross-institution grants", async () => {
    await expect(
      db.query(
        "INSERT INTO app_private.roles(institution_id,code,name,is_privileged,status) VALUES($1,'hod','Head',false,'active')",
        [i1],
      ),
    ).rejects.toThrow();
    const role = (
      await db.query<{ id: string }>(
        "INSERT INTO app_private.roles(institution_id,code,name,is_privileged,status) VALUES($1,'mentor','Mentor',false,'active') RETURNING id",
        [i1],
      )
    ).rows[0].id;
    const insert =
      "INSERT INTO app_private.role_permissions(institution_id,role_id,permission_id,scope_kind) SELECT $1,$2,id,'self' FROM app_private.permissions WHERE code='PERM-006'";
    await db.query(insert, [i1, role]);
    await expect(db.query(insert, [i2, role])).rejects.toThrow(/foreign key/);
  });

  it("rejects duplicate and cross-institution student masters", async () => {
    const add =
      "INSERT INTO app_private.students(institution_id,person_id,admission_type,status) VALUES($1,$2,'lateral_entry','active')";
    await db.query(add, [i1, p1]);
    await expect(db.query(add, [i1, p1])).rejects.toThrow(/unique/);
    await expect(db.query(add, [i2, p1])).rejects.toThrow(/foreign key/);
  });
  it("prevents self-review and destructive record history changes", async () => {
    const a = (
      await db.query<{ id: string }>(
        "INSERT INTO app_private.accounts(institution_id,person_id,auth_subject,status,first_login_required) VALUES($1,$2,gen_random_uuid(),'active',false) RETURNING id",
        [i1, p1],
      )
    ).rows[0].id;
    await expect(
      db.query(
        `INSERT INTO app_private.profile_change_requests(institution_id,department_id,person_id,requested_by,reviewed_by,reviewed_at,reason,field_changes,state,base_version) VALUES($1,$2,$3,$4,$4,now(),'Verified','{"semester":4}','approved',1)`,
        [i1, d1, p1, a],
      ),
    ).rejects.toThrow(/check constraint/);
    await expect(
      db.exec("DELETE FROM app_private.record_revisions"),
    ).rejects.toThrow(/append-only/);
  });

  it("protects academic decisions, typed approvals and immutable calendars", async () => {
    const ids = (
      await db.query<{ id: string }>(
        `WITH new_people AS (INSERT INTO app_private.people(institution_id,full_name,status) VALUES ($1,'Practice A','active'),($1,'Practice B','active') RETURNING id)
 INSERT INTO app_private.accounts(institution_id,person_id,auth_subject,status,first_login_required) SELECT $1,id,gen_random_uuid(),'active',false FROM new_people RETURNING id`,
        [i1],
      )
    ).rows;
    const a = ids[0].id,
      b = ids[1].id;
    const insert = `INSERT INTO app_private.academic_proposals(institution_id,department_id,source_department_id,kind,code,version,proposed_by,payload) VALUES ($1,$2,$2,'year','TEST',1,$3,'{"test":true}') RETURNING id`;
    const year = (await db.query<{ id: string }>(insert, [i1, d1, a])).rows[0]
      .id;
    await expect(db.query(insert, [i1, d1, a])).rejects.toThrow(/unique/);
    const approve = `INSERT INTO app_private.academic_decisions(institution_id,department_id,kind,proposal_id,proposed_by,reviewed_by,approved,reason) VALUES($1,$2,'year',$3,$4,$5,true,'Test review')`;
    await expect(db.query(approve, [i1, d1, year, a, a])).rejects.toThrow(
      /check constraint/,
    );
    await expect(db.query(approve, [i1, d1, year, b, a])).rejects.toThrow(
      /foreign key/,
    );
    await db.query(approve, [i1, d1, year, a, b]);
    const publish = `INSERT INTO app_private.academic_year_versions(institution_id,department_id,proposal_id,starts_on,ends_on,odd_start,odd_end,even_start,even_end)
 VALUES ($1,$2,$3,'2026-08-01','2027-06-01','2026-08-01','2026-12-20',$4,'2027-05-20')`;
    await expect(
      db.query(publish, [i1, d1, year, "2026-12-18"]),
    ).rejects.toThrow(/check constraint/);
    await db.query(publish, [i1, d1, year, "2027-01-10"]);
    await expect(
      db.exec("DELETE FROM app_private.academic_decisions"),
    ).rejects.toThrow(/append-only/);
    await expect(
      db.exec(
        "UPDATE app_private.academic_year_versions SET ends_on='2027-07-10'",
      ),
    ).rejects.toThrow(/append-only/);
  });

  it("requires a separate course reviewer and keeps decisions immutable", async () => {
    const ids = (
      await db.query<{ id: string }>(
        `WITH ps AS (INSERT INTO app_private.people(institution_id,full_name,status) VALUES ($1,'Course A','active'),($1,'Course B','active') RETURNING id)
 INSERT INTO app_private.accounts(institution_id,person_id,auth_subject,status,first_login_required) SELECT $1,id,gen_random_uuid(),'active',false FROM ps RETURNING id`,
        [i1],
      )
    ).rows;
    const a = ids[0].id,
      b = ids[1].id;
    const review = `INSERT INTO app_private.course_reviews(institution_id,department_id,requested_by,reviewed_by,approved,reason,snapshot) VALUES($1,$2,$3,$4,true,'Checked','{"kind":"subjects"}')`;
    await expect(db.query(review, [i1, d1, a, a])).rejects.toThrow(
      /check constraint/,
    );
    await expect(db.query(review, [i2, d1, a, b])).rejects.toThrow(
      /foreign key/,
    );
    await db.query(review, [i1, d1, a, b]);
    await expect(
      db.exec("DELETE FROM app_private.course_reviews"),
    ).rejects.toThrow(/append-only/);
  });

  it("enforces Monday versions, independent decision, room capacity and immutable timetable history", async () => {
    const ids = (
      await db.query<{ id: string }>(
        `WITH ps AS (INSERT INTO app_private.people(institution_id,full_name,status) VALUES ($1,'Plan A','active'),($1,'Plan B','active') RETURNING id)
 INSERT INTO app_private.accounts(institution_id,person_id,auth_subject,status,first_login_required) SELECT $1,id,gen_random_uuid(),'active',false FROM ps RETURNING id`,
        [i1],
      )
    ).rows;
    const a = ids[0].id,
      b = ids[1].id;
    const publish = `INSERT INTO app_private.timetable_versions(institution_id,department_id,prepared_by,reviewed_by,week_start,revision,stage,decision_reason,settings) VALUES($1,$2,$3,$4,$5,1,'published','Checked','{}') RETURNING id`;
    await expect(
      db.query(publish, [i1, d1, a, a, "2026-10-05"]),
    ).rejects.toThrow(/check constraint/);
    await expect(
      db.query(publish, [i1, d1, a, b, "2026-10-06"]),
    ).rejects.toThrow(/check constraint/);
    const v = (
      await db.query<{ id: string }>(publish, [i1, d1, a, b, "2026-10-05"])
    ).rows[0].id;
    const room = `INSERT INTO app_private.timetable_rooms(institution_id,department_id,version_id,week_start,code,category,capacity) VALUES($1,$2,$3,'2026-10-05','LAB1','lab',$4)`;
    await expect(db.query(room, [i1, d1, v, 0])).rejects.toThrow(
      /check constraint/,
    );
    await db.query(room, [i1, d1, v, 30]);
    await expect(
      db.exec("UPDATE app_private.timetable_rooms SET capacity=40"),
    ).rejects.toThrow(/append-only/);
    await expect(
      db.exec("DELETE FROM app_private.timetable_versions"),
    ).rejects.toThrow(/append-only/);
  });
  it("rejects identifying fields on anonymous cases and keeps counselling out of general history", async () => {
    const insert =
      "INSERT INTO app_private.student_service_events(institution_id, department_id,id,service,event_kind,entity_ref,anonymous,payload) VALUES ($1,$2,gen_random_uuid(),$3,$4,'synthetic',true,$5)";
    await db.query(insert, [i1, d1, "grievances", "case", "{}"]);
    for (const [service, kind, payload] of [
      ["grievances", "case", JSON.stringify({ token: "private" })],
      ["grievances", "case", JSON.stringify({ student: "S1" })],
      ["grievances", "counsel", "{}"],
      ["projects", "project", "{}"],
    ])
      await expect(
        db.query(insert, [i1, d1, service, kind, payload]),
      ).rejects.toThrow(/check constraint/);
  });
  it("requires issuance before revocation and one acknowledgement per recipient", async () => {
    const id = (
      await db.query<{ id: string }>(
        `WITH person AS (INSERT INTO app_private.people(institution_id,full_name,status) VALUES ($1,'Test signer','active') RETURNING id)
 INSERT INTO app_private.accounts(institution_id,person_id,auth_subject,status,first_login_required) SELECT $1,id,gen_random_uuid(),'active',false FROM person RETURNING id`,
        [i1],
      )
    ).rows[0].id;
    const event = async (kind: string, service = "documents") =>
      (
        await db.query<{ id: string }>(
          "INSERT INTO app_private.administration_events(institution_id,department_id,id,actor_id,service,event_kind,entity_ref,payload) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5,'sample','{}') RETURNING id",
          [i1, d1, id, service, kind],
        )
      ).rows[0].id;
    const source = await event("issuedLetter"),
      revocation = await event("revokeLetter");
    const verify =
      "INSERT INTO app_private.verification_events(institution_id,department_id,verification_id,source_event,stage) VALUES ($1,$2,$3,$4,$5)";
    const token = crypto.randomUUID();
    await expect(
      db.query(verify, [i1, d1, token, revocation, "revoked"]),
    ).rejects.toThrow(/foreign key/);
    await db.query(verify, [i1, d1, token, source, "issued"]);
    await db.query(verify, [i1, d1, token, revocation, "revoked"]);
    await event("readCircular", "notices");
    await expect(event("readCircular", "notices")).rejects.toThrow(/unique/);
  });
  it("keeps attendance revisions, decisions and marks append-only", async () => {
    for (const table of [
      "attendance_revisions",
      "attendance_records",
      "attendance_requests",
      "attendance_decisions",
      "mentor_assignment_events",
      "academic_service_events",
      "academic_service_receipts",
      "student_service_events",
      "counselling_notes",
      "administration_events",
      "verification_events",
      "quality_events",
      "quality_publications",
      "report_events",
      "report_snapshots",
    ]) {
      await expect(db.exec("DELETE FROM app_private." + table)).rejects.toThrow(
        /append-only/,
      );
    }
  });
  it("protects internal marks history and enforces score/status consistency", async () => {
    for (const table of [
      "ia_components",
      "ia_mark_revisions",
      "ia_review_events",
    ])
      await expect(
        db.exec("TRUNCATE app_private." + table + " CASCADE"),
      ).rejects.toThrow(/append-only/);
    const insert =
      "INSERT INTO app_private.ia_mark_revisions(institution_id,department_id,offering_id,component_id,student_id,revision,actor_id,stage,attempt,maximum,score,status,reason) VALUES ($1,$2,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),1,gen_random_uuid(),'submitted','Regular',50,$3,$4,'Test')";
    for (const row of [
      [51, "Scored"],
      [-1, "Scored"],
      [null, "Scored"],
      [0, "Absent"],
      [1, "Pending"],
    ])
      await expect(db.query(insert, [i1, d1, ...row])).rejects.toThrow(
        /check constraint/,
      );
  });
});
