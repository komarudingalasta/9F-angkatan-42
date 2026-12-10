import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const migrationDir = new URL('../../db/', import.meta.url);
const admin = '00000000-0000-4000-8000-000000000001';
const helper = '00000000-0000-4000-8000-000000000002';
const other = '00000000-0000-4000-8000-000000000003';
let db;
let today;
let tomorrow;

before(async () => {
  db = new PGlite();
  for (const path of (await readdir(migrationDir)).filter(file => file.endsWith('.sql')).sort()) {
    await db.exec(await readFile(new URL(path, migrationDir), 'utf8'));
  }
  await db.exec(`
    INSERT INTO pakkom_v25.classes VALUES ('9A', 'Synthetic A'), ('9B', 'Synthetic B');
    INSERT INTO pakkom_v25.students VALUES ('01', 'Synthetic Helper', '9A'),
      ('02', 'Synthetic Student', '9A'), ('03', 'Synthetic Other Class', '9B');
  `);
  await db.query(`INSERT INTO pakkom_v25.accounts(auth_id, role, nis, helper_class, active)
    VALUES ($1, 'admin', NULL, NULL, true), ($2, 'student', '01', '9A', true),
      ($3, 'student', '02', NULL, true)`, [admin, helper, other]);
  const result = await db.query(`SELECT local_day::text AS today, (local_day + 1)::text AS tomorrow
    FROM (SELECT (now() AT TIME ZONE 'Asia/Jakarta')::date AS local_day) dates`);
  ({ today, tomorrow } = result.rows[0]);
  await db.query(`INSERT INTO pakkom_v25.school_days(day,kind) VALUES ($1,'active'),($2,'active')`, [today, tomorrow]);
  await db.query(`INSERT INTO pakkom_v25.attendance_duties VALUES ($1,'9A',$2)`, [today, helper]);
  await db.exec('SET ROLE pakkom_v25_runtime');
});

after(() => db?.close());

test('restricted PostgreSQL runtime and public function privileges', async () => {
  const { rows: [row] } = await db.query(`SELECT current_user AS role,
    has_table_privilege(current_user, 'pakkom_v25.attendance', 'INSERT') AS writes,
    has_function_privilege(current_user, 'pakkom_v25.change_attendance(uuid,text,date,text,text)', 'EXECUTE') AS executes`);
  assert.deepEqual(row, { role: 'pakkom_v25_runtime', writes: false, executes: true });
  await assert.rejects(db.query("UPDATE pakkom_v25.accounts SET role = 'admin'"), { code: '42501' });
  await assert.rejects(db.query('SELECT evidence FROM pakkom_v25.leave_requests'), { code: '42501' });
  await assert.rejects(db.query('SELECT verified_email FROM pakkom_v25.login_identities'), { code: '42501' });
});

test('atomic rate limit persists across requests', async () => {
  const bucket = 'api:' + 'b'.repeat(64);
  const take = () => db.query('SELECT pakkom_v25.take_rate_limit($1,2) AS ok', [bucket]).then(result => result.rows[0].ok);
  assert.equal(await take(), true);
  assert.equal(await take(), true);
  assert.equal(await take(), false);
});

test('attendance helper limited to assigned class/date and admin locks', async () => {
  const change = (actor, nis, day, status) =>
    db.query('SELECT pakkom_v25.change_attendance($1,$2,$3,$4,$5)', [actor, nis, day, status, '']);
  await assert.rejects(change(helper, '02', tomorrow, 'Alpa'), { code: '42501' });
  await assert.rejects(change(helper, '03', today, 'Alpa'), { code: '42501' });
  await assert.rejects(change(other, '02', today, 'Alpa'), { code: '42501' });
  await assert.rejects(change(helper, '02', today, 'Izin'), { code: '42501' });
  await change(helper, '01', today, 'Hadir');
  await change(admin, '02', today, 'Hadir');
  await assert.rejects(change(helper, '02', today, 'Alpa'), { code: '42501' });
  const { rows } = await db.query('SELECT nis, status, locked FROM pakkom_v25.attendance ORDER BY nis');
  assert.deepEqual(rows, [{ nis: '01', status: 'Hadir', locked: false }, { nis: '02', status: 'Hadir', locked: true }]);
});

