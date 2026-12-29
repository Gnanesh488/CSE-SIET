-- Private synthetic schema. The application must authorize the complete transaction.
BEGIN;
CREATE TABLE app_private.ia_components (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 institution_id uuid NOT NULL, department_id uuid NOT NULL, offering_id uuid NOT NULL,
 position_no smallint NOT NULL CHECK(position_no BETWEEN 1 AND 100),
 name text NOT NULL CHECK(length(btrim(name)) BETWEEN 3 AND 80),
 kind text NOT NULL, part text NOT NULL CHECK(part IN ('L','T','P')),
 maximum numeric(8,4) NOT NULL CHECK(maximum>0 AND maximum<=9999.9999),
 due_on date NOT NULL, rule_snapshot jsonb NOT NULL CHECK(jsonb_typeof(rule_snapshot)='object'),
 FOREIGN KEY(institution_id,department_id,offering_id) REFERENCES app_private.course_offerings(institution_id,department_id,id),
 UNIQUE(offering_id,position_no), UNIQUE(offering_id,name),
 UNIQUE(institution_id,department_id,offering_id,id,maximum),
 UNIQUE(institution_id,department_id,offering_id,id)
);
CREATE TABLE app_private.ia_mark_revisions (
 institution_id uuid NOT NULL, department_id uuid NOT NULL, offering_id uuid NOT NULL,
 component_id uuid NOT NULL, student_id uuid NOT NULL, revision integer NOT NULL CHECK(revision>0),
 actor_id uuid NOT NULL, at_time timestamptz NOT NULL DEFAULT now(),
 stage text NOT NULL CHECK(stage IN ('draft','submitted','amended')),
 attempt text NOT NULL CHECK(attempt IN ('Regular','Makeup','Improvement')),
 maximum numeric(8,4) NOT NULL, score numeric(8,4),
 status text NOT NULL CHECK(status IN ('Scored','Absent','Pending','Exempted')),
 reason text NOT NULL CHECK(length(btrim(reason))>=3),
 CHECK((status='Scored' AND score IS NOT NULL AND score BETWEEN 0 AND maximum)
 OR (status<>'Scored' AND score IS NULL AND attempt='Regular')),
 PRIMARY KEY(component_id,student_id,revision),
 FOREIGN KEY(institution_id,department_id,offering_id,component_id,maximum)
 REFERENCES app_private.ia_components(institution_id,department_id,offering_id,id,maximum),
 FOREIGN KEY(offering_id,student_id) REFERENCES app_private.course_enrolments(offering_id,student_id),
 FOREIGN KEY(institution_id,actor_id) REFERENCES app_private.accounts(institution_id,id)
);
CREATE TABLE app_private.ia_review_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 institution_id uuid NOT NULL, department_id uuid NOT NULL, offering_id uuid NOT NULL, component_id uuid NOT NULL,
 actor_id uuid NOT NULL, at_time timestamptz NOT NULL DEFAULT now(),
 action text NOT NULL CHECK(action IN ('request','approve','reject','lock','publish','supersede')),
 reason text NOT NULL CHECK(length(btrim(reason))>=3),
 details jsonb NOT NULL CHECK(jsonb_typeof(details)='object'),
 FOREIGN KEY(institution_id,department_id,offering_id,component_id)
 REFERENCES app_private.ia_components(institution_id,department_id,offering_id,id),
 FOREIGN KEY(institution_id,actor_id) REFERENCES app_private.accounts(institution_id,id)
);
CREATE UNIQUE INDEX ia_stage_once ON app_private.ia_review_events(component_id,action) WHERE action IN ('lock','publish');
DO $$
DECLARE tbl text; app_role text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['ia_components','ia_mark_revisions','ia_review_events'] LOOP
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
