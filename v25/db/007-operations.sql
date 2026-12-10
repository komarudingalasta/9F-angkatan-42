BEGIN;
SET LOCAL search_path = pakkom_v25, pg_catalog;

CREATE FUNCTION set_attendance_duty(actor_id uuid, target_id uuid, duty_day date, duty_class text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  assigned_class text;
BEGIN
  PERFORM 1 FROM pakkom_v25.accounts WHERE auth_id = actor_id AND active AND role = 'admin' FOR SHARE;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  SELECT s.class_id INTO assigned_class
    FROM pakkom_v25.accounts a JOIN pakkom_v25.students s USING (nis)
    WHERE a.auth_id = target_id AND a.active AND a.role = 'student' FOR UPDATE OF a;
  IF NOT FOUND THEN RAISE no_data_found; END IF;
  IF duty_class IS NOT NULL AND (duty_class <> assigned_class OR duty_day IS NULL) THEN
    RAISE insufficient_privilege;
  END IF;
  DELETE FROM pakkom_v25.attendance_duties WHERE auth_id = target_id AND day = duty_day;
  IF duty_class IS NOT NULL THEN
    UPDATE pakkom_v25.accounts SET helper_class = duty_class WHERE auth_id = target_id;
    INSERT INTO pakkom_v25.attendance_duties(day, class_id, auth_id) VALUES (duty_day, duty_class, target_id);
  END IF;
  INSERT INTO pakkom_v25.audit_log(actor, action, target) VALUES (actor_id, 'duty.update', target_id::text);
END $$;

CREATE FUNCTION read_leave_evidence(actor_id uuid, request_id uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT l.evidence FROM pakkom_v25.leave_requests l
  JOIN pakkom_v25.accounts a ON a.auth_id = actor_id AND a.active AND (a.role = 'admin' OR a.nis = l.nis)
  WHERE l.id = request_id
$$;

CREATE FUNCTION delete_leave(actor_id uuid, request_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  student_nis text;
BEGIN
  PERFORM 1 FROM pakkom_v25.accounts WHERE auth_id = actor_id AND active AND role = 'admin' FOR SHARE;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  SELECT nis INTO STRICT student_nis FROM pakkom_v25.leave_requests WHERE id = request_id FOR UPDATE;
  PERFORM 1 FROM pakkom_v25.students WHERE nis = student_nis FOR UPDATE;
  DELETE FROM pakkom_v25.attendance WHERE leave_id = request_id;
  DELETE FROM pakkom_v25.leave_requests WHERE id = request_id;
  INSERT INTO pakkom_v25.audit_log(actor, action, target) VALUES (actor_id, 'leave.delete', request_id::text);
  INSERT INTO pakkom_v25.sync_versions AS current (scope, version)
    VALUES ('attendance', 1), ('attendance:' || student_nis, 1)
    ON CONFLICT (scope) DO UPDATE SET version = current.version + 1;
END $$;

CREATE FUNCTION save_roster(actor_id uuid, kind text, record_id text, record_name text, class_key text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM 1 FROM pakkom_v25.accounts WHERE auth_id = actor_id AND active AND role = 'admin' FOR SHARE;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  CASE kind
  WHEN 'student' THEN
    -- Keep rank and cohort changes atomic when a student changes class.
    LOCK TABLE pakkom_v25.academic_records IN SHARE ROW EXCLUSIVE MODE;
    INSERT INTO pakkom_v25.students(nis, name, class_id) VALUES (record_id, record_name, class_key)
      ON CONFLICT (nis) DO UPDATE SET name = excluded.name, class_id = excluded.class_id;
    PERFORM pakkom_v25.refresh_academic_summaries();
  WHEN 'class' THEN
    INSERT INTO pakkom_v25.classes(id, name) VALUES (record_id, record_name)
      ON CONFLICT (id) DO UPDATE SET name = excluded.name;
  WHEN 'subject' THEN
    INSERT INTO pakkom_v25.subjects(id, name) VALUES (record_id, record_name)
      ON CONFLICT (id) DO UPDATE SET name = excluded.name;
  ELSE RAISE check_violation;
  END CASE;
  INSERT INTO pakkom_v25.audit_log(actor, action, target) VALUES (actor_id, 'roster.' || kind, record_id);
END $$;

REVOKE ALL ON FUNCTION set_attendance_duty(uuid,uuid,date,text), read_leave_evidence(uuid,uuid),
 delete_leave(uuid,uuid), save_roster(uuid,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION set_attendance_duty(uuid,uuid,date,text), read_leave_evidence(uuid,uuid),
 delete_leave(uuid,uuid), save_roster(uuid,text,text,text,text) TO pakkom_v25_runtime;
COMMIT;
