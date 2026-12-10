BEGIN;
SET LOCAL search_path = pakkom_v25, pg_catalog;

ALTER TABLE awards ADD COLUMN document_number text UNIQUE;
ALTER TABLE coaching_notes ADD COLUMN state text NOT NULL DEFAULT 'Perlu tindak lanjut'
  CHECK (state IN ('Perlu tindak lanjut','Dalam pemantauan','Selesai'));

CREATE FUNCTION read_profile(actor_id uuid, target_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('photo', p.photo) FROM pakkom_v25.accounts a
  JOIN pakkom_v25.accounts t ON t.auth_id = target_id AND t.role = 'student'
  LEFT JOIN pakkom_v25.student_profiles p ON p.nis = t.nis
  WHERE a.auth_id = actor_id AND a.active AND (a.role = 'admin' OR a.auth_id = t.auth_id)
$$;

CREATE FUNCTION save_profile(actor_id uuid, image text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  student_nis text;
BEGIN
  SELECT nis INTO student_nis FROM pakkom_v25.accounts
    WHERE auth_id = actor_id AND active AND role = 'student' FOR SHARE;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  INSERT INTO pakkom_v25.student_profiles (nis, photo) VALUES (student_nis, image)
    ON CONFLICT (nis) DO UPDATE SET photo = excluded.photo;
  INSERT INTO pakkom_v25.audit_log(actor, action, target) VALUES (actor_id, 'profile.photo', student_nis);
END $$;

CREATE FUNCTION save_preference(actor_id uuid, next_theme text, next_title text, seen_ids uuid[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  student_nis text;
BEGIN
  SELECT nis INTO student_nis FROM pakkom_v25.accounts
    WHERE auth_id = actor_id AND active AND role = 'student' FOR SHARE;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  IF EXISTS (SELECT FROM unnest(seen_ids) AS seen(award_id) WHERE NOT EXISTS (
    SELECT FROM pakkom_v25.awards a WHERE a.id = seen.award_id AND a.nis = student_nis AND a.published_at IS NOT NULL
  )) THEN RAISE insufficient_privilege; END IF;
  INSERT INTO pakkom_v25.achievement_preferences AS old (nis, theme, title, seen)
    VALUES (student_nis, next_theme, next_title, seen_ids)
    ON CONFLICT (nis) DO UPDATE SET theme = excluded.theme, title = excluded.title,
      seen = ARRAY(SELECT DISTINCT unnest(old.seen || excluded.seen));
END $$;

CREATE FUNCTION save_document(actor_id uuid, action text, target text, details jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM 1 FROM pakkom_v25.accounts WHERE auth_id = actor_id AND active AND role = 'admin' FOR SHARE;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  CASE action
  WHEN 'identity' THEN
    INSERT INTO pakkom_v25.document_identity(id, details) VALUES (actor_id::text, details)
      ON CONFLICT (id) DO UPDATE SET details = excluded.details;
  WHEN 'report.publish' THEN
    INSERT INTO pakkom_v25.published_reports(nis, snapshot, published_at) VALUES (target, details, now())
      ON CONFLICT (nis) DO UPDATE SET snapshot = excluded.snapshot, published_at = excluded.published_at;
  WHEN 'report.withdraw' THEN
    UPDATE pakkom_v25.published_reports SET published_at = NULL WHERE nis = target;
  WHEN 'award.drafts' THEN
    INSERT INTO pakkom_v25.awards(document_number, nis, kind, snapshot)
      SELECT item->>'number', item->>'nis', item->>'kind', item
      FROM jsonb_array_elements(details) item ORDER BY item->>'number'
      ON CONFLICT (document_number) DO NOTHING;
  WHEN 'award.publish' THEN
    UPDATE pakkom_v25.awards SET published_at = now(), snapshot = snapshot || details
      WHERE id = target::uuid AND published_at IS NULL;
    IF NOT FOUND THEN RAISE check_violation; END IF;
  WHEN 'award.withdraw' THEN
    UPDATE pakkom_v25.awards SET published_at = NULL WHERE id = target::uuid;
  WHEN 'award.delete' THEN
    PERFORM 1 FROM pakkom_v25.awards WHERE id IN (SELECT value::uuid FROM jsonb_array_elements_text(details))
      ORDER BY id FOR UPDATE;
    IF EXISTS (SELECT FROM pakkom_v25.awards
      WHERE published_at IS NOT NULL AND id IN (SELECT value::uuid FROM jsonb_array_elements_text(details))) THEN
      RAISE check_violation;
    END IF;
    DELETE FROM pakkom_v25.awards WHERE id IN (SELECT value::uuid FROM jsonb_array_elements_text(details));
  WHEN 'coaching' THEN
    INSERT INTO pakkom_v25.coaching_notes(nis, day, note, author, state)
      VALUES (target, (details->>'date')::date, details->>'note', actor_id, details->>'state');
  ELSE RAISE check_violation;
  END CASE;
  INSERT INTO pakkom_v25.audit_log(actor, action, target) VALUES (actor_id, action, target);
END $$;

REVOKE ALL ON FUNCTION read_profile(uuid,uuid), save_profile(uuid,text), save_preference(uuid,text,text,uuid[]),
 save_document(uuid,text,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION read_profile(uuid,uuid), save_profile(uuid,text), save_preference(uuid,text,text,uuid[]),
 save_document(uuid,text,text,jsonb) TO pakkom_v25_runtime;
GRANT SELECT ON achievement_preferences, document_identity, coaching_notes, audit_log TO pakkom_v25_runtime;
COMMIT;
