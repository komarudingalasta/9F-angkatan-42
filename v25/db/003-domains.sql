BEGIN;
SET LOCAL search_path = pakkom_v25, pg_catalog;

CREATE TABLE school_days (
  day date PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('active', 'holiday', 'leave')),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 500)
);
CREATE TABLE attendance_duties (
  day date NOT NULL,
  class_id text NOT NULL REFERENCES classes(id),
  auth_id uuid NOT NULL REFERENCES accounts(auth_id),
  PRIMARY KEY (day, class_id, auth_id)
);
CREATE INDEX attendance_duties_account_idx ON attendance_duties(auth_id, day);
CREATE TABLE leave_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nis text NOT NULL REFERENCES students(nis),
  start_day date NOT NULL,
  end_day date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('Izin', 'Sakit')),
  status text NOT NULL DEFAULT 'Menunggu' CHECK (status IN ('Menunggu', 'Disetujui', 'Ditolak')),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 2000),
  evidence text NOT NULL CHECK (length(evidence) <= 400000 AND evidence ~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, nis),
  CHECK (end_day - start_day BETWEEN 0 AND 31)
);
CREATE INDEX leave_requests_nis_idx ON leave_requests(nis, start_day);
CREATE TABLE attendance (
  nis text NOT NULL REFERENCES students(nis),
  day date NOT NULL,
  class_id text NOT NULL REFERENCES classes(id),
  status text NOT NULL CHECK (status IN ('Hadir', 'Sakit', 'Izin', 'Alpa')),
  source text NOT NULL CHECK (source IN ('Manual', 'Impor', 'Petugas Siswa', 'Pengajuan')),
  locked boolean NOT NULL DEFAULT false,
  leave_id uuid,
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 500),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (nis, day),
  FOREIGN KEY (leave_id, nis) REFERENCES leave_requests(id, nis),
  CHECK ((source = 'Pengajuan') = (leave_id IS NOT NULL))
);
CREATE INDEX attendance_class_day_idx ON attendance(class_id, day, nis);
CREATE INDEX attendance_day_idx ON attendance(day, nis);

CREATE TABLE coaching_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nis text NOT NULL REFERENCES students(nis),
  day date NOT NULL,
  note text NOT NULL CHECK (length(note) BETWEEN 1 AND 2000),
  author uuid NOT NULL REFERENCES accounts(auth_id)
);
CREATE INDEX coaching_student_day_idx ON coaching_notes(nis, day DESC);

CREATE TABLE subjects (
  id text PRIMARY KEY,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 160)
);
CREATE TABLE academic_records (
  nis text NOT NULL REFERENCES students(nis),
  semester smallint NOT NULL CHECK (semester BETWEEN 1 AND 6),
  subject_id text NOT NULL REFERENCES subjects(id),
  score numeric NOT NULL CHECK (score BETWEEN 0 AND 100),
  PRIMARY KEY (nis, semester, subject_id)
);
CREATE INDEX academic_subject_idx ON academic_records(subject_id);
CREATE TABLE student_summaries (
  nis text NOT NULL REFERENCES students(nis),
  semester smallint NOT NULL CHECK (semester BETWEEN 1 AND 6),
  position integer NOT NULL CHECK (position > 0),
  cohort_size integer NOT NULL CHECK (cohort_size >= position),
  PRIMARY KEY (nis, semester)
);
CREATE TABLE published_reports (
  nis text PRIMARY KEY REFERENCES students(nis),
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  published_at timestamptz
);
CREATE TABLE awards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nis text NOT NULL REFERENCES students(nis),
  kind text NOT NULL,
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  published_at timestamptz
);
CREATE INDEX awards_student_idx ON awards(nis, id);
CREATE TABLE student_profiles (
  nis text PRIMARY KEY REFERENCES students(nis),
  photo text CHECK (length(photo) <= 120000 AND photo ~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$')
);
CREATE TABLE document_identity (
  id text PRIMARY KEY,
  details jsonb NOT NULL CHECK (jsonb_typeof(details) = 'object')
);
CREATE TABLE achievement_preferences (
  nis text PRIMARY KEY REFERENCES students(nis),
  theme text NOT NULL,
  title text NOT NULL DEFAULT '',
  seen uuid[] NOT NULL DEFAULT '{}'
);
CREATE TABLE application_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL
);
CREATE INDEX audit_actor_time_idx ON audit_log(actor, created_at DESC);
REVOKE ALL ON ALL TABLES IN SCHEMA pakkom_v25 FROM PUBLIC;
GRANT SELECT ON attendance, attendance_duties, school_days, subjects,
  academic_records, student_summaries, published_reports, awards TO pakkom_v25_runtime;
GRANT SELECT (id, nis, start_day, end_day, kind, status, note, created_at)
  ON leave_requests TO pakkom_v25_runtime;
COMMIT;
