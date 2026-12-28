-- P1.2 private IAM tables. No browser, service or anonymous grants.
BEGIN;
CREATE TABLE app_private.roles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 institution_id uuid NOT NULL REFERENCES app_private.institutions(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 code text NOT NULL CHECK(code IN ('admin','hod','faculty','student','mentor','coordinator','office','lab')),
 name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 120),
 is_privileged boolean NOT NULL,
 status text NOT NULL CHECK(status IN ('active','inactive','suspended','archived')),
 row_version bigint NOT NULL DEFAULT 1 CHECK(row_version>0),
 CHECK(code NOT IN ('admin','hod') OR is_privileged),
 UNIQUE(institution_id,id), UNIQUE(institution_id,code), UNIQUE(institution_id,id,code)
);
CREATE TABLE app_private.permissions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 created_at timestamptz NOT NULL DEFAULT now(),
 code text NOT NULL UNIQUE CHECK(code ~ '^PERM-[0-9]{3}$'),
 resource_type text NOT NULL CHECK(btrim(resource_type)<>''),
 action text NOT NULL CHECK(btrim(action)<>''),
 sensitivity text NOT NULL CHECK(sensitivity IN ('internal','restricted','confidential')),
 row_version bigint NOT NULL DEFAULT 1 CHECK(row_version>0)
);
INSERT INTO app_private.permissions(code,resource_type,action,sensitivity) VALUES
 ('PERM-001','session','authenticate','restricted'),
 ('PERM-002','account','manage','restricted'),
 ('PERM-003','institution','configure','internal'),
 ('PERM-004','institution_grant','manage','restricted'),
 ('PERM-005','role_grant','manage','restricted'),
 ('PERM-006','role_grant','read_own','internal'),
 ('PERM-007','role_grant','review','restricted');
