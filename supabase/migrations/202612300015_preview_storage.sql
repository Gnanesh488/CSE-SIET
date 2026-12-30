-- Dedicated synthetic CSE instance only. Separate from the normalized production tables.
BEGIN;
CREATE TABLE app_private.preview_head (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  revision integer NOT NULL CHECK (revision >= 0),
  manifest text NOT NULL
);
INSERT INTO app_private.preview_head(revision, manifest) VALUES (0, '');
CREATE TABLE app_private.preview_parts (
  part text PRIMARY KEY CHECK (part ~ '^[a-z]+$'),
  sealed text NOT NULL CHECK (length(sealed) > 36)
);
CREATE TABLE app_private.preview_deliveries (
  revision integer PRIMARY KEY,
  sealed text NOT NULL CHECK (length(sealed) > 36)
);
ALTER TABLE app_private.preview_head ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_private.preview_parts ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_private.preview_deliveries ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.siet_preview_read(known_revision integer)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('revision',revision) ||
    CASE WHEN known_revision = revision THEN '{}'::jsonb ELSE
      jsonb_build_object('manifest',manifest,'parts',
        (SELECT jsonb_object_agg(part,sealed) FROM app_private.preview_parts))
    END FROM app_private.preview_head
$$;

CREATE FUNCTION public.siet_preview_save(expected_revision integer, new_manifest text, changes jsonb, delivery text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n integer;
BEGIN
  IF jsonb_typeof(changes) IS DISTINCT FROM 'object' OR length(new_manifest) <= 36 THEN
    RAISE EXCEPTION 'Invalid snapshot';
  END IF;
  UPDATE app_private.preview_head SET revision=revision+1, manifest=new_manifest
    WHERE revision=expected_revision RETURNING revision INTO n;
  IF n IS NULL THEN RAISE EXCEPTION 'Stale revision' USING ERRCODE='40001'; END IF;
  INSERT INTO app_private.preview_parts(part,sealed)
    SELECT key,value FROM jsonb_each_text(changes)
    ON CONFLICT (part) DO UPDATE SET sealed=excluded.sealed;
  IF delivery IS NOT NULL THEN
    INSERT INTO app_private.preview_deliveries VALUES (n,delivery);
  END IF;
  RETURN n;
END
$$;

CREATE FUNCTION public.siet_preview_delivery(requested_revision integer)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT sealed FROM app_private.preview_deliveries WHERE revision=requested_revision
$$;

REVOKE ALL ON FUNCTION public.siet_preview_read(integer),
  public.siet_preview_save(integer,text,jsonb,text),
  public.siet_preview_delivery(integer) FROM PUBLIC;
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=r) THEN
      EXECUTE format('REVOKE ALL ON TABLE app_private.preview_head,app_private.preview_parts,app_private.preview_deliveries FROM %I',r);
      EXECUTE format('REVOKE ALL ON FUNCTION public.siet_preview_read(integer),public.siet_preview_save(integer,text,jsonb,text),public.siet_preview_delivery(integer) FROM %I',r);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN
    GRANT EXECUTE ON FUNCTION public.siet_preview_read(integer),
      public.siet_preview_save(integer,text,jsonb,text),
      public.siet_preview_delivery(integer) TO service_role;
  END IF;
END
$$;
COMMIT;
