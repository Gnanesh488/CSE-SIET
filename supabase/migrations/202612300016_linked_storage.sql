-- Synthetic bridge only. Keep the original 015 parts for recovery.
BEGIN;
ALTER TABLE app_private.preview_head ADD COLUMN linked boolean NOT NULL DEFAULT false;
CREATE TABLE app_private.preview_entities (
  id text PRIMARY KEY CHECK (id ~ '^[0-9a-f]{64}$'),
  parent_id text REFERENCES app_private.preview_entities(id) DEFERRABLE INITIALLY DEFERRED,
  kind text NOT NULL CHECK (kind ~ '^[a-z_]{1,40}$'),
  revision integer NOT NULL CHECK (revision > 0),
  sealed text NOT NULL CHECK (length(sealed) > 36),
  CHECK ((kind='workspace') = (parent_id IS NULL)),
  CHECK (parent_id <> id)
);
CREATE UNIQUE INDEX preview_root ON app_private.preview_entities(kind) WHERE parent_id IS NULL;
CREATE INDEX preview_children ON app_private.preview_entities(parent_id,kind);
ALTER TABLE app_private.preview_entities ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.preview_entities FROM PUBLIC;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=r) THEN
      EXECUTE format('REVOKE ALL ON app_private.preview_entities FROM %I',r);
    END IF;
  END LOOP;
END
$$;

CREATE OR REPLACE FUNCTION public.siet_preview_read(known_revision integer)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('revision', revision, 'linked', linked) ||
    CASE WHEN known_revision = revision THEN '{}'::jsonb ELSE
      jsonb_build_object('manifest',manifest,'parts',CASE WHEN linked THEN
        (SELECT jsonb_object_agg(kind || ':' || coalesce(parent_id,'-') || ':' || id,sealed)
          FROM app_private.preview_entities)
      ELSE (SELECT jsonb_object_agg(part,sealed) FROM app_private.preview_parts) END)
    END FROM app_private.preview_head
$$;

CREATE OR REPLACE FUNCTION public.siet_preview_save(expected_revision integer, new_manifest text, changes jsonb, delivery text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n integer;
BEGIN
  IF jsonb_typeof(changes->'upsert') IS DISTINCT FROM 'object' OR
     jsonb_typeof(changes->'remove') IS DISTINCT FROM 'array' OR
     length(new_manifest) <= 36 THEN
    RAISE EXCEPTION 'Use the linked storage adapter';
  END IF;
  UPDATE app_private.preview_head SET revision=revision+1, manifest=new_manifest, linked=true
    WHERE revision=expected_revision RETURNING revision INTO n;
  IF n IS NULL THEN RAISE EXCEPTION 'Stale revision' USING ERRCODE='40001'; END IF;
  DELETE FROM app_private.preview_entities WHERE id IN
    (SELECT jsonb_array_elements_text(changes->'remove'));
  INSERT INTO app_private.preview_entities(id,parent_id,kind,revision,sealed)
    SELECT split_part(key,':',3),nullif(split_part(key,':',2),'-'),split_part(key,':',1),n,value
    FROM jsonb_each_text(changes->'upsert')
    ON CONFLICT (id) DO UPDATE SET sealed=excluded.sealed,revision=n;
  IF NOT EXISTS (SELECT FROM app_private.preview_entities WHERE kind='workspace') THEN
    RAISE EXCEPTION 'Missing workspace root';
  END IF;
  IF delivery IS NOT NULL THEN
    INSERT INTO app_private.preview_deliveries VALUES (n,delivery);
  END IF;
  RETURN n;
END
$$;
COMMIT;
