BEGIN;
CREATE SCHEMA IF NOT EXISTS pakkom_v25;
REVOKE ALL ON SCHEMA pakkom_v25 FROM PUBLIC;
CREATE TABLE IF NOT EXISTS pakkom_v25.classes (id text PRIMARY KEY, name text NOT NULL);
CREATE TABLE IF NOT EXISTS pakkom_v25.students (nis text PRIMARY KEY, name text NOT NULL, class_id text NOT NULL REFERENCES pakkom_v25.classes(id));
CREATE TABLE IF NOT EXISTS pakkom_v25.accounts (auth_id uuid PRIMARY KEY, legacy_firebase_uid text UNIQUE, role text NOT NULL CHECK(role IN ('admin','student')), nis text UNIQUE REFERENCES pakkom_v25.students(nis), active boolean NOT NULL DEFAULT false, helper_class text REFERENCES pakkom_v25.classes(id), CHECK ((role='student' AND nis IS NOT NULL) OR (role='admin' AND nis IS NULL AND helper_class IS NULL)));
CREATE INDEX IF NOT EXISTS students_class_idx ON pakkom_v25.students(class_id);
COMMIT;