test('idempotent leave submission and approval lock linked attendance', async () => {
  const key = '00000000-0000-4000-8000-000000000004';
  const submit = () => db.query('SELECT pakkom_v25.submit_leave($1,$2,$3,$4,$5,$6,$7) AS id',
    [other, key, today, tomorrow, 'Sakit', 'Synthetic', 'data:image/jpeg;base64,AAAA']);
  const { rows: [{ id }] } = await submit();
  assert.equal((await submit()).rows[0].id, id);
  const decide = actor => db.query('SELECT pakkom_v25.decide_leave($1,$2,$3)', [actor, id, 'Disetujui']);
  await assert.rejects(decide(helper), { code: '42501' });
  await decide(admin);
  await decide(admin);
  await assert.rejects(
    db.query('SELECT pakkom_v25.change_attendance($1,$2,$3,$4,$5)', [helper, '02', today, 'Alpa', '']),
    { code: '42501' }
  );
  assert.deepEqual((await db.query(`
    SELECT status, source, locked FROM pakkom_v25.attendance WHERE nis = '02' ORDER BY day
  `)).rows, Array.from({ length: 2 }, () => ({ status: 'Sakit', source: 'Pengajuan', locked: true })));
});

test('academic import ranks classmates by average and failed batch preserves prior grades', async () => {
  const save = (actor, rows) => db.query('SELECT pakkom_v25.save_academic($1,$2)', [actor, JSON.stringify(rows)]);
  const rows = [
    { nis: '01', semester: 2, scores: { ipa: 80, ips: 90 } },
    { nis: '02', semester: 2, scores: { ipa: 90, ips: 100 } },
    { nis: '03', semester: 2, scores: { ipa: 10 } }
  ];
  await assert.rejects(save(helper, rows), { code: '42501' });
  await save(admin, rows);
  await assert.rejects(save(admin, [{ nis: '02', semester: 2, scores: { ipa: 999 } }]), { code: '23514' });
  assert.deepEqual((await db.query('SELECT nis, position, cohort_size FROM pakkom_v25.student_summaries ORDER BY nis')).rows,
    [{ nis: '01', position: 2, cohort_size: 2 }, { nis: '02', position: 1, cohort_size: 2 },
      { nis: '03', position: 1, cohort_size: 1 }]);
  assert.equal((await db.query("SELECT avg(score)::int AS average FROM pakkom_v25.academic_records WHERE nis = '02'")).rows[0].average, 95);
});

test('profile write is self-only and deactivation blocks privileged routines', async () => {
  await db.query('SELECT pakkom_v25.save_profile($1,$2)', [helper, 'data:image/jpeg;base64,AAAA']);
  assert.equal((await db.query('SELECT pakkom_v25.read_profile($1,$2) AS profile', [other, helper])).rows[0].profile, null);
  await assert.rejects(db.query('SELECT pakkom_v25.set_account_active($1,$2,false)', [helper, other]), { code: '42501' });
  await db.query('SELECT pakkom_v25.set_account_active($1,$2,false)', [admin, helper]);
  await assert.rejects(db.query('SELECT pakkom_v25.save_profile($1,NULL)', [helper]), { code: '42501' });
  await db.query('SELECT pakkom_v25.set_account_active($1,$2,true)', [admin, helper]);
  const { rows: [row] } = await db.query('SELECT active, session_not_before FROM pakkom_v25.accounts WHERE auth_id = $1', [helper]);
  assert.equal(row.active, true);
  assert.ok(row.session_not_before);
});

