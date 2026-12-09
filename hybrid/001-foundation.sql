-- V24.0 foundation; applied to Neon, no production cutover.
BEGIN;
CREATE SCHEMA IF NOT EXISTS pakkom;
REVOKE ALL ON SCHEMA pakkom FROM PUBLIC;
CREATE TABLE IF NOT EXISTS pakkom.accounts (firebase_uid text PRIMARY KEY, role text NOT NULL CHECK(role IN ('admin','student')), nis text UNIQUE, name text NOT NULL, kelas text, attendance_helper boolean NOT NULL DEFAULT false, helper_class text, active boolean NOT NULL DEFAULT true, CHECK(role <> 'student' OR nis IS NOT NULL));
CREATE TABLE IF NOT EXISTS pakkom.attendance (source_id text PRIMARY KEY, nis text NOT NULL, kelas text NOT NULL, day date NOT NULL, status text NOT NULL CHECK(status IN ('Hadir','Sakit','Izin','Alpa')), payload jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS attendance_nis_day ON pakkom.attendance(nis,day);
CREATE INDEX IF NOT EXISTS attendance_class_day ON pakkom.attendance(kelas,day);
CREATE TABLE IF NOT EXISTS pakkom.academic_records (source_id text PRIMARY KEY, nis text NOT NULL, semester text NOT NULL, payload jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS academic_nis_semester ON pakkom.academic_records(nis,semester);
CREATE TABLE IF NOT EXISTS pakkom.migration_runs (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, collection text NOT NULL, started_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz, source_count integer, target_count integer, state text NOT NULL DEFAULT 'pending');
CREATE TABLE IF NOT EXISTS pakkom.sync_outbox (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, scope text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), delivered_at timestamptz);
COMMIT;