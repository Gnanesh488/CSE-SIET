-- P1.1: partial identity master schema. No provider linking or application
-- policies yet. Apply to synthetic/test databases only; not to production.
BEGIN;
CREATE SCHEMA app_private;
REVOKE ALL ON SCHEMA app_private FROM PUBLIC;

CREATE TABLE app_private.institutions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  code text NOT NULL UNIQUE CHECK (length(btrim(code)) BETWEEN 1 AND 64),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 256),
  timezone text NOT NULL CHECK (length(btrim(timezone)) BETWEEN 1 AND 128),
  status text NOT NULL CHECK (status IN ('active','inactive','suspended','archived')),
  row_version bigint NOT NULL DEFAULT 1 CHECK (row_version > 0)
);
CREATE TABLE app_private.departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES app_private.institutions(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  code text NOT NULL CHECK (length(btrim(code)) BETWEEN 1 AND 64),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 256),
  status text NOT NULL CHECK (status IN ('active','inactive','suspended','archived')),
  row_version bigint NOT NULL DEFAULT 1 CHECK (row_version > 0),
  UNIQUE (institution_id,id), UNIQUE (institution_id,code)
);
CREATE TABLE app_private.people (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES app_private.institutions(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  full_name text NOT NULL CHECK (length(btrim(full_name)) BETWEEN 1 AND 256),
  status text NOT NULL CHECK (status IN ('active','inactive','suspended','archived')),
  row_version bigint NOT NULL DEFAULT 1 CHECK (row_version > 0),
  UNIQUE (institution_id,id)
  -- photo_file_id deferred until the scoped file repository exists.
);
CREATE TABLE app_private.identity_identifiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES app_private.institutions(id),
  person_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  kind text NOT NULL CHECK (kind IN ('usn','employee_id','admission_number')),
  normalized_value text NOT NULL CHECK (normalized_value ~ '^[A-Z0-9-]{1,64}$'),
  valid_from timestamptz NOT NULL,
  valid_until timestamptz,
  verified_at timestamptz,
  row_version bigint NOT NULL DEFAULT 1 CHECK (row_version > 0),
  FOREIGN KEY (institution_id,person_id) REFERENCES app_private.people(institution_id,id),
  UNIQUE (institution_id,id), UNIQUE (institution_id,kind,normalized_value),
  CHECK (valid_until IS NULL OR valid_until > valid_from)
);
CREATE INDEX ON app_private.identity_identifiers(institution_id,person_id);
CREATE TABLE app_private.accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES app_private.institutions(id),
  person_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  auth_subject uuid NOT NULL UNIQUE, -- provider FK deferred until provider integration
  status text NOT NULL CHECK (status IN ('pending','active','suspended','deactivated')),
  first_login_required boolean NOT NULL,
  verified_recovery_contact text,
  credential_epoch integer NOT NULL DEFAULT 0 CHECK (credential_epoch >= 0),
  row_version bigint NOT NULL DEFAULT 1 CHECK (row_version > 0),
  FOREIGN KEY (institution_id,person_id) REFERENCES app_private.people(institution_id,id),
  UNIQUE (institution_id,id), UNIQUE (institution_id,person_id)
);
CREATE TABLE app_private.department_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id uuid NOT NULL REFERENCES app_private.institutions(id),
  department_id uuid NOT NULL,
  person_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  membership_type text NOT NULL CHECK (membership_type IN ('student','staff')),
  valid_from timestamptz NOT NULL,
  valid_until timestamptz,
  status text NOT NULL CHECK (status IN ('pending','active','expired','revoked','archived')),
  row_version bigint NOT NULL DEFAULT 1 CHECK (row_version > 0),
  FOREIGN KEY (institution_id,department_id) REFERENCES app_private.departments(institution_id,id),
  FOREIGN KEY (institution_id,person_id) REFERENCES app_private.people(institution_id,id),
  UNIQUE (institution_id,id), UNIQUE (institution_id,department_id,id),
  UNIQUE (institution_id,department_id,person_id,valid_from),
  CHECK (valid_until IS NULL OR valid_until > valid_from)
);
CREATE INDEX ON app_private.department_memberships(institution_id,person_id);
-- No policies means deny by default to non-bypass RLS roles. The owner and
-- superusers/BYPASSRLS are privileged maintenance identities, not app users.
DO $$
DECLARE tbl text;
DECLARE app_role text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['institutions','departments','people','identity_identifiers','accounts','department_memberships'] LOOP
    EXECUTE format('ALTER TABLE app_private.%I ENABLE ROW LEVEL SECURITY',tbl);
    EXECUTE format('ALTER TABLE app_private.%I FORCE ROW LEVEL SECURITY',tbl);
    EXECUTE format('REVOKE ALL ON TABLE app_private.%I FROM PUBLIC',tbl);
    FOREACH app_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=app_role) THEN
        EXECUTE format('REVOKE ALL ON TABLE app_private.%I FROM %I',tbl,app_role);
      END IF;
    END LOOP;
  END LOOP;
  FOREACH app_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname=app_role) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA app_private FROM %I',app_role);
    END IF;
  END LOOP;
END $$;
COMMIT;