test('published documents are visible only to their owner and can be withdrawn', async () => {
  const payload = JSON.stringify({ person: { name: 'Synthetic' }, status: 'ignored' });
  await db.query('SELECT pakkom_v25.save_document($1,$2,$3,$4)', [admin, 'report.publish', '02', payload]);
  const { resourceRoute } = await import('../lib/resources.mjs');
  async function reports(id) {
    const authorized = () => ({ hasCookie: true, sdk: {
      async getSession() {
        return { data: {
          user: { id }, session: { userId: id, createdAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 60000).toISOString() }
        } };
      }
    } });
    let response;
    await resourceRoute('reports', () => db, authorized, async () => {})({ method: 'GET' }, {
      setHeader() {},
      status(code) { assert.equal(code, 200); return this; },
      json(data) { response = data; }
    });
    return response.items;
  }
  assert.deepEqual(await reports(helper), []);
  assert.equal((await reports(other))[0].status, 'published');
  await db.query('SELECT pakkom_v25.save_document($1,$2,$3,$4)', [admin, 'report.withdraw', '02', '{}']);
  assert.deepEqual(await reports(other), []);
  assert.equal((await reports(admin))[0].status, 'draft');
});

test('admin alone can assign daily duty and retrieve third-party leave evidence', async () => {
  await assert.rejects(db.query('SELECT pakkom_v25.set_attendance_duty($1,$2,$3,$4)',
    [helper, other, today, '9A']), { code: '42501' });
  await assert.rejects(db.query('SELECT pakkom_v25.set_attendance_duty($1,$2,$3,$4)',
    [admin, other, today, '9B']), { code: '42501' });
  await db.query('SELECT pakkom_v25.set_attendance_duty($1,$2,$3,$4)', [admin, other, tomorrow, '9A']);
  const { rows: [request] } = await db.query("SELECT id FROM pakkom_v25.leave_requests WHERE nis = '02'");
  const evidence = actor => db.query('SELECT pakkom_v25.read_leave_evidence($1,$2) AS photo', [actor, request.id]);
  assert.equal((await evidence(helper)).rows[0].photo, null);
  assert.match((await evidence(admin)).rows[0].photo, /^data:image\/jpeg;base64,/);
  await db.query('SELECT pakkom_v25.delete_leave($1,$2)', [admin, request.id]);
  assert.equal((await evidence(other)).rows[0].photo, null);
  assert.equal((await db.query('SELECT 1 FROM pakkom_v25.attendance WHERE leave_id = $1', [request.id])).rows.length, 0);
});

test('partial attendance correction preserves other days and prevents approval from recreating exclusions', async () => {
  const requestKey = '00000000-0000-4000-8000-000000000009';
  const { rows: [{ id }] } = await db.query('SELECT pakkom_v25.submit_leave($1,$2,$3,$4,$5,$6,$7) AS id',
    [other, requestKey, today, tomorrow, 'Izin', 'Synthetic correction', 'data:image/jpeg;base64,AAAA']);
  const correct = (actor, days, students, holiday = null) => db.query(
    'SELECT pakkom_v25.correct_attendance($1,$2,$3,$4) AS deleted', [actor, days, students, holiday]);
  await assert.rejects(correct(helper, [today], ['02']), { code: '42501' });
  await correct(admin, [today], ['02']);
  const { rows: [request] } = await db.query(`SELECT ARRAY(SELECT day::text FROM unnest(excluded_days) day) AS days
    FROM pakkom_v25.leave_requests WHERE id = $1`, [id]);
  assert.deepEqual(request.days, [today]);
  await db.query('SELECT pakkom_v25.decide_leave($1,$2,$3)', [admin, id, 'Disetujui']);
  assert.deepEqual((await db.query('SELECT day::text FROM pakkom_v25.attendance WHERE leave_id = $1', [id])).rows,
    [{ day: tomorrow }]);
  const { rows: [{ deleted }] } = await correct(admin, [tomorrow], null, JSON.stringify({ kind: 'holiday', note: 'Synthetic' }));
  assert.equal(deleted, 1);
  assert.deepEqual((await db.query('SELECT id FROM pakkom_v25.leave_requests WHERE id = $1', [id])).rows, []);
  assert.equal((await db.query('SELECT kind FROM pakkom_v25.school_days WHERE day = $1', [tomorrow])).rows[0].kind, 'holiday');
});

