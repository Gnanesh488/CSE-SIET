-- Future hosted storage. No web role is authorized to query these tables.
BEGIN;
CREATE TABLE app_private.administration_events (
  institution_id uuid NOT NULL,
  department_id uuid NOT NULL,
  id uuid NOT NULL,
  actor_id uuid NOT NULL,
  service text NOT NULL CHECK (service IN ('meetings','notices','calendar','tasks','inventory','budget','documents')),
  event_kind text NOT NULL CHECK (length(event_kind) BETWEEN 1 AND 60),
  entity_ref text NOT NULL CHECK (length(entity_ref) BETWEEN 1 AND 256),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload)='object'),
  PRIMARY KEY (institution_id,department_id,id),
  FOREIGN KEY (institution_id,department_id) REFERENCES app_private.departments(institution_id,id),
  FOREIGN KEY (institution_id,actor_id) REFERENCES app_private.accounts(institution_id,id)
);
CREATE INDEX administration_history ON app_private.administration_events
 (institution_id,department_id,service,entity_ref,occurred_at);
CREATE UNIQUE INDEX unique_issued_document ON app_private.administration_events
 (institution_id,department_id,(payload->>'number')) WHERE event_kind='issuedLetter';
CREATE UNIQUE INDEX unique_circular ON app_private.administration_events
 (institution_id,department_id,(payload->>'number')) WHERE event_kind='circular';
CREATE UNIQUE INDEX unique_acknowledgement ON app_private.administration_events
 (institution_id,department_id,entity_ref,actor_id) WHERE event_kind='readCircular';
CREATE UNIQUE INDEX unique_inventory_code ON app_private.administration_events
 (institution_id,department_id,upper(payload->>'code')) WHERE event_kind IN ('lab','asset','stock');
-- One issuance and at most one revocation per opaque identifier.
CREATE TABLE app_private.verification_events (
  institution_id uuid NOT NULL,
  department_id uuid NOT NULL,
  verification_id uuid NOT NULL,
  source_event uuid NOT NULL,
  stage text NOT NULL CHECK (stage IN ('issued','revoked')),
  issued_stage text GENERATED ALWAYS AS ('issued'::text) STORED,
  PRIMARY KEY (verification_id,stage),
  UNIQUE (institution_id,department_id,verification_id,stage),
  FOREIGN KEY (institution_id,department_id,verification_id,issued_stage)
    REFERENCES app_private.verification_events(institution_id,department_id,verification_id,stage),
  FOREIGN KEY (institution_id,department_id,source_event)
    REFERENCES app_private.administration_events(institution_id,department_id,id),
  UNIQUE (institution_id,department_id,source_event)
);
DO $$
DECLARE tbl text; app_role text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['administration_events','verification_events'] LOOP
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
