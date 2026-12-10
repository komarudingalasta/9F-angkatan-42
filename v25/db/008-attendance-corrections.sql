BEGIN;
SET LOCAL search_path = pakkom_v25, pg_catalog;
ALTER TABLE leave_requests ADD COLUMN excluded_days date[] NOT NULL DEFAULT '{}';
GRANT SELECT (excluded_days) ON leave_requests TO pakkom_v25_runtime;

CREATE FUNCTION correct_attendance(actor_id uuid, days date[], student_ids text[], holiday jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  deleted integer;
  changed_requests integer;
BEGIN
  PERFORM 1 FROM pakkom_v25.accounts WHERE auth_id = actor_id AND active AND role = 'admin' FOR SHARE;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  IF cardinality(days) NOT BETWEEN 1 AND 366 OR days IS NULL OR array_position(days, NULL) IS NOT NULL THEN
    RAISE check_violation;
  END IF;
  IF holiday IS NULL THEN
    PERFORM pg_advisory_xact_lock_shared(2501);
  ELSE
    IF holiday->>'kind' NOT IN ('holiday', 'leave') OR student_ids IS NOT NULL THEN RAISE check_violation; END IF;
    PERFORM pg_advisory_xact_lock(2501);
  END IF;

  -- Approval and deletion lock leave requests before their student records.
  PERFORM 1 FROM pakkom_v25.leave_requests l
    WHERE (student_ids IS NULL OR l.nis = ANY(student_ids))
      AND EXISTS (SELECT FROM unnest(days) AS chosen(day) WHERE day BETWEEN l.start_day AND l.end_day)
    ORDER BY l.id FOR UPDATE;
  PERFORM 1 FROM pakkom_v25.students s
    WHERE (student_ids IS NULL OR s.nis = ANY(student_ids))
      AND (EXISTS (SELECT FROM pakkom_v25.attendance a WHERE a.nis = s.nis AND a.day = ANY(days))
        OR EXISTS (SELECT FROM pakkom_v25.leave_requests l WHERE l.nis = s.nis
          AND EXISTS (SELECT FROM unnest(days) AS chosen(day) WHERE day BETWEEN l.start_day AND l.end_day)))
    ORDER BY s.nis FOR UPDATE;

  WITH removed AS (
    DELETE FROM pakkom_v25.attendance a WHERE a.day = ANY(days)
      AND (student_ids IS NULL OR a.nis = ANY(student_ids)) RETURNING a.nis
  ), versions AS (
    INSERT INTO pakkom_v25.sync_versions AS old (scope, version)
      SELECT scope, 1 FROM (
        SELECT 'attendance' AS scope WHERE EXISTS (SELECT FROM removed)
        UNION
        SELECT 'attendance:' || nis FROM removed
      ) changes ORDER BY scope
      ON CONFLICT (scope) DO UPDATE SET version = old.version + 1
      RETURNING 1
  )
  SELECT count(*) INTO deleted FROM removed;

  UPDATE pakkom_v25.leave_requests l SET excluded_days = ARRAY(
    SELECT day FROM (SELECT unnest(l.excluded_days) AS day UNION
      SELECT day FROM unnest(days) AS selected(day) WHERE day BETWEEN l.start_day AND l.end_day) combined
    ORDER BY day
  ) WHERE (student_ids IS NULL OR l.nis = ANY(student_ids))
    AND l.status IN ('Menunggu', 'Disetujui')
    AND EXISTS (SELECT FROM unnest(days) AS chosen(day)
      WHERE day BETWEEN l.start_day AND l.end_day AND NOT day = ANY(l.excluded_days));
  GET DIAGNOSTICS changed_requests = ROW_COUNT;

  DELETE FROM pakkom_v25.leave_requests l
    WHERE (student_ids IS NULL OR l.nis = ANY(student_ids))
      AND cardinality(l.excluded_days) = l.end_day - l.start_day + 1
      AND EXISTS (SELECT FROM unnest(days) AS chosen(day) WHERE day BETWEEN l.start_day AND l.end_day);

  IF holiday IS NOT NULL THEN
    PERFORM pakkom_v25.save_calendar(actor_id, jsonb_build_object('rows', (
      SELECT jsonb_agg(jsonb_build_object('day', day, 'kind', holiday->>'kind', 'note', holiday->>'note'))
      FROM (SELECT DISTINCT unnest(days) AS day) selected_days
    )));
  END IF;
  IF deleted > 0 OR changed_requests > 0 OR holiday IS NOT NULL THEN
    INSERT INTO pakkom_v25.audit_log(actor, action, target)
      VALUES (actor_id, 'attendance.correct', array_to_string(days, ','));
  END IF;
  RETURN deleted;
END $$;

CREATE OR REPLACE FUNCTION decide_leave(actor_id uuid, request_id uuid, decision text) RETURNS void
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
        AND NOT (request.start_day + offset_days) = ANY(request.excluded_days)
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
    INSERT INTO pakkom_v25.sync_versions AS current (scope, version)
      VALUES ('attendance', 1), ('attendance:' || request.nis, 1)
      ON CONFLICT (scope) DO UPDATE SET version = current.version + 1;
  END IF;
  UPDATE pakkom_v25.leave_requests SET status = decision WHERE id = request_id;
  INSERT INTO pakkom_v25.audit_log(actor, action, target) VALUES (actor_id, 'leave.' || decision, request_id::text);
END $$;

REVOKE ALL ON FUNCTION correct_attendance(uuid,date[],text[],jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION correct_attendance(uuid,date[],text[],jsonb) TO pakkom_v25_runtime;
COMMIT;
