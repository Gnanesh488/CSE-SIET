import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
let db: PGlite;
let i1:string,i2:string,d1:string,p1:string;
describe("initial identity migration (isolated PGlite)",()=>{
  beforeAll(async()=>{
    db=new PGlite();
    await db.exec("CREATE ROLE authenticated NOSUPERUSER NOBYPASSRLS");
    await db.exec(readFileSync("supabase/migrations/202612280001_identity_foundation.sql","utf8"));
    const ins=await db.query<{id:string}>("INSERT INTO app_private.institutions(code,name,timezone,status) VALUES ('SYN1','Dummy One','Asia/Kolkata','active'),('SYN2','Dummy Two','Asia/Kolkata','active') RETURNING id");
    [i1,i2]=ins.rows.map(row=>row.id);
    d1=(await db.query<{id:string}>("INSERT INTO app_private.departments(institution_id,code,name,status) VALUES ($1,'CSE','Dummy CSE','active') RETURNING id",[i1])).rows[0].id;
    p1=(await db.query<{id:string}>("INSERT INTO app_private.people(institution_id,full_name,status) VALUES ($1,'Dummy Person','active') RETURNING id",[i1])).rows[0].id;
  },30000);
  afterAll(async()=>{await db?.close()});
  it("enables and forces RLS on every initial table",async()=>{
    const r=await db.query<{name:string;enabled:boolean;forced:boolean}>("SELECT relname AS name,relrowsecurity AS enabled,relforcerowsecurity AS forced FROM pg_class JOIN pg_namespace ON relnamespace=pg_namespace.oid WHERE nspname='app_private' AND relkind='r'");
    expect(r.rows).toHaveLength(6);
    expect(r.rows.every(x=>x.enabled && x.forced)).toBe(true);
  });
  it("forbids cross-institution person and department references",async()=>{
    await expect(db.query("INSERT INTO app_private.department_memberships(institution_id,department_id,person_id,membership_type,valid_from,status) VALUES ($1,$2,$3,'student',now(),'active')",[i2,d1,p1])).rejects.toThrow();
    await expect(db.query("INSERT INTO app_private.identity_identifiers(institution_id,person_id,kind,normalized_value,valid_from) VALUES($1,$2,'usn','SYN-001',now())",[i2,p1])).rejects.toThrow();
  });
  it("rejects duplicate identifiers and invalid validity windows",async()=>{
    const q="INSERT INTO app_private.identity_identifiers(institution_id,person_id,kind,normalized_value,valid_from) VALUES($1,$2,'usn','SYN-001',now())";
    await db.query(q,[i1,p1]);
    await expect(db.query(q,[i1,p1])).rejects.toThrow();
    await expect(db.query("INSERT INTO app_private.department_memberships(institution_id,department_id,person_id,membership_type,valid_from,valid_until,status) VALUES($1,$2,$3,'student',now(),now()-interval '1 day','active')",[i1,d1,p1])).rejects.toThrow();
  });
  it("grants no authenticated access, and RLS denies rows even with explicit table select",async()=>{
    await db.exec("SET ROLE authenticated");
    await expect(db.query("SELECT * FROM app_private.people")).rejects.toThrow();
    await db.exec("RESET ROLE; GRANT USAGE ON SCHEMA app_private TO authenticated; GRANT SELECT ON app_private.people TO authenticated; SET ROLE authenticated");
    expect((await db.query("SELECT * FROM app_private.people")).rows).toHaveLength(0);
    await db.exec("RESET ROLE; REVOKE ALL ON app_private.people FROM authenticated; REVOKE USAGE ON SCHEMA app_private FROM authenticated");
  });
});
