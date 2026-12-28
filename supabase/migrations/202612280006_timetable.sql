-- Private, immutable schedule history. Migration 005 enables btree_gist.
BEGIN;
CREATE TABLE app_private.timetable_versions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 institution_id uuid NOT NULL, department_id uuid NOT NULL,
 week_start date NOT NULL CHECK(extract(isodow FROM week_start)=1),
 revision integer NOT NULL CHECK(revision>0),
 stage text NOT NULL CHECK(stage IN ('draft','pending','returned','published')),
 prepared_by uuid NOT NULL, reviewed_by uuid, decision_reason text,
 created_at timestamptz NOT NULL DEFAULT now(),
 settings jsonb NOT NULL CHECK(jsonb_typeof(settings)='object'),
 CHECK((stage IN ('returned','published') AND reviewed_by IS NOT NULL AND prepared_by<>reviewed_by AND decision_reason IS NOT NULL AND length(btrim(decision_reason))>=3)
 OR (stage IN ('draft','pending') AND reviewed_by IS NULL AND decision_reason IS NULL)),
 FOREIGN KEY(institution_id,department_id) REFERENCES app_private.departments(institution_id,id),
 FOREIGN KEY(institution_id,prepared_by) REFERENCES app_private.accounts(institution_id,id),
 FOREIGN KEY(institution_id,reviewed_by) REFERENCES app_private.accounts(institution_id,id),
 UNIQUE(institution_id,department_id,week_start,revision),
 UNIQUE(institution_id,department_id,id,week_start)
);
CREATE TABLE app_private.timetable_rooms (
 institution_id uuid NOT NULL, department_id uuid NOT NULL,
 version_id uuid NOT NULL, week_start date NOT NULL,
 code text NOT NULL CHECK(code ~ '^[A-Z0-9_-]{1,24}$'),
 category text NOT NULL CHECK(category IN ('lab','classroom','hall')),
 capacity integer NOT NULL CHECK(capacity BETWEEN 1 AND 9999),
 FOREIGN KEY(institution_id,department_id,version_id,week_start) REFERENCES app_private.timetable_versions(institution_id,department_id,id,week_start),
 PRIMARY KEY(institution_id,department_id,version_id,week_start,code)
);
CREATE TABLE app_private.timetable_sessions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 institution_id uuid NOT NULL, department_id uuid NOT NULL,
 version_id uuid NOT NULL,week_start date NOT NULL,
 duty_id uuid NOT NULL,faculty_id uuid NOT NULL,room_code text NOT NULL,
 session_date date NOT NULL CHECK(session_date BETWEEN week_start AND week_start+6),
 starts_at time NOT NULL, ends_at time NOT NULL CHECK(ends_at>starts_at),
 kind text NOT NULL CHECK(kind IN ('Regular','Cancelled','Rescheduled','Extra','Remedial')),
 change_reason text CHECK(kind='Regular' OR (change_reason IS NOT NULL AND length(btrim(change_reason))>=3)),
 FOREIGN KEY(institution_id,department_id,version_id,week_start,room_code)
 REFERENCES app_private.timetable_rooms(institution_id,department_id,version_id,week_start,code),
 FOREIGN KEY(institution_id,department_id,duty_id) REFERENCES app_private.teaching_duties(institution_id,department_id,id),
 FOREIGN KEY(institution_id,faculty_id) REFERENCES app_private.faculty(institution_id,id),
 UNIQUE(version_id,duty_id,session_date,starts_at),
 EXCLUDE USING gist(version_id WITH =,faculty_id WITH =,tsrange(session_date+starts_at,session_date+ends_at,'[)') WITH &&) WHERE(kind<>'Cancelled'),
 EXCLUDE USING gist(version_id WITH =,room_code WITH =,tsrange(session_date+starts_at,session_date+ends_at,'[)') WITH &&) WHERE(kind<>'Cancelled')
);
DO $$
DECLARE tbl text; app_role text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['timetable_versions','timetable_rooms','timetable_sessions'] LOOP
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
