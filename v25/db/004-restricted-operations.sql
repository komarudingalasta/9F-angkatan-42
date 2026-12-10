BEGIN;
SET LOCAL search_path = pakkom_v25, pg_catalog;

ALTER TABLE accounts ADD COLUMN session_not_before timestamptz;
CREATE TABLE login_identities (
  nis text PRIMARY KEY REFERENCES accounts(nis),
  verified_email text NOT NULL CHECK (length(verified_email) BETWEEN 3 AND 254 AND position('@' IN verified_email) > 1),
  verified_at timestamptz NOT NULL
);
CREATE UNIQUE INDEX login_identities_email_idx ON login_identities(lower(verified_email));

CREATE FUNCTION resolve_student_login(student_nis text) RETURNS TABLE(auth_id uuid, email text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT a.auth_id, l.verified_email FROM pakkom_v25.login_identities l
  JOIN pakkom_v25.accounts a USING (nis)
  WHERE l.nis = student_nis AND a.active AND a.role = 'student'
$$;

CREATE FUNCTION school_day_kind(school_day date) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  custom_kind text;
  settings jsonb;
BEGIN
  SELECT kind INTO custom_kind FROM pakkom_v25.school_days WHERE day = school_day;
  IF FOUND THEN RETURN custom_kind; END IF;
  SELECT value INTO settings FROM pakkom_v25.application_settings WHERE key = 'school_calendar';
  IF school_day IN ('2026-01-01','2026-01-16','2026-02-17','2026-03-19','2026-03-21',
      '2026-03-22','2026-04-03','2026-04-05','2026-05-01','2026-05-14','2026-05-27',
      '2026-05-31','2026-06-01','2026-06-16','2026-08-17','2026-08-25','2026-12-25') THEN
    RETURN 'holiday';
  END IF;
  IF coalesce((settings->>'cuti')::boolean, true) AND school_day IN ('2026-02-16','2026-03-18',
      '2026-03-20','2026-03-23','2026-03-24','2026-05-15','2026-05-28','2026-12-24') THEN
    RETURN 'leave';
  END IF;
  IF coalesce(settings->'days','[1,2,3,4,5]'::jsonb) @> to_jsonb(extract(dow from school_day)::integer) THEN
    RETURN 'active';
  END IF;
  RETURN 'holiday';
END $$;

CREATE TABLE rate_limits (
  bucket text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  hits integer NOT NULL CHECK (hits > 0)
);

CREATE FUNCTION take_rate_limit(bucket_id text, max_hits integer) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  window_time timestamptz := date_trunc('minute', statement_timestamp());
  count_hits integer;
BEGIN
  IF bucket_id !~ '^(auth|api):[0-9a-f]{64}$' OR max_hits NOT BETWEEN 1 AND 240 THEN
    RETURN false;
  END IF;
  INSERT INTO pakkom_v25.rate_limits AS rate VALUES (bucket_id, window_time, 1)
  ON CONFLICT (bucket) DO UPDATE SET
    hits = CASE WHEN rate.window_start = window_time THEN rate.hits + 1 ELSE 1 END,
    window_start = window_time
  WHERE rate.window_start < window_time OR rate.hits < max_hits
  RETURNING hits INTO count_hits;
  RETURN count_hits IS NOT NULL;
END $$;

CREATE FUNCTION set_account_active(actor_id uuid, target_id uuid, enabled boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  -- Portal account creation and administrator lifecycle are delegated to operators.
  IF NOT EXISTS (SELECT FROM pakkom_v25.accounts WHERE auth_id = actor_id AND active AND role = 'admin') THEN
    RAISE insufficient_privilege;
  END IF;
  UPDATE pakkom_v25.accounts SET active = enabled,
    session_not_before = CASE WHEN enabled THEN session_not_before ELSE clock_timestamp() END
    WHERE auth_id = target_id AND role = 'student';
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO pakkom_v25.audit_log(actor, action, target)
    VALUES (actor_id, CASE WHEN enabled THEN 'account.activate' ELSE 'account.deactivate' END, target_id::text);
  RETURN true;
END $$;

CREATE FUNCTION change_attendance(actor_id uuid, student_nis text, attendance_day date, new_status text, new_note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actor pakkom_v25.accounts%ROWTYPE;
  student_class text;
  previous_source text;
BEGIN
  PERFORM pg_advisory_xact_lock_shared(2501);
  SELECT * INTO actor FROM pakkom_v25.accounts WHERE auth_id = actor_id AND active FOR SHARE;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  SELECT class_id INTO student_class FROM pakkom_v25.students WHERE nis = student_nis FOR UPDATE;
  IF NOT FOUND THEN RAISE no_data_found; END IF;
  IF actor.role <> 'admin' THEN
    IF actor.helper_class IS DISTINCT FROM student_class
      OR new_status IS NULL OR new_status NOT IN ('Hadir', 'Alpa') OR new_note <> ''
      OR attendance_day <> (statement_timestamp() AT TIME ZONE 'Asia/Jakarta')::date
      OR NOT EXISTS (SELECT FROM pakkom_v25.attendance_duties
          WHERE auth_id = actor_id AND class_id = student_class AND day = attendance_day FOR SHARE)
      OR pakkom_v25.school_day_kind(attendance_day) <> 'active' THEN
      RAISE insufficient_privilege;
    END IF;
  END IF;
  IF new_status IS NOT NULL AND pakkom_v25.school_day_kind(attendance_day) <> 'active' THEN
    RAISE check_violation;
  END IF;
  IF new_status IS NULL THEN
    IF EXISTS (SELECT FROM pakkom_v25.attendance WHERE nis = student_nis AND day = attendance_day AND leave_id IS NOT NULL) THEN
      RAISE insufficient_privilege;
    END IF;
    DELETE FROM pakkom_v25.attendance WHERE nis = student_nis AND day = attendance_day AND leave_id IS NULL;
  ELSE
    INSERT INTO pakkom_v25.attendance AS old (nis, day, class_id, status, source, note, locked)
    VALUES (student_nis, attendance_day, student_class, new_status,
      CASE WHEN actor.role = 'admin' THEN 'Manual' ELSE 'Petugas Siswa' END,
      new_note, actor.role = 'admin')
    ON CONFLICT (nis, day) DO UPDATE SET status = excluded.status, source = excluded.source,
      note = excluded.note, locked = excluded.locked, updated_at = now()
    WHERE old.leave_id IS NULL AND (actor.role = 'admin' OR (NOT old.locked AND old.source <> 'Manual'))
    RETURNING source INTO previous_source;
    IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  END IF;
  INSERT INTO pakkom_v25.audit_log(actor, action, target) VALUES
    (actor_id, CASE WHEN new_status IS NULL THEN 'attendance.delete' ELSE 'attendance.save' END,
      student_nis || ':' || attendance_day::text);
  INSERT INTO pakkom_v25.sync_versions AS current (scope, version)
    VALUES ('attendance', 1), ('attendance:' || student_nis, 1)
    ON CONFLICT (scope) DO UPDATE SET version = current.version + 1;
END $$;

REVOKE ALL ON FUNCTION resolve_student_login(text), school_day_kind(date), take_rate_limit(text,integer), set_account_active(uuid,uuid,boolean),
  change_attendance(uuid,text,date,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION resolve_student_login(text), take_rate_limit(text,integer), set_account_active(uuid,uuid,boolean),
  change_attendance(uuid,text,date,text,text) TO pakkom_v25_runtime;
COMMIT;