test('all eight award categories preserve published snapshots, ownership, and draft deletion rules', async () => {
  const { resourceRoute } = await import('../lib/resources.mjs');
  const kinds = ['academic', 'improvement', 'subject', 'subjectImprovement', 'consistency',
    'perfect', 'attendanceImprovement', 'manual'];
  const sql = 'SELECT pakkom_v25.save_document($1,$2,$3,$4)';
  const save = (actor, action, target, body) => db.query(sql, [actor, action, target, JSON.stringify(body)]);
  const reportDetails = { person: { name: 'Snapshot' }, rows: [{ semester: 2, scores: { ipa: 88 } }] };
  const drafts = kinds.map(kind => ({ number: 'rc2-' + kind, kind, nis: '02', status: 'draft', title: kind, value: 88 }));
  await assert.rejects(save(helper, 'award.drafts', '', drafts), { code: '42501' });
  await save(admin, 'award.drafts', '', drafts);

  async function list(resource, actor) {
    let data;
    const auth = () => ({ hasCookie: true, sdk: { getSession: async () => ({ data: {
      user: { id: actor }, session: { userId: actor, createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 60000).toISOString() }
    } }) } });
    await resourceRoute(resource, () => db, auth, async () => {})({ method: 'GET' }, {
      setHeader() {},
      status(code) { assert.equal(code, 200); return this; },
      json(value) { data = value; }
    });
    return data.items;
  }

  const awards = await list('awards', admin);
  assert.equal(awards.length, 8);
  assert.ok(awards.every(award => award.status === 'draft'));
  assert.deepEqual(await list('awards', other), []);
  await save(admin, 'report.publish', '02', reportDetails);
  for (const award of awards) {
    await save(admin, 'award.publish', award.id, { identity: { school: 'Original' }, documentDate: '2026-12-01' });
  }
  const published = await list('awards', other);
  assert.equal(published.length, 8);
  assert.deepEqual(await list('awards', helper), []);
  await assert.rejects(save(admin, 'award.delete', '', awards.map(award => award.id)), { code: '23514' });
  await assert.rejects(save(admin, 'award.publish', awards[0].id, { identity: { school: 'Revision' } }), { code: '23514' });
  await save(admin, 'identity', admin, { school: 'Revision' });
  await db.query('SELECT pakkom_v25.save_academic($1,$2)', [admin, JSON.stringify([{ nis: '02', semester: 2, scores: { ipa: 100 } }])]);
  assert.deepEqual(await list('awards', other), published);
  assert.equal((await list('reports', other))[0].rows[0].scores.ipa, 88);

  await assert.rejects(db.query('SELECT pakkom_v25.save_preference($1,$2,$3,$4)',
    [helper, 'ocean', 'helper', [awards[0].id]]), { code: '42501' });
  await db.query('SELECT pakkom_v25.save_preference($1,$2,$3,$4)', [other, 'ocean', 'learner', [awards[0].id]]);
  for (const award of awards) await save(admin, 'award.withdraw', award.id, {});
  await save(admin, 'report.withdraw', '02', {});
  assert.deepEqual(await list('awards', other), []);
  assert.deepEqual(await list('reports', other), []);
  await save(admin, 'award.publish', awards[0].id, { identity: { school: 'Original' }, documentDate: '2026-12-01' });
  const { rows: [{ title, seen }] } = await db.query('SELECT title, seen FROM pakkom_v25.achievement_preferences WHERE nis = $1', ['02']);
  assert.deepEqual({ title, seen }, { title: 'learner', seen: [awards[0].id] });
  await save(admin, 'award.withdraw', awards[0].id, {});
  await save(admin, 'award.delete', '', awards.map(award => award.id));
  assert.deepEqual(await list('awards', admin), []);
});

