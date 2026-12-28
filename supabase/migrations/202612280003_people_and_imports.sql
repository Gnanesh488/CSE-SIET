-- P1.3. Private storage foundation. See the integration notes for deferred academic masters.
BEGIN;
CREATE TABLE app_private.person_private_profiles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 institution_id uuid NOT NULL, person_id uuid NOT NULL,
 birth_date date, gender text, blood_group text CHECK(blood_group IN ('A+','A-','B+','B-','AB+','AB-','O+','O-')),
 address text, personal_email text, mobile text CHECK(mobile ~ '^[0-9]{10,15}$'),
 institutional_email text, guardian_name text, guardian_phone text CHECK(guardian_phone ~ '^[0-9]{10,15}$'),
 row_version bigint NOT NULL DEFAULT 1 CHECK(row_version>0),
 FOREIGN KEY(institution_id,person_id) REFERENCES app_private.people(institution_id,id),
 UNIQUE(institution_id,id), UNIQUE(institution_id,person_id)
);
CREATE TABLE app_private.students (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),created_at timestamptz NOT NULL DEFAULT now(),
 institution_id uuid NOT NULL,person_id uuid NOT NULL,
 admission_type text NOT NULL CHECK(admission_type IN ('regular','lateral_entry','transfer')),
 admission_date date, verified_at timestamptz,
 status text NOT NULL CHECK(status IN ('admitted','active','detained','discontinued','graduated','transferred','alumni','inactive')),
 row_version bigint NOT NULL DEFAULT 1 CHECK(row_version>0),
 FOREIGN KEY(institution_id,person_id) REFERENCES app_private.people(institution_id,id),
 UNIQUE(institution_id,id), UNIQUE(institution_id,person_id)
);
CREATE TABLE app_private.faculty (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),created_at timestamptz NOT NULL DEFAULT now(),
 institution_id uuid NOT NULL,person_id uuid NOT NULL,designation text NOT NULL CHECK(btrim(designation)<>''),
 employment_type text CHECK(employment_type IN ('permanent','temporary','contract','visiting','other')),
 joining_date date NOT NULL, employment_status text NOT NULL CHECK(employment_status IN ('active','on_leave','separated','retired','suspended','inactive')),
 specialization text, teaching_experience_months integer CHECK(teaching_experience_months>=0),
 row_version bigint NOT NULL DEFAULT 1 CHECK(row_version>0),
 FOREIGN KEY(institution_id,person_id) REFERENCES app_private.people(institution_id,id),
 UNIQUE(institution_id,id), UNIQUE(institution_id,person_id)
);
CREATE TABLE app_private.profile_change_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),created_at timestamptz NOT NULL DEFAULT now(),
 institution_id uuid NOT NULL,department_id uuid NOT NULL,person_id uuid NOT NULL,
 requested_by uuid NOT NULL,reviewed_by uuid,reviewed_at timestamptz,reason text NOT NULL CHECK(length(btrim(reason))>=3),
 field_changes jsonb NOT NULL CHECK(jsonb_typeof(field_changes)='object' AND field_changes<>'{}'::jsonb),
 state text NOT NULL CHECK(state IN ('pending','approved','rejected')),base_version bigint NOT NULL CHECK(base_version>0),
 row_version bigint NOT NULL DEFAULT 1 CHECK(row_version>0),
 CHECK((state='pending' AND reviewed_by IS NULL AND reviewed_at IS NULL) OR
       (state<>'pending' AND reviewed_by IS NOT NULL AND reviewed_by<>requested_by AND reviewed_at IS NOT NULL AND reviewed_at>=created_at)),
 FOREIGN KEY(institution_id,department_id) REFERENCES app_private.departments(institution_id,id),
 FOREIGN KEY(institution_id,person_id) REFERENCES app_private.people(institution_id,id),
 FOREIGN KEY(institution_id,requested_by) REFERENCES app_private.accounts(institution_id,id),
 FOREIGN KEY(institution_id,reviewed_by) REFERENCES app_private.accounts(institution_id,id),
 UNIQUE(institution_id,id),UNIQUE(institution_id,department_id,id)
);
CREATE UNIQUE INDEX one_open_profile_request ON app_private.profile_change_requests(institution_id,person_id) WHERE state='pending';
CREATE TABLE app_private.record_revisions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),created_at timestamptz NOT NULL DEFAULT now(),
 institution_id uuid NOT NULL,department_id uuid NOT NULL,person_id uuid NOT NULL,
 version bigint NOT NULL CHECK(version>0),actor_id uuid NOT NULL,action text NOT NULL,
 snapshot jsonb NOT NULL CHECK(jsonb_typeof(snapshot)='object'),
 FOREIGN KEY(institution_id,department_id) REFERENCES app_private.departments(institution_id,id),
 FOREIGN KEY(institution_id,person_id) REFERENCES app_private.people(institution_id,id),
 FOREIGN KEY(institution_id,actor_id) REFERENCES app_private.accounts(institution_id,id),
 UNIQUE(institution_id,department_id,person_id,version)
);
CREATE TRIGGER protect_record_history BEFORE UPDATE OR DELETE OR TRUNCATE ON app_private.record_revisions
 FOR EACH STATEMENT EXECUTE FUNCTION app_private.reject_audit_mutation();
CREATE TABLE app_private.import_batches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),created_at timestamptz NOT NULL DEFAULT now(),
 institution_id uuid NOT NULL,department_id uuid NOT NULL,requested_by uuid NOT NULL,
 idempotency_key uuid NOT NULL, module text NOT NULL CHECK(module IN ('student','faculty')),
 state text NOT NULL CHECK(state IN ('staged','validating','preview_ready','invalid','applying','applied','failed','rollback_requested','rolled_back','partially_applied')),
 validation_summary jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(validation_summary)='object'),
 applied_at timestamptz,rolled_back_at timestamptz,
 row_version bigint NOT NULL DEFAULT 1 CHECK(row_version>0),
 CHECK(state NOT IN ('applied','rolled_back') OR applied_at IS NOT NULL),
 CHECK((state='rolled_back' AND rolled_back_at IS NOT NULL AND rolled_back_at>=applied_at) OR
       (state<>'rolled_back' AND rolled_back_at IS NULL)),
 FOREIGN KEY(institution_id,department_id) REFERENCES app_private.departments(institution_id,id),
 FOREIGN KEY(institution_id,requested_by) REFERENCES app_private.accounts(institution_id,id),
 UNIQUE(institution_id,id),UNIQUE(institution_id,department_id,id),UNIQUE(institution_id,department_id,idempotency_key)
);
DO $$
DECLARE tbl text; app_role text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['person_private_profiles','students','faculty','profile_change_requests','record_revisions','import_batches'] LOOP
   EXECUTE format('ALTER TABLE app_private.%I ENABLE ROW LEVEL SECURITY',tbl);
   EXECUTE format('ALTER TABLE app_private.%I FORCE ROW LEVEL SECURITY',tbl);
   EXECUTE format('REVOKE ALL ON TABLE app_private.%I FROM PUBLIC',tbl);
   FOREACH app_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
     IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=app_role) THEN
       EXECUTE format('REVOKE ALL ON TABLE app_private.%I FROM %I',tbl,app_role);
     END IF;
   END LOOP;
 END LOOP;
END $$;
COMMIT;
