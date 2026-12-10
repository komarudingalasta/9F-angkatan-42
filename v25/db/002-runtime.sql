BEGIN;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='pakkom_v25_runtime') THEN CREATE ROLE pakkom_v25_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS; END IF; END $$;
GRANT USAGE ON SCHEMA pakkom_v25 TO pakkom_v25_runtime;
GRANT SELECT ON pakkom_v25.accounts,pakkom_v25.students,pakkom_v25.classes TO pakkom_v25_runtime;
CREATE TABLE IF NOT EXISTS pakkom_v25.audit_log (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor uuid NOT NULL, action text NOT NULL, target text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS pakkom_v25.sync_versions (scope text PRIMARY KEY, version bigint NOT NULL DEFAULT 0 CHECK(version>=0));
GRANT SELECT ON pakkom_v25.sync_versions TO pakkom_v25_runtime;
COMMIT;