test('synthetic live seed pins four verified mappings and rolls back invalid collisions', async () => {
  const { fixtureInput, seed } = await import('../scripts/seed-live-fixtures.mjs');
  const syntheticUuid = index => 'cc200000-0000-4000-8000-' + String(index).padStart(12, '0');
  const manifest = {
    admin: { uuid: syntheticUuid(0) },
    students: Array.from({ length: 4 }, (_, index) => ({
      uuid: syntheticUuid(index + 1), email: 'learner-' + index + '@fixture.school.edu',
      emailVerified: true, verifiedAt: '2026-01-01T00:00:00Z'
    }))
  };
  const fixtures = fixtureInput(manifest);
  assert.throws(() => fixtureInput({ ...manifest, students: manifest.students.map(student => ({ ...student, emailVerified: false })) }),
    /verified/);
  await db.exec('RESET ROLE');
  try {
    const managedRows = [
      { id: fixtures.admin, role: 'user', verified: true, password_set: true },
      ...fixtures.roster.map(item => ({ id: item.uuid, email: item.email, role: 'user', verified: true, password_set: true }))
    ];
    const operator = { query(sql, binds) {
      if (sql.includes('FROM neon_auth."user"')) {
        assert.deepEqual(binds, [[fixtures.admin, ...fixtures.roster.map(item => item.uuid)]]);
        return { rows: managedRows };
      }
      return db.query(sql, binds);
    } };
    managedRows[1].email = 'different@fixture.school.edu';
    await assert.rejects(seed(operator, fixtures, { verifyManaged: true }), /verification mismatch/);
    assert.equal((await db.query("SELECT count(*)::int AS count FROM pakkom_v25.students WHERE nis LIKE '990025%'")).rows[0].count, 0);
    managedRows[1].email = fixtures.roster[0].email;
    await seed(operator, fixtures, { verifyManaged: true });
    await seed(operator, fixtures, { verifyManaged: true });
    const { rows: [count] } = await db.query(`SELECT count(*)::int AS pupils,
      count(*) FILTER (WHERE active)::int AS active
      FROM pakkom_v25.accounts WHERE nis LIKE '990025%'`);
    assert.deepEqual(count, { pupils: 4, active: 3 });
    const changed = fixtureInput({ ...manifest, students: manifest.students.map((student, index) =>
      index === 3 ? { ...student, uuid: syntheticUuid(10) } : student) });
    await assert.rejects(seed(db, changed), /account collision/);
    assert.equal((await db.query('SELECT count(*)::int AS count FROM pakkom_v25.accounts WHERE auth_id=$1',
      [syntheticUuid(10)])).rows[0].count, 0);
  } finally {
    await db.exec('SET ROLE pakkom_v25_runtime');
  }
});

test('app admin mapping blocks unverified identities and managed operators, and is idempotent', async () => {
  const fixture = '00000000-0000-4000-8000-000000000099';
  const statement = await readFile(new URL('../../operations/map-dev-app-admin.sql', import.meta.url), 'utf8');
  const local = new PGlite();
  try {
    await local.exec(`
      CREATE SCHEMA neon_auth;
      CREATE TABLE neon_auth."user" (id uuid, email text, role text, "emailVerified" boolean);
      CREATE TABLE neon_auth.account ("userId" uuid, "providerId" text, password text);
      CREATE SCHEMA pakkom_v25;
      CREATE TABLE pakkom_v25.accounts (auth_id uuid PRIMARY KEY, role text, active boolean, nis text);
    `);
    const email = 'fixture@example.invalid';
    await local.query(`INSERT INTO neon_auth."user" VALUES ($1, $2, 'user', false)`, [fixture, email]);
    await local.query(`INSERT INTO neon_auth.account VALUES ($1, 'credential', 'synthetic-placeholder')`, [fixture]);
    const { rows: [{ name }] } = await local.query('SELECT current_database() AS name');
    const localStatement = statement.replace("current_database() = 'pakkom_analytics'", 'current_database() = $3::text');
    const map = async () => (await local.query(localStatement, [fixture, email, name])).rows[0].status;
    assert.equal(await map(), 'blocked');
    await local.query(`UPDATE neon_auth."user" SET "emailVerified" = true, role = 'admin'`);
    assert.equal(await map(), 'blocked');
    await local.query(`UPDATE neon_auth."user" SET role = 'user'`);
    assert.equal((await local.query(statement, [fixture, email])).rows[0].status, 'blocked');
    assert.equal(await map(), 'mapped');
    assert.equal(await map(), 'already_mapped');
  } finally {
    await local.close();
  }
});
