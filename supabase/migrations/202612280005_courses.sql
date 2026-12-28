-- P1.5 synthetic staging. Private, deny by default, no public client writes.
BEGIN;
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE app_private.course_reviews (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 institution_id uuid NOT NULL, department_id uuid NOT NULL,
 requested_by uuid NOT NULL, reviewed_by uuid NOT NULL CHECK (reviewed_by<>requested_by),
 approved boolean NOT NULL, decided_at timestamptz NOT NULL DEFAULT now(),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 3 AND 240),
 snapshot jsonb NOT NULL CHECK(jsonb_typeof(snapshot)='object' AND snapshot<>'{}'::jsonb),
 FOREIGN KEY(institution_id,department_id) REFERENCES app_private.departments(institution_id,id),
 FOREIGN KEY(institution_id,requested_by) REFERENCES app_private.accounts(institution_id,id),
 FOREIGN KEY(institution_id,reviewed_by) REFERENCES app_private.accounts(institution_id,id),
 UNIQUE(institution_id,department_id,id,approved)
);
CREATE TRIGGER preserve_course_reviews BEFORE UPDATE OR DELETE OR TRUNCATE ON app_private.course_reviews
 FOR EACH STATEMENT EXECUTE FUNCTION app_private.reject_audit_mutation();
CREATE TABLE app_private.course_catalogue (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), institution_id uuid NOT NULL, department_id uuid NOT NULL,
 review_id uuid NOT NULL, approved boolean NOT NULL DEFAULT true CHECK(approved),
 scheme_id uuid NOT NULL, scheme_kind text NOT NULL DEFAULT 'scheme' CHECK(scheme_kind='scheme'),
 code text NOT NULL CHECK(code=upper(code) AND length(code) BETWEEN 1 AND 32),
 title text NOT NULL CHECK(length(btrim(title))>0),semester smallint NOT NULL CHECK(semester BETWEEN 3 AND 8),
 credits numeric(5,2) NOT NULL CHECK(credits BETWEEN 0 AND 40),
 specification jsonb NOT NULL CHECK(jsonb_typeof(specification)='object'),
 archived_at timestamptz,
 FOREIGN KEY(institution_id,department_id,scheme_kind,scheme_id,approved)
 REFERENCES app_private.academic_decisions(institution_id,department_id,kind,proposal_id,approved),
 UNIQUE(institution_id,department_id,scheme_id,code),UNIQUE(institution_id,department_id,id,scheme_id)
);
ALTER TABLE app_private.batch_scheme_versions ADD UNIQUE (institution_id,department_id,proposal_id,scheme_proposal_id);
ALTER TABLE app_private.academic_year_versions ADD UNIQUE (institution_id,department_id,proposal_id);
CREATE TABLE app_private.course_offerings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),institution_id uuid NOT NULL, department_id uuid NOT NULL,
 review_id uuid NOT NULL, approved boolean NOT NULL DEFAULT true CHECK(approved),
 course_id uuid NOT NULL, scheme_id uuid NOT NULL,year_id uuid NOT NULL,batch_id uuid NOT NULL,
 section text NOT NULL CHECK (section ~ '^[A-Z0-9-]{1,12}$'),
 starts_on date NOT NULL, ends_on date NOT NULL CHECK(ends_on>=starts_on), closed_at timestamptz,
 FOREIGN KEY(institution_id,department_id,course_id,scheme_id) REFERENCES app_private.course_catalogue(institution_id,department_id,id,scheme_id),
 FOREIGN KEY(institution_id,department_id,year_id) REFERENCES app_private.academic_year_versions(institution_id,department_id,proposal_id),
 FOREIGN KEY(institution_id,department_id,batch_id,scheme_id) REFERENCES app_private.batch_scheme_versions(institution_id,department_id,proposal_id,scheme_proposal_id),
 UNIQUE(institution_id,department_id,id)
);
CREATE UNIQUE INDEX one_current_offering ON app_private.course_offerings(institution_id,department_id,course_id,batch_id,year_id,section) WHERE closed_at IS NULL;
CREATE TABLE app_private.teaching_duties (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),institution_id uuid NOT NULL, department_id uuid NOT NULL,
 review_id uuid NOT NULL, approved boolean NOT NULL DEFAULT true CHECK(approved),
 offering_id uuid NOT NULL,faculty_id uuid NOT NULL,
 part text NOT NULL CHECK(part IN ('L','T','P')),lab text NOT NULL DEFAULT '',
 CHECK((part='P')=(btrim(lab)<>'')),
 hours numeric(5,2) NOT NULL CHECK(hours>0 AND hours<=40 AND mod(hours,0.25)=0),
 FOREIGN KEY(institution_id,department_id,offering_id) REFERENCES app_private.course_offerings(institution_id,department_id,id),
 FOREIGN KEY(institution_id,faculty_id) REFERENCES app_private.faculty(institution_id,id),
 UNIQUE(institution_id,department_id,id),UNIQUE(offering_id,faculty_id,part,lab)
);
CREATE TABLE app_private.course_enrolments (
 institution_id uuid NOT NULL,department_id uuid NOT NULL,offering_id uuid NOT NULL,student_id uuid NOT NULL,
 review_id uuid NOT NULL, approved boolean NOT NULL DEFAULT true CHECK(approved),
 backlog boolean NOT NULL,lab text NOT NULL DEFAULT '',
 FOREIGN KEY(institution_id,department_id,offering_id) REFERENCES app_private.course_offerings(institution_id,department_id,id),
 FOREIGN KEY(institution_id,student_id) REFERENCES app_private.students(institution_id,id),
 PRIMARY KEY(offering_id,student_id)
);
CREATE TABLE app_private.duty_substitutions (
 institution_id uuid NOT NULL,department_id uuid NOT NULL,duty_id uuid NOT NULL,faculty_id uuid NOT NULL,
 review_id uuid NOT NULL, approved boolean NOT NULL DEFAULT true CHECK(approved),
 starts_on date NOT NULL,ends_on date NOT NULL CHECK(ends_on>=starts_on),
 FOREIGN KEY(institution_id,department_id,duty_id) REFERENCES app_private.teaching_duties(institution_id,department_id,id),
 FOREIGN KEY(institution_id,faculty_id) REFERENCES app_private.faculty(institution_id,id),
 PRIMARY KEY(duty_id,starts_on),EXCLUDE USING gist(duty_id WITH =,daterange(starts_on,ends_on,'[]') WITH &&)
);
DO $$
DECLARE tbl text; app_role text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['course_reviews','course_catalogue','course_offerings','teaching_duties','course_enrolments','duty_substitutions'] LOOP
   IF tbl <> 'course_reviews' THEN
     EXECUTE format('ALTER TABLE app_private.%I ADD FOREIGN KEY(institution_id,department_id,review_id,approved) REFERENCES app_private.course_reviews(institution_id,department_id,id,approved)',tbl);
   END IF;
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
