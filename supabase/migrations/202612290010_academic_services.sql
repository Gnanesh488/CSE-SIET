-- Private event history for P2. Binary content belongs in private object storage.
BEGIN;
CREATE TABLE app_private.academic_service_events (
  institution_id uuid NOT NULL,
  department_id uuid NOT NULL,
  id uuid NOT NULL,
  service text NOT NULL CHECK (service IN ('exams','workload','learning','diary','leave','parents')),
  event_kind text NOT NULL CHECK(length(event_kind) BETWEEN 1 AND 60),
  entity_ref text NOT NULL CHECK(length(entity_ref) BETWEEN 1 AND 256),
  actor_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
  PRIMARY KEY(institution_id,department_id,id),
  FOREIGN KEY(institution_id,department_id) REFERENCES app_private.departments(institution_id,id),
  FOREIGN KEY(institution_id,actor_id) REFERENCES app_private.accounts(institution_id,id),
  CHECK(actor_id IS NOT NULL OR (service='parents' AND event_kind='message'))
);
CREATE INDEX academic_service_history ON app_private.academic_service_events
 (institution_id,department_id,service,entity_ref,created_at);
CREATE TABLE app_private.academic_service_receipts (
 institution_id uuid NOT NULL,department_id uuid NOT NULL,
 actor_id uuid NOT NULL,operation_id uuid NOT NULL,event_id uuid NOT NULL,
 payload_digest text NOT NULL CHECK(length(payload_digest)=64),
 PRIMARY KEY(institution_id,department_id,actor_id,operation_id),
 FOREIGN KEY(institution_id,actor_id) REFERENCES app_private.accounts(institution_id,id),
 FOREIGN KEY(institution_id,department_id,event_id)
 REFERENCES app_private.academic_service_events(institution_id,department_id,id)
);
DO $$
DECLARE tbl text; app_role text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['academic_service_events','academic_service_receipts'] LOOP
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