CREATE TABLE app_private.role_permissions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 created_at timestamptz NOT NULL DEFAULT now(),
 institution_id uuid NOT NULL,
 role_id uuid NOT NULL,
 permission_id uuid NOT NULL REFERENCES app_private.permissions(id),
 scope_kind text NOT NULL CHECK(scope_kind IN ('self','institution','department','course','section','lab','session','case','activity','audience','mentor','project','resource')),
 delegable boolean NOT NULL DEFAULT false,
 row_version bigint NOT NULL DEFAULT 1 CHECK(row_version>0),
 FOREIGN KEY(institution_id,role_id) REFERENCES app_private.roles(institution_id,id),
 UNIQUE(institution_id,id), UNIQUE(institution_id,role_id,permission_id),
 UNIQUE(institution_id,role_id,permission_id,scope_kind)
);
CREATE TABLE app_private.role_grants (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 created_at timestamptz NOT NULL DEFAULT now(),
 institution_id uuid NOT NULL, department_id uuid NOT NULL, account_id uuid NOT NULL,
 role_id uuid NOT NULL, role_code text NOT NULL CHECK(role_code<>'admin'),
 scope_key text NOT NULL CHECK(length(btrim(scope_key)) BETWEEN 1 AND 128),
 granted_by uuid NOT NULL CHECK(granted_by<>account_id),
 valid_from timestamptz NOT NULL, valid_until timestamptz, revoked_at timestamptz,
 purpose text NOT NULL CHECK(length(btrim(purpose)) BETWEEN 3 AND 200),
 row_version bigint NOT NULL DEFAULT 1 CHECK(row_version>0),
 CHECK(valid_until IS NULL OR valid_until>valid_from),
 FOREIGN KEY(institution_id,department_id) REFERENCES app_private.departments(institution_id,id),
 FOREIGN KEY(institution_id,account_id) REFERENCES app_private.accounts(institution_id,id),
 FOREIGN KEY(institution_id,role_id,role_code) REFERENCES app_private.roles(institution_id,id,code),
 FOREIGN KEY(institution_id,granted_by) REFERENCES app_private.accounts(institution_id,id),
 UNIQUE(institution_id,id), UNIQUE(institution_id,department_id,id),
 UNIQUE(institution_id,department_id,id,role_id),
 UNIQUE(institution_id,department_id,account_id,role_id,valid_from,scope_key)
);
CREATE INDEX ON app_private.role_grants(institution_id,account_id,valid_from) WHERE revoked_at IS NULL;
CREATE TABLE app_private.institution_grants (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 created_at timestamptz NOT NULL DEFAULT now(),
 institution_id uuid NOT NULL, account_id uuid NOT NULL,
 role_id uuid NOT NULL, role_code text NOT NULL DEFAULT 'admin' CHECK(role_code='admin'),
 granted_by uuid NOT NULL CHECK(granted_by<>account_id),
 valid_from timestamptz NOT NULL, valid_until timestamptz, revoked_at timestamptz,
 purpose text NOT NULL CHECK(length(btrim(purpose)) BETWEEN 3 AND 200),
 row_version bigint NOT NULL DEFAULT 1 CHECK(row_version>0),
 CHECK(valid_until IS NULL OR valid_until>valid_from),
 FOREIGN KEY(institution_id,account_id) REFERENCES app_private.accounts(institution_id,id),
 FOREIGN KEY(institution_id,role_id,role_code) REFERENCES app_private.roles(institution_id,id,code),
 FOREIGN KEY(institution_id,granted_by) REFERENCES app_private.accounts(institution_id,id),
 UNIQUE(institution_id,id), UNIQUE(institution_id,account_id,role_id,valid_from)
);
CREATE TABLE app_private.grant_scope_bindings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 created_at timestamptz NOT NULL DEFAULT now(),
 institution_id uuid NOT NULL, department_id uuid NOT NULL, grant_id uuid NOT NULL,
 role_id uuid NOT NULL, permission_id uuid NOT NULL, scope_kind text NOT NULL,
 scope_key text NOT NULL CHECK(length(btrim(scope_key)) BETWEEN 1 AND 128),
 valid_until timestamptz,
 purpose text NOT NULL CHECK(length(btrim(purpose)) BETWEEN 3 AND 200),
 row_version bigint NOT NULL DEFAULT 1 CHECK(row_version>0),
 FOREIGN KEY(institution_id,department_id,grant_id,role_id)
   REFERENCES app_private.role_grants(institution_id,department_id,id,role_id),
 FOREIGN KEY(institution_id,role_id,permission_id,scope_kind)
   REFERENCES app_private.role_permissions(institution_id,role_id,permission_id,scope_kind),
 UNIQUE(institution_id,id), UNIQUE(institution_id,department_id,id),
 UNIQUE(institution_id,department_id,grant_id,permission_id,scope_kind,scope_key)
);
CREATE TABLE app_private.audit_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 event_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 created_at timestamptz NOT NULL DEFAULT now(),
 institution_id uuid NOT NULL REFERENCES app_private.institutions(id),
 actor_id uuid, department_id uuid, action_code text NOT NULL, resource_type text NOT NULL,
 resource_key uuid, occurred_at timestamptz NOT NULL DEFAULT now(),
 safe_metadata jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(safe_metadata)='object'),
 integrity_hash text,
 FOREIGN KEY(institution_id,actor_id) REFERENCES app_private.accounts(institution_id,id),
 FOREIGN KEY(institution_id,department_id) REFERENCES app_private.departments(institution_id,id)
);
CREATE INDEX ON app_private.audit_events(institution_id,department_id,occurred_at);
CREATE FUNCTION app_private.reject_audit_mutation() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog AS $$
BEGIN
 RAISE EXCEPTION 'Audit events are append-only';
END $$;
REVOKE ALL ON FUNCTION app_private.reject_audit_mutation() FROM PUBLIC;
CREATE TRIGGER protect_audit BEFORE UPDATE OR DELETE OR TRUNCATE ON app_private.audit_events
 FOR EACH STATEMENT EXECUTE FUNCTION app_private.reject_audit_mutation();
DO $$
DECLARE tbl text; app_role text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['roles','permissions','role_permissions','role_grants','institution_grants','grant_scope_bindings','audit_events'] LOOP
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
