import { managedAuth, requireAdmin, resolveAccount, takeRateLimit, uuid } from './auth.mjs';
import { HttpError, jsonObject, pagination, rejectUnknown, route } from './http.mjs';

import { documentResources, documentRoute } from './documents.mjs';

const statuses = ['Hadir', 'Sakit', 'Izin', 'Alpa'];

function date(value) {
  if (typeof value !== 'string' || !/^[2][0-9]{3}-[0-9]{2}-[0-9]{2}$/.test(value)
      || Number.isNaN(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) {
    throw new HttpError(400, 'Invalid date');
  }
  return value;
}

function key(value) {
  if (typeof value !== 'string' || !value || value.length > 64) throw new HttpError(400, 'Invalid identifier');
  return value;
}

const lists = {
  students: `SELECT nis AS id, nis, name, class_id AS kelas FROM pakkom_v25.students
    WHERE ($1::text IS NULL OR nis = $1) AND nis > $2 ORDER BY nis LIMIT $3`,
  classes: `SELECT c.id, c.name FROM pakkom_v25.classes c
    WHERE ($1::text IS NULL OR c.id = $1) AND c.id > $2 ORDER BY c.id LIMIT $3`,
  accounts: `SELECT a.auth_id::text AS id, a.auth_id AS uid, a.role, a.active, a.nis,
    s.name, s.class_id AS kelas, a.helper_class AS "attendanceHelperClass",
    EXISTS (SELECT FROM pakkom_v25.attendance_duties d WHERE d.auth_id = a.auth_id
      AND d.class_id = a.helper_class AND d.day = (now() AT TIME ZONE 'Asia/Jakarta')::date) AS "attendanceHelper"
    FROM pakkom_v25.accounts a LEFT JOIN pakkom_v25.students s ON s.nis = a.nis
    WHERE ($1::text IS NULL OR a.auth_id::text = $1) AND a.auth_id::text > $2
    ORDER BY a.auth_id::text LIMIT $3`,
  records: `SELECT r.nis || ':' || r.semester AS id, r.nis, r.semester, s.name AS nama, s.class_id AS kelas,
    jsonb_object_agg(r.subject_id, r.score) AS scores
    FROM pakkom_v25.academic_records r JOIN pakkom_v25.students s USING (nis)
    WHERE ($1::text IS NULL OR r.nis = $1) AND (r.nis || ':' || r.semester) > $2
    GROUP BY r.nis, r.semester, s.nis ORDER BY id LIMIT $3`,
  summaries: `SELECT nis || ':' || semester AS id, nis, semester,
    position AS rank, cohort_size AS "classSize" FROM pakkom_v25.student_summaries
    WHERE ($1::text IS NULL OR nis = $1) AND (nis || ':' || semester) > $2 ORDER BY id LIMIT $3`,
  subjects: `SELECT id, name FROM pakkom_v25.subjects WHERE $1::text IS NULL AND id > $2 ORDER BY id LIMIT $3`,
  calendar: `SELECT * FROM (
    SELECT day::text AS id, day::text AS date, kind, note AS name, NULL::jsonb AS settings FROM pakkom_v25.school_days
    UNION ALL
    SELECT '_settings', NULL, NULL, NULL, value FROM pakkom_v25.application_settings WHERE key = 'school_calendar'
  ) days WHERE $1::text IS NULL AND id > $2 ORDER BY id LIMIT $3`,
  leave: `SELECT id::text, nis, start_day::text AS "startDate", end_day::text AS "endDate",
    kind AS type, status, note, ARRAY(SELECT day::text FROM unnest(excluded_days) day) AS "excludedDates" FROM pakkom_v25.leave_requests
    WHERE ($1::text IS NULL OR nis = $1) AND id::text > $2 ORDER BY id LIMIT $3`,
  reports: `SELECT nis AS id, nis, snapshot, published_at
    FROM pakkom_v25.published_reports
    WHERE ($1::text IS NULL OR (nis = $1 AND published_at IS NOT NULL)) AND nis > $2 ORDER BY nis LIMIT $3`,
  awards: `SELECT id::text, nis, kind, snapshot, published_at FROM pakkom_v25.awards
    WHERE ($1::text IS NULL OR (nis = $1 AND published_at IS NOT NULL)) AND id::text > $2 ORDER BY id LIMIT $3`
};

function scopedValue(resource, account) {
  if (account.role === 'admin' || resource === 'subjects' || resource === 'calendar') return null;
  if (resource === 'classes') return account.kelas;
  if (resource === 'accounts') return account.uid;
  return account.nis;
}

export function resourceRoute(resource, database, createAuth = managedAuth, rate = takeRateLimit) {
  const methods = ['GET'];
  if (resource === 'attendance') methods.push('POST', 'DELETE', 'PATCH');
  if (resource === 'accounts') methods.push('PATCH');
  if (['records', 'calendar', 'students', 'classes', 'subjects'].includes(resource)) methods.push('POST');
  if (resource === 'leave') methods.push('POST', 'PATCH', 'DELETE');
  if (['profiles', 'preferences', 'identity', 'coaching', 'reports', 'awards'].includes(resource)) methods.push('POST');
  if (['reports', 'awards'].includes(resource)) methods.push('DELETE');
  if (resource === 'awards') methods.push('PATCH');
  return route(methods, async (req, res) => {
    const db = database();
    const account = await resolveAccount(db, createAuth(req, res));
    await rate(db, res, 'api', account.uid);
    res.setHeader('X-Pakkom-Account', account.uid);
    if (resource === 'me') return res.status(200).json({ account });
    if (resource === 'sync') {
      const scope = account.role === 'admin' ? 'attendance' : 'attendance:' + account.nis;
      const { rows: [version] } = await db.query('SELECT version::text FROM pakkom_v25.sync_versions WHERE scope = $1', [scope]);
      return res.status(200).json({ versions: { attendance: version?.version ?? '0' } });
    }
    if (resource === 'accounts' && req.method === 'PATCH') {
      requireAdmin(account);
      const input = jsonObject(req);
      if (typeof input.uid !== 'string' || !uuid.test(input.uid)) {
        throw new HttpError(400, 'Invalid account identifier');
      }
      if (Object.hasOwn(input, 'day')) {
        rejectUnknown(input, ['uid', 'day', 'helperClass']);
        const day = date(input.day);
        const helperClass = input.helperClass === null ? null : key(input.helperClass);
        try {
          await db.query('SELECT pakkom_v25.set_attendance_duty($1,$2,$3,$4)',
            [account.uid, input.uid, day, helperClass]);
        } catch (error) {
          if (error.code === 'P0002') throw new HttpError(404, 'Account unavailable');
          if (error.code === '42501') throw new HttpError(403, 'Class assignment denied');
          throw error;
        }
        return res.status(200).json({ updated: true });
      }
      rejectUnknown(input, ['uid', 'active']);
      if (typeof input.active !== 'boolean') throw new HttpError(400, 'Invalid account update');
      const { rows: [updated] } = await db.query('SELECT pakkom_v25.set_account_active($1,$2,$3) AS success',
        [account.uid, input.uid, input.active]);
      if (!updated.success) throw new HttpError(404, 'Account unavailable');
      return res.status(200).json({ updated: true });
    }
    if (resource === 'attendance' && req.method === 'PATCH') {
      requireAdmin(account);
      const input = jsonObject(req);
      rejectUnknown(input, ['dates', 'studentIds', 'holiday']);
      if (!Array.isArray(input.dates) || !input.dates.length || input.dates.length > 366
          || (input.studentIds != null && (!Array.isArray(input.studentIds) || input.studentIds.length > 366))) {
        throw new HttpError(400, 'Invalid attendance correction');
      }
      const days = [...new Set(input.dates.map(date))].sort();
      const ids = input.studentIds?.map(key) ?? null;
      let holiday = null;
      if (input.holiday != null) {
        if (ids !== null || !['holiday', 'leave'].includes(input.holiday.kind)
            || typeof input.holiday.note !== 'string' || input.holiday.note.length > 500) {
          throw new HttpError(400, 'Invalid holiday correction');
        }
        holiday = JSON.stringify({ kind: input.holiday.kind, note: input.holiday.note });
      }
      const { rows: [row] } = await db.query('SELECT pakkom_v25.correct_attendance($1,$2,$3,$4) AS deleted',
        [account.uid, days, ids, holiday]);
      return res.status(200).json(row);
    }
    if (resource === 'attendance' && req.method !== 'GET') {
      const input = jsonObject(req);
      rejectUnknown(input, req.method === 'POST' ? ['rows'] : ['nis', 'date']);
      const rows = req.method === 'POST' ? input.rows : [{ ...input, status: null }];
      if (!Array.isArray(rows) || !rows.length || rows.length > 100) throw new HttpError(400, 'Invalid attendance batch');
      const values = rows.map(row => {
        if (!row || typeof row !== 'object' || Array.isArray(row)) throw new HttpError(400, 'Invalid attendance row');
        rejectUnknown(row, ['nis', 'date', 'status', 'note']);
        const note = row.note ?? '';
        if ((!statuses.includes(row.status) && !(row.status === null && account.role === 'admin')) || typeof note !== 'string' || note.length > 500) {
          throw new HttpError(400, 'Invalid attendance status or note');
        }
        return { nis: key(row.nis), day: date(row.date), status: row.status, note };
      });
      try {
        await db.query(`SELECT pakkom_v25.change_attendance($1, nis, day, status, note)
          FROM (SELECT * FROM jsonb_to_recordset($2) AS input(nis text, day date, status text, note text) ORDER BY nis, day) row`,
        [account.uid, JSON.stringify(values)]);
      } catch (error) {
        if (error.code === '42501') throw new HttpError(403, 'Attendance entry is locked or outside your assignment');
        if (error.code === 'P0002') throw new HttpError(404, 'Student unavailable');
        if (error.code === '23514') throw new HttpError(409, 'Date is outside the effective school calendar');
        throw error;
      }
      return res.status(200).json({ updated: true });
    }

    if (documentResources.includes(resource) || (['reports', 'awards'].includes(resource) && req.method !== 'GET')) {
      try {
        return res.status(200).json(await documentRoute(db, account, resource, req));
      } catch (error) {
        if (error.code === '42501') throw new HttpError(403, 'Access denied');
        if (['23503', '23514'].includes(error.code)) throw new HttpError(409, 'Document conflict');
        throw error;
      }
    }
    if (resource === 'leave' && req.method === 'GET' && req.query?.evidence !== undefined) {
      rejectUnknown(req.query, ['evidence']);
      if (typeof req.query.evidence !== 'string' || !uuid.test(req.query.evidence)) {
        throw new HttpError(400, 'Invalid leave request');
      }
      const { rows: [row] } = await db.query('SELECT pakkom_v25.read_leave_evidence($1,$2) AS photo',
        [account.uid, req.query.evidence]);
      if (!row.photo) throw new HttpError(404, 'Evidence unavailable');
      return res.status(200).json({ photo: row.photo });
    }
    if (req.method !== 'GET') {
      const data = await writeWorkflow(db, account, resource, req.method, jsonObject(req));
      return res.status(200).json(data);
    }
    const { limit, after } = pagination(req.query);
    let rows;
    if (resource === 'attendance' || resource === 'duty') {
      rows = await readAttendance(db, resource, account, req.query || {}, limit, after);
    } else {
      rejectUnknown(req.query || {}, ['limit', 'after']);
      ({ rows } = await db.query(lists[resource], [scopedValue(resource, account), after, limit + 1]));
    }
    const items = rows.slice(0, limit).map(row => {
      if (resource === 'calendar' && row.settings) return { id: row.id, ...row.settings };
      if (resource !== 'reports' && resource !== 'awards') return row;
      const { snapshot, published_at, ...identity } = row;
      return { ...snapshot, ...identity, status: published_at ? 'published' : 'draft' };
    });
    res.status(200).json({ items, next: rows.length > limit ? items.at(-1).id : null });
  });
}

async function readAttendance(db, resource, account, query, limit, after) {
  rejectUnknown(query, ['limit', 'after', 'date', 'duty']);
  const day = query.date === undefined ? null : date(query.date);
  const duty = resource === 'duty' || query.duty === '1';
  if (duty) {
    if (account.role !== 'student' || !account.helper_class || !day) throw new HttpError(403, 'Access denied');
    const { rowCount } = await db.query(`SELECT 1 FROM pakkom_v25.attendance_duties
      WHERE auth_id = $1 AND class_id = $2 AND day = $3
      AND day = (now() AT TIME ZONE 'Asia/Jakarta')::date`, [account.uid, account.helper_class, day]);
    if (!rowCount) throw new HttpError(403, 'Access denied');
    if (resource === 'duty') {
      const { rows } = await db.query(`SELECT nis AS id, nis, name, class_id AS kelas FROM pakkom_v25.students s
        WHERE class_id = $1 AND nis > $2 AND EXISTS (SELECT FROM pakkom_v25.attendance_duties d
          WHERE d.auth_id = $4 AND d.day = $5 AND d.class_id = s.class_id)
        ORDER BY nis LIMIT $3`, [account.helper_class, after, limit + 1, account.uid, day]);
      return rows;
    }
  }
  if (after && after[10] !== ':') throw new HttpError(400, 'Invalid attendance cursor');
  const afterDay = after ? date(after.slice(0, 10)) : null;
  const afterNis = after ? key(after.slice(11)) : null;
  const { rows } = await db.query(`SELECT a.day::text || ':' || a.nis AS id,
    a.nis, s.name, a.class_id AS kelas, a.day::text AS date, a.status, a.source,
    CASE WHEN $5::uuid IS NULL OR a.nis = $1 THEN a.note ELSE '' END AS note,
    a.locked, CASE WHEN $5::uuid IS NULL OR a.nis = $1 THEN a.leave_id END AS "leaveRequestId"
    FROM pakkom_v25.attendance a JOIN pakkom_v25.students s USING (nis)
    WHERE ($2::date IS NULL OR a.day = $2) AND ($3::date IS NULL OR (a.day, a.nis) > ($3,$7))
      AND ($6::boolean OR a.nis = $1 OR ($5::uuid IS NOT NULL AND EXISTS (
        SELECT FROM pakkom_v25.attendance_duties d WHERE d.auth_id = $5 AND d.day = a.day
          AND d.class_id = a.class_id AND a.class_id = s.class_id
          AND a.day = (now() AT TIME ZONE 'Asia/Jakarta')::date)))
    ORDER BY a.day, a.nis LIMIT $4`,
  [account.nis, day, afterDay, limit + 1, duty ? account.uid : null, account.role === 'admin', afterNis]);
  return rows;
}

async function writeWorkflow(db, account, resource, method, input) {
  try {
    if (resource === 'leave' && method === 'POST') {
      if (account.role !== 'student') throw new HttpError(403, 'Access denied');
      rejectUnknown(input, ['requestId', 'startDate', 'endDate', 'type', 'note', 'photo']);
      const { requestId, type, note, photo } = input;
      const start = date(input.startDate);
      const end = date(input.endDate);
      if (!uuid.test(requestId || '') || !['Izin', 'Sakit'].includes(type)
          || end < start || Date.parse(end) - Date.parse(start) > 31 * 86400000
          || typeof note !== 'string' || note.length > 2000 || typeof photo !== 'string'
          || photo.length > 400000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(photo)) {
        throw new HttpError(400, 'Invalid leave request');
      }
      const { rows: [row] } = await db.query('SELECT pakkom_v25.submit_leave($1,$2,$3,$4,$5,$6,$7) AS id',
        [account.uid, requestId, start, end, type, note, photo]);
      return row;
    }
    requireAdmin(account);
    if (resource === 'leave' && method === 'DELETE') {
      rejectUnknown(input, ['id']);
      if (typeof input.id !== 'string' || !uuid.test(input.id)) throw new HttpError(400, 'Invalid leave request');
      await db.query('SELECT pakkom_v25.delete_leave($1,$2)', [account.uid, input.id]);
    } else if (resource === 'leave') {
      rejectUnknown(input, ['id', 'status']);
      if (!uuid.test(input.id || '') || !['Disetujui', 'Ditolak'].includes(input.status)) {
        throw new HttpError(400, 'Invalid leave decision');
      }
      await db.query('SELECT pakkom_v25.decide_leave($1,$2,$3)', [account.uid, input.id, input.status]);
    } else if (['students', 'classes', 'subjects'].includes(resource)) {
      rejectUnknown(input, resource === 'students' ? ['id', 'name', 'classId'] : ['id', 'name']);
      const id = key(input.id);
      if (typeof input.name !== 'string' || input.name.length > 160 || !input.name.trim()
          || (resource === 'subjects' && !/^[a-z0-9_]{1,64}$/.test(id))) {
        throw new HttpError(400, 'Invalid roster data');
      }
      const classId = resource === 'students' ? key(input.classId) : null;
      const kind = { students: 'student', classes: 'class', subjects: 'subject' }[resource];
      await db.query('SELECT pakkom_v25.save_roster($1,$2,$3,$4,$5)', [account.uid, kind, id, input.name.trim(), classId]);
    } else if (resource === 'calendar') {
      rejectUnknown(input, ['rows', 'settings']);
      if (input.settings) {
        const { days, cuti } = input.settings;
        if (!Array.isArray(days) || !days.length || new Set(days).size !== days.length
            || days.some(day => !Number.isInteger(day) || day < 0 || day > 6) || typeof cuti !== 'boolean') {
          throw new HttpError(400, 'Invalid school week');
        }
        rejectUnknown(input.settings, ['days', 'cuti']);
      }
      const rows = input.rows ?? [];
      if (!Array.isArray(rows) || rows.length > 366 || (!rows.length && !input.settings)) {
        throw new HttpError(400, 'Invalid calendar batch');
      }
      await db.query('SELECT pakkom_v25.save_calendar($1,$2)', [account.uid,
        JSON.stringify({ rows: rows.map(calendarRow), ...(input.settings && { settings: input.settings }) })]);
    } else {
      rejectUnknown(input, ['rows']);
      if (!Array.isArray(input.rows) || !input.rows.length || input.rows.length > 200) {
        throw new HttpError(400, 'Invalid batch');
      }
      const rows = input.rows.map(academicRow);
      await db.query('SELECT pakkom_v25.save_academic($1,$2)', [account.uid, JSON.stringify(rows)]);
    }
    return { updated: true };
  } catch (error) {
    if (error.code === '42501') throw new HttpError(403, 'Access denied');
    if (error.code === '23514' || error.code === 'P0002') throw new HttpError(409, 'Data or calendar conflict');
    if (error.code === '23503') throw new HttpError(400, 'Unknown student or class');
    throw error;
  }
}

function calendarRow(row) {
  if (!row || typeof row !== 'object' || !['active', 'holiday', 'leave', null].includes(row.kind)
      || typeof row.note !== 'string' || row.note.length > 500) throw new HttpError(400, 'Invalid calendar row');
  return { day: date(row.date), kind: row.kind, note: row.note };
}

function academicRow(row) {
  if (!row || typeof row !== 'object' || !Number.isInteger(row.semester)
      || row.semester < 1 || row.semester > 6 || !row.scores
      || typeof row.scores !== 'object' || Array.isArray(row.scores)) throw new HttpError(400, 'Invalid grade row');
  const scores = Object.entries(row.scores);
  if (scores.length > 64 || scores.some(([subject, score]) => !/^[a-z0-9_]{1,64}$/.test(subject)
      || typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 100)) {
    throw new HttpError(400, 'Invalid grades');
  }
  return { nis: key(row.nis), semester: row.semester, scores: row.scores };
}
