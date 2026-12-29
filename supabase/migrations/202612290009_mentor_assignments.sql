-- Append an event to assign, reassign or remove a confirmed mentor grant.
BEGIN;
ALTER TABLE app_private.role_grants ADD UNIQUE(institution_id,department_id,id,role_code);
CREATE TABLE app_private.mentor_assignment_events (
 institution_id uuid NOT NULL, department_id uuid NOT NULL, student_id uuid NOT NULL,
 student_revision bigint NOT NULL CHECK(student_revision>0),
 mentor_grant uuid, mentor_role text NOT NULL DEFAULT 'mentor' CHECK(mentor_role='mentor'),
 authorized_by uuid NOT NULL, at_time timestamptz NOT NULL DEFAULT now(),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 3 AND 200),
 PRIMARY KEY(institution_id,department_id,student_id,student_revision),
 FOREIGN KEY(institution_id,department_id) REFERENCES app_private.departments(institution_id,id),
 FOREIGN KEY(institution_id,student_id) REFERENCES app_private.students(institution_id,id),
 FOREIGN KEY(institution_id,department_id,mentor_grant,mentor_role)
 REFERENCES app_private.role_grants(institution_id,department_id,id,role_code),
 FOREIGN KEY(institution_id,authorized_by) REFERENCES app_private.accounts(institution_id,id)
);
DO $$
DECLARE tbl text; app_role text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['mentor_assignment_events'] LOOP
   EXECUTE format('ALTER TABLE app_private.%I ENABLE ROW LEVEL SECURITY',tbl);
   EXECUTE format('ALTER TABLE app_private.%I FORCE ROW LEVEL SECURITY',tbl);
   EXECUTE format('CREATE TRIGGER protect_history BEFORE UPDATE OR DELETE OR TRUNCATE ON app_private.%I FOR EACH STATEMENT EXECUTE FUNCTION app_private.reject_audit_mutation()',tbl);
   EXECUTE format('REVOKE ALL ON TABLE app_private.%I FROM PUBLIC',tbl);
   FOREACH app_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
     IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=app_role) THEN
       EXECUTE format('REVOKE ALL ON TABLE app_private.%I FROM %I',tbl,app_role);
     END IF;
   END LOOP;
 END LOOP;
END $$;
COMMIT;
