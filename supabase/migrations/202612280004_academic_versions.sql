-- Isolated development schema. All submissions and decisions are immutable.
BEGIN;
CREATE TABLE app_private.academic_proposals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 institution_id uuid NOT NULL,
 department_id uuid NOT NULL,
 source_department_id uuid NOT NULL,
 kind text NOT NULL CHECK (kind IN ('year','scheme','batch','handover')),
 code text NOT NULL CHECK (code=upper(btrim(code)) AND length(code) BETWEEN 1 AND 64),
 version integer NOT NULL CHECK (version>0),
 proposed_by uuid NOT NULL,
 submitted_at timestamptz NOT NULL DEFAULT now(),
 payload jsonb NOT NULL CHECK (jsonb_typeof(payload)='object' AND payload <> '{}'::jsonb),
 CHECK ((kind='handover')=(source_department_id<>department_id)),
 FOREIGN KEY(institution_id,department_id) REFERENCES app_private.departments(institution_id,id),
 FOREIGN KEY(institution_id,source_department_id) REFERENCES app_private.departments(institution_id,id),
 FOREIGN KEY(institution_id,proposed_by) REFERENCES app_private.accounts(institution_id,id),
 UNIQUE(institution_id,department_id,kind,code,version),
 UNIQUE(institution_id,department_id,kind,id,proposed_by)
);
CREATE TABLE app_private.academic_decisions (
 proposal_id uuid PRIMARY KEY,
 institution_id uuid NOT NULL,
 department_id uuid NOT NULL,
 kind text NOT NULL,
 proposed_by uuid NOT NULL,
 reviewed_by uuid NOT NULL CHECK (reviewed_by<>proposed_by),
 reviewed_at timestamptz NOT NULL DEFAULT now(),
 approved boolean NOT NULL,
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 3 AND 240),
 FOREIGN KEY(institution_id,department_id,kind,proposal_id,proposed_by)
 REFERENCES app_private.academic_proposals(institution_id,department_id,kind,id,proposed_by),
 FOREIGN KEY(institution_id,reviewed_by) REFERENCES app_private.accounts(institution_id,id),
 UNIQUE(institution_id,department_id,kind,proposal_id,approved)
);
CREATE TABLE app_private.academic_year_versions (
 proposal_id uuid PRIMARY KEY,
 institution_id uuid NOT NULL, department_id uuid NOT NULL,
 kind text NOT NULL DEFAULT 'year' CHECK(kind='year'),
 approved boolean NOT NULL DEFAULT true CHECK(approved),
 starts_on date NOT NULL, ends_on date NOT NULL,
 odd_start date NOT NULL,odd_end date NOT NULL,
 even_start date NOT NULL,even_end date NOT NULL,
 CHECK(starts_on<=odd_start AND odd_start<odd_end AND odd_end<even_start
   AND even_start<even_end AND even_end<=ends_on AND ends_on-starts_on<400),
 FOREIGN KEY(institution_id,department_id,kind,proposal_id,approved)
 REFERENCES app_private.academic_decisions(institution_id,department_id,kind,proposal_id,approved)
);
CREATE TABLE app_private.batch_scheme_versions (
 proposal_id uuid PRIMARY KEY,
 institution_id uuid NOT NULL,department_id uuid NOT NULL,
 kind text NOT NULL DEFAULT 'batch' CHECK(kind='batch'),
 scheme_kind text NOT NULL DEFAULT 'scheme' CHECK(scheme_kind='scheme'),
 approved boolean NOT NULL DEFAULT true CHECK(approved),
 scheme_proposal_id uuid NOT NULL,
 effective_on date NOT NULL,
 admission_year integer NOT NULL CHECK(admission_year BETWEEN 1900 AND 2199),
 sections text[] NOT NULL CHECK(cardinality(sections)>0),
 CHECK(extract(year FROM effective_on)>=admission_year),
 FOREIGN KEY(institution_id,department_id,kind,proposal_id,approved)
 REFERENCES app_private.academic_decisions(institution_id,department_id,kind,proposal_id,approved),
 FOREIGN KEY(institution_id,department_id,scheme_kind,scheme_proposal_id,approved)
 REFERENCES app_private.academic_decisions(institution_id,department_id,kind,proposal_id,approved)
);
DO $$
DECLARE tbl text; app_role text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['academic_proposals','academic_decisions','academic_year_versions','batch_scheme_versions'] LOOP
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
