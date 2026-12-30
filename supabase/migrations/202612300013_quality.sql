-- Future hosted storage. No web role is authorized to query these tables.
BEGIN;
CREATE TABLE app_private.quality_events (
  institution_id uuid NOT NULL,
  department_id uuid NOT NULL,
  id uuid NOT NULL,
  actor_id uuid NOT NULL,
  service text NOT NULL CHECK (service IN ('outcomes','nba','naac','audits','development')),
  event_kind text NOT NULL CHECK (length(event_kind) BETWEEN 1 AND 60),
  entity_ref text NOT NULL CHECK (length(entity_ref) BETWEEN 1 AND 256),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload)='object'),
  PRIMARY KEY (institution_id,department_id,id),
  FOREIGN KEY (institution_id,department_id) REFERENCES app_private.departments(institution_id,id),
  FOREIGN KEY (institution_id,actor_id) REFERENCES app_private.accounts(institution_id,id)
);
CREATE INDEX quality_history ON app_private.quality_events
 (institution_id,department_id,service,entity_ref,occurred_at);
CREATE TABLE app_private.quality_publications (
  institution_id uuid NOT NULL,
  department_id uuid NOT NULL,
  source_event uuid NOT NULL,
  offering_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot)='object' AND
    snapshot ? 'rows' AND jsonb_typeof(snapshot->'rows')='array'),
  PRIMARY KEY (institution_id,department_id,offering_id,revision),
  UNIQUE (institution_id,department_id,source_event),
  FOREIGN KEY (institution_id,department_id,source_event)
    REFERENCES app_private.quality_events(institution_id,department_id,id)
);
DO $$
DECLARE tbl text; app_role text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['quality_events','quality_publications'] LOOP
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
