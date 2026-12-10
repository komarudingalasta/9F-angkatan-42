BEGIN;
SET LOCAL search_path = pakkom_v25, pg_catalog;
ALTER TABLE leave_requests ADD COLUMN client_id uuid;
ALTER TABLE leave_requests ADD UNIQUE (nis, client_id);

CREATE FUNCTION submit_leave(actor_id uuid, request_key uuid, first_day date, last_day date,
  leave_kind text, leave_note text, photo text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  student_nis text;
  request_id uuid;
BEGIN
  SELECT nis INTO student_nis FROM pakkom_v25.accounts
    WHERE auth_id = actor_id AND active AND role = 'student' FOR SHARE;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  INSERT INTO pakkom_v25.leave_requests (nis, client_id, start_day, end_day, kind, note, evidence)
    VALUES (student_nis, request_key, first_day, last_day, leave_kind, leave_note, photo)
    ON CONFLICT (nis, client_id) DO NOTHING RETURNING id INTO request_id;
  IF request_id IS NULL THEN
    SELECT id INTO STRICT request_id FROM pakkom_v25.leave_requests
      WHERE nis = student_nis AND client_id = request_key AND start_day = first_day AND end_day = last_day
        AND kind = leave_kind AND note = leave_note AND evidence = photo;
    RETURN request_id;
  END IF;
  INSERT INTO pakkom_v25.audit_log(actor, action, target) VALUES (actor_id, 'leave.submit', request_id::text);
  RETURN request_id;
END $$;

CREATE FUNCTION decide_leave(actor_id uuid, request_id uuid, decision text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  request pakkom_v25.leave_requests%ROWTYPE;
  active_days integer;
  days_written integer;
BEGIN
  PERFORM 1 FROM pakkom_v25.accounts WHERE auth_id = actor_id AND active AND role = 'admin' FOR SHARE;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  PERFORM pg_advisory_xact_lock_shared(2501);
  SELECT * INTO STRICT request FROM pakkom_v25.leave_requests WHERE id = request_id FOR UPDATE;
  IF decision NOT IN ('Disetujui', 'Ditolak') THEN RAISE check_violation; END IF;
  IF request.status = decision THEN RETURN; END IF;
  IF request.status <> 'Menunggu' THEN RAISE check_violation; END IF;
  IF decision = 'Disetujui' THEN
    PERFORM 1 FROM pakkom_v25.students WHERE nis = request.nis FOR UPDATE;
    WITH days AS MATERIALIZED (
      SELECT request.start_day + offset_days AS day
      FROM generate_series(0, request.end_day - request.start_day) AS offset_days
      WHERE pakkom_v25.school_day_kind(request.start_day + offset_days) = 'active'
      ORDER BY day
    ), saved AS (
      INSERT INTO pakkom_v25.attendance AS old (nis, day, class_id, status, source, locked, leave_id, note)
      SELECT request.nis, day, s.class_id, request.kind, 'Pengajuan', true, request.id, left(request.note, 500)
      FROM days CROSS JOIN pakkom_v25.students s WHERE s.nis = request.nis
      ON CONFLICT (nis, day) DO UPDATE SET status = excluded.status, source = excluded.source,
        locked = true, leave_id = excluded.leave_id, note = excluded.note, updated_at = now()
      WHERE old.leave_id IS NULL
      RETURNING 1
    )
    SELECT (SELECT count(*) FROM days), (SELECT count(*) FROM saved) INTO active_days, days_written;
    IF active_days = 0 OR days_written <> active_days THEN RAISE check_violation; END IF;
    INSERT INTO pakkom_v25.sync_versions AS current (scope, version) VALUES ('attendance', 1), ('attendance:' || request.nis, 1)
      ON CONFLICT (scope) DO UPDATE SET version = current.version + 1;
  END IF;
  UPDATE pakkom_v25.leave_requests SET status = decision WHERE id = request_id;
  INSERT INTO pakkom_v25.audit_log(actor, action, target) VALUES (actor_id, 'leave.' || decision, request_id::text);
END $$;

CREATE FUNCTION save_calendar(actor_id uuid, changes jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM 1 FROM pakkom_v25.accounts WHERE auth_id = actor_id AND active AND role = 'admin' FOR SHARE;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  PERFORM pg_advisory_xact_lock(2501);
  DELETE FROM pakkom_v25.school_days d USING jsonb_to_recordset(changes->'rows') AS row(day date, kind text)
    WHERE d.day = row.day AND row.kind IS NULL;
  INSERT INTO pakkom_v25.school_days(day, kind, note)
    SELECT day, kind, note FROM jsonb_to_recordset(changes->'rows') AS row(day date, kind text, note text)
    WHERE kind IS NOT NULL ORDER BY day ON CONFLICT (day) DO UPDATE SET kind = excluded.kind, note = excluded.note;
  IF changes->'settings' IS NOT NULL THEN
    INSERT INTO pakkom_v25.application_settings(key, value) VALUES ('school_calendar', changes->'settings')
      ON CONFLICT (key) DO UPDATE SET value = excluded.value;
  END IF;
  INSERT INTO pakkom_v25.audit_log(actor, action, target)
    VALUES (actor_id, 'calendar.save', 'school_calendar');
END $$;

CREATE FUNCTION refresh_academic_summaries() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  DELETE FROM pakkom_v25.student_summaries;
  INSERT INTO pakkom_v25.student_summaries(nis, semester, position, cohort_size)
    WITH averages AS (
      SELECT r.nis, r.semester, s.class_id, avg(r.score) AS average
      FROM pakkom_v25.academic_records r JOIN pakkom_v25.students s USING (nis)
      GROUP BY r.nis, r.semester, s.class_id
    )
    SELECT nis, semester, row_number() OVER (PARTITION BY class_id, semester ORDER BY average DESC, nis),
      count(*) OVER (PARTITION BY class_id, semester) FROM averages;
END $$;
REVOKE ALL ON FUNCTION refresh_academic_summaries() FROM PUBLIC;

CREATE FUNCTION save_academic(actor_id uuid, changes jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM 1 FROM pakkom_v25.accounts WHERE auth_id = actor_id AND active AND role = 'admin' FOR SHARE;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  -- Serialize imports and rebuild rank positions from the committed grade set.
  LOCK TABLE pakkom_v25.academic_records IN SHARE ROW EXCLUSIVE MODE;
  DELETE FROM pakkom_v25.academic_records r USING jsonb_to_recordset(changes) AS row(nis text, semester smallint)
    WHERE r.nis = row.nis AND r.semester = row.semester;
  INSERT INTO pakkom_v25.subjects(id, name)
    SELECT DISTINCT score.key, score.key FROM jsonb_to_recordset(changes) AS row(scores jsonb)
    CROSS JOIN LATERAL jsonb_each(row.scores) score ON CONFLICT (id) DO NOTHING;
  INSERT INTO pakkom_v25.academic_records(nis, semester, subject_id, score)
    SELECT row.nis, row.semester, score.key, score.value::numeric
    FROM jsonb_to_recordset(changes) AS row(nis text, semester smallint, scores jsonb)
    CROSS JOIN LATERAL jsonb_each(row.scores) score;
  PERFORM pakkom_v25.refresh_academic_summaries();
  INSERT INTO pakkom_v25.audit_log(actor, action, target)
    VALUES (actor_id, 'academic.save', jsonb_array_length(changes)::text);
END $$;

REVOKE ALL ON FUNCTION submit_leave(uuid,uuid,date,date,text,text,text), decide_leave(uuid,uuid,text),
 save_calendar(uuid,jsonb), save_academic(uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION submit_leave(uuid,uuid,date,date,text,text,text), decide_leave(uuid,uuid,text),
 save_calendar(uuid,jsonb), save_academic(uuid,jsonb) TO pakkom_v25_runtime;
GRANT SELECT ON application_settings TO pakkom_v25_runtime;
COMMIT;
