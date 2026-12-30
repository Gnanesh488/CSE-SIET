-- Synthetic preview uses the private JSON store. These are the hosted storage contracts.
BEGIN;
CREATE TABLE app_private.report_events (
 institution_id uuid NOT NULL,
 department_id uuid,
 id uuid NOT NULL,
 actor_id uuid NOT NULL,
 active_grant uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT now(),
 kind text NOT NULL CHECK (kind IN ('template','schedule','review','stop','retry','failure','preferences','policy','generation','download')),
 payload jsonb NOT NULL CHECK (jsonb_typeof(payload)='object'),
 PRIMARY KEY(institution_id,id),
 FOREIGN KEY(institution_id,department_id) REFERENCES app_private.departments(institution_id,id),
 FOREIGN KEY(institution_id,actor_id) REFERENCES app_private.accounts(institution_id,id)
);
CREATE INDEX report_history ON app_private.report_events (institution_id,actor_id,active_grant,recorded_at);
CREATE TABLE app_private.report_snapshots (
 institution_id uuid NOT NULL,
 event_id uuid NOT NULL,
 recipient_id uuid NOT NULL,
 recipient_grant uuid NOT NULL,
 schedule_id uuid,
 run_day date,
 reference text NOT NULL CHECK (length(reference) BETWEEN 16 AND 128),
 snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot)='object' AND snapshot ? 'rows' AND jsonb_typeof(snapshot->'rows')='array'),
 PRIMARY KEY(institution_id,event_id),
 FOREIGN KEY(institution_id,event_id) REFERENCES app_private.report_events(institution_id,id),
 FOREIGN KEY(institution_id,schedule_id) REFERENCES app_private.report_events(institution_id,id),
 FOREIGN KEY(institution_id,recipient_id) REFERENCES app_private.accounts(institution_id,id),
 CHECK ((schedule_id IS NULL) = (run_day IS NULL)),
 UNIQUE(institution_id,schedule_id,recipient_id,recipient_grant,run_day)
);
DO $$
DECLARE tbl text; app_role text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['report_events','report_snapshots'] LOOP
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
