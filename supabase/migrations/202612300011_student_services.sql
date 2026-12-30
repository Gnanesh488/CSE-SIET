-- Local development uses the synthetic store. Keep future hosted data private by default.
BEGIN;
CREATE TABLE app_private.student_service_events (
 institution_id uuid NOT NULL, department_id uuid NOT NULL,
 id uuid NOT NULL, service text NOT NULL CHECK (service IN ('mentoring','projects','activities','careers','grievances')),
 event_kind text NOT NULL CHECK(length(event_kind) BETWEEN 1 AND 60),
 entity_ref text NOT NULL CHECK(length(entity_ref) BETWEEN 1 AND 256),
 actor_id uuid, anonymous boolean NOT NULL DEFAULT false,
 occurred_at timestamptz NOT NULL DEFAULT now(),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 PRIMARY KEY(institution_id,department_id,id),
 FOREIGN KEY(institution_id,department_id) REFERENCES app_private.departments(institution_id,id),
 FOREIGN KEY(institution_id,actor_id) REFERENCES app_private.accounts(institution_id,id),
 CHECK (anonymous = (actor_id IS NULL)),
 CHECK (NOT anonymous OR (service='grievances' AND NOT (payload ?| ARRAY['actor','person','token','account','student','identifier']))),
 CHECK (event_kind <> 'counsel')
);
CREATE INDEX student_service_history ON app_private.student_service_events
 (institution_id,department_id,service,entity_ref,occurred_at);
CREATE TABLE app_private.counselling_notes (
 institution_id uuid NOT NULL, department_id uuid NOT NULL,
 id uuid NOT NULL, student_id uuid NOT NULL, student_revision bigint NOT NULL,
 mentor_grant uuid NOT NULL, mentor_role text NOT NULL DEFAULT 'mentor' CHECK(mentor_role='mentor'),
 note text NOT NULL CHECK(length(btrim(note)) BETWEEN 1 AND 16000),
 recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution_id,department_id,id),
 FOREIGN KEY(institution_id,department_id,student_id,student_revision)
 REFERENCES app_private.mentor_assignment_events(institution_id,department_id,student_id,student_revision),
 FOREIGN KEY(institution_id,department_id,mentor_grant,mentor_role)
 REFERENCES app_private.role_grants(institution_id,department_id,id,role_code)
);
ALTER TABLE app_private.mentor_assignment_events
 ADD UNIQUE(institution_id,department_id,student_id,student_revision,mentor_grant);
ALTER TABLE app_private.counselling_notes ADD FOREIGN KEY
 (institution_id,department_id,student_id,student_revision,mentor_grant)
 REFERENCES app_private.mentor_assignment_events(institution_id,department_id,student_id,student_revision,mentor_grant);
DO $$
DECLARE tbl text; app_role text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['student_service_events','counselling_notes'] LOOP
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
