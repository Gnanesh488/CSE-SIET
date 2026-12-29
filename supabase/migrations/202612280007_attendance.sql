-- Private model only. Authoritative writes require a trusted transaction.
BEGIN;
ALTER TABLE app_private.timetable_sessions ADD UNIQUE(institution_id,department_id,id);
CREATE TABLE app_private.attendance_revisions (
 institution_id uuid NOT NULL, department_id uuid NOT NULL, session_id uuid NOT NULL,
 revision integer NOT NULL CHECK(revision>0),
 actor_id uuid NOT NULL, operation_id uuid NOT NULL, request_digest text NOT NULL,
 submitted_at timestamptz NOT NULL DEFAULT now(), reason text NOT NULL CHECK(length(btrim(reason))>=3),
 PRIMARY KEY(institution_id,department_id,session_id,revision),
 UNIQUE(institution_id,actor_id,operation_id),
 FOREIGN KEY(institution_id,department_id,session_id) REFERENCES app_private.timetable_sessions(institution_id,department_id,id),
 FOREIGN KEY(institution_id,actor_id) REFERENCES app_private.accounts(institution_id,id)
);
CREATE TABLE app_private.attendance_records (
 institution_id uuid NOT NULL, department_id uuid NOT NULL, session_id uuid NOT NULL,
 revision integer NOT NULL, student_id uuid NOT NULL,
 period_no smallint NOT NULL CHECK(period_no BETWEEN 1 AND 20),
 actual text NOT NULL CHECK(actual IN ('P','A')),
 adjusted text CHECK(adjusted IS NULL OR (actual='A' AND adjusted='P')), adjustment_basis text,
 CHECK((adjusted IS NULL AND adjustment_basis IS NULL) OR (adjusted IS NOT NULL AND adjustment_basis IS NOT NULL AND length(btrim(adjustment_basis))>=3)),
 PRIMARY KEY(institution_id,department_id,session_id,revision,student_id,period_no),
 FOREIGN KEY(institution_id,department_id,session_id,revision) REFERENCES app_private.attendance_revisions,
 FOREIGN KEY(institution_id,student_id) REFERENCES app_private.students(institution_id,id)
);
CREATE TABLE app_private.attendance_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 institution_id uuid NOT NULL, department_id uuid NOT NULL, session_id uuid NOT NULL,
 base_revision integer NOT NULL CHECK(base_revision>=0),
 is_adjustment boolean NOT NULL DEFAULT false,
 requester uuid NOT NULL, proposed jsonb NOT NULL CHECK(jsonb_typeof(proposed)='object' AND proposed <> '{}'::jsonb),
 reason text NOT NULL CHECK(length(btrim(reason))>=3),
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(institution_id,department_id,session_id) REFERENCES app_private.timetable_sessions(institution_id,department_id,id),
 FOREIGN KEY(institution_id,requester) REFERENCES app_private.accounts(institution_id,id),
 UNIQUE(institution_id,department_id,id,requester)
);
CREATE TABLE app_private.attendance_decisions (
 institution_id uuid NOT NULL, department_id uuid NOT NULL, request_id uuid PRIMARY KEY,
 requester uuid NOT NULL, reviewer uuid NOT NULL CHECK(reviewer<>requester),
 outcome text NOT NULL CHECK(outcome IN ('Approved','Rejected','Superseded')),
 reason text NOT NULL CHECK(length(btrim(reason))>=3), decided_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(institution_id,reviewer) REFERENCES app_private.accounts(institution_id,id),
 FOREIGN KEY(institution_id,department_id,request_id,requester) REFERENCES app_private.attendance_requests(institution_id,department_id,id,requester)
);
DO $$
DECLARE tbl text; app_role text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['attendance_revisions','attendance_records','attendance_requests','attendance_decisions'] LOOP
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
