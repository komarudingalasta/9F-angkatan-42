import { readFileSync } from 'node:fs';
import pg from 'pg';
import { uuid } from '../lib/auth.mjs';

const endpoint = /^ep-floral-pond-bi351qou(?:-pooler)?\.c-5\.ap-southeast-1\.aws\.neon\.tech$/;
const classes = ['rc2-synthetic-1', 'rc2-synthetic-2'];
const pupils = ['990025001', '990025002', '990025003', '990025004'];

export function fixtureInput(manifest) {
  const { admin, students } = manifest ?? {};
  if (!uuid.test(admin?.uuid ?? '') || !Array.isArray(students) || students.length !== 4) {
    throw new Error('Expected one managed admin UUID and four synthetic student identities');
  }
  const seen = new Set([admin.uuid.toLowerCase()]);
  const emails = new Set();
  const roster = students.map((student, index) => {
    const date = new Date(student?.verifiedAt);
    const id = String(student?.uuid ?? '').toLowerCase();
    const email = typeof student?.email === 'string' ? student.email.trim().toLowerCase() : '';
    if (!uuid.test(id) || seen.has(id) || !email || email.length > 254 || emails.has(email)
        || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || /\.(invalid|test|example|localhost)$/.test(email)
        || student?.emailVerified !== true || typeof student?.verifiedAt !== 'string' || !Number.isFinite(date.getTime()) || date.getTime() > Date.now()) {
      throw new Error('Each student requires a distinct UUID and verified, reachable synthetic mailbox');
    }
    seen.add(id);
    emails.add(email);
    return { uuid: id, email, verifiedAt: date.toISOString(), nis: pupils[index],
      name: 'RC2 Synthetic Student ' + (index + 1), classId: classes[index < 2 ? 0 : 1], active: index !== 3 };
  });
  return { admin: admin.uuid.toLowerCase(), roster };
}

async function confirmManagedFixture(client, fixture) {
  const ids = [fixture.admin, ...fixture.roster.map(student => student.uuid)];
  const { rows } = await client.query(`
    SELECT u.id, lower(u.email) AS email, u.role, u."emailVerified" AS verified,
      EXISTS (SELECT FROM neon_auth.account a WHERE a."userId" = u.id
        AND a."providerId" = 'credential' AND a.password IS NOT NULL) AS password_set
    FROM neon_auth."user" u WHERE u.id = ANY($1::uuid[])
  `, [ids]);
  const managed = new Map(rows.map(row => [row.id, row]));
  const admin = managed.get(fixture.admin);
  if (!admin?.verified || !admin.password_set || admin.role !== 'user') throw new Error('Invalid managed app-admin fixture');
  for (const student of fixture.roster) {
    const identity = managed.get(student.uuid);
    if (!identity?.verified || !identity.password_set || identity.role !== 'user' || identity.email !== student.email) {
      throw new Error('Managed pupil identity verification mismatch');
    }
  }
}

export async function seed(client, fixture, { verifyManaged = false } = {}) {
  await client.query('BEGIN');
  try {
    await client.query('SELECT pg_advisory_xact_lock(250525)');
    if (verifyManaged) await confirmManagedFixture(client, fixture);
    for (const [index, id] of classes.entries()) {
      const name = 'RC2 Synthetic Class ' + (index + 1);
      await client.query('INSERT INTO pakkom_v25.classes(id,name) VALUES ($1,$2) ON CONFLICT DO NOTHING', [id, name]);
      const { rows } = await client.query('SELECT 1 FROM pakkom_v25.classes WHERE id=$1 AND name=$2', [id, name]);
      if (rows.length !== 1) throw new Error('Synthetic class collision');
    }
    for (const student of fixture.roster) {
      const { uuid, email, verifiedAt, nis, name, classId, active } = student;
      await client.query('INSERT INTO pakkom_v25.students(nis,name,class_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
        [nis, name, classId]);
      const { rows } = await client.query('SELECT 1 FROM pakkom_v25.students WHERE nis=$1 AND name=$2 AND class_id=$3',
        [nis, name, classId]);
      if (rows.length !== 1) throw new Error('Synthetic student collision');
      await client.query(`INSERT INTO pakkom_v25.accounts(auth_id,role,nis,active,helper_class)
        VALUES ($1,'student',$2,$3,$4) ON CONFLICT DO NOTHING`, [uuid, nis, active, nis === pupils[0] ? classId : null]);
      const { rows: matching } = await client.query(`SELECT 1 FROM pakkom_v25.accounts
        WHERE auth_id=$1 AND nis=$2 AND role='student' AND active=$3 AND legacy_firebase_uid IS NULL
          AND helper_class IS NOT DISTINCT FROM $4::text`, [uuid, nis, active, nis === pupils[0] ? classId : null]);
      if (matching.length !== 1) throw new Error('Synthetic account collision or status changed');
      await client.query(`INSERT INTO pakkom_v25.login_identities(nis,verified_email,verified_at)
        VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [nis, email, verifiedAt]);
      const { rows: verified } = await client.query(`SELECT 1 FROM pakkom_v25.login_identities
        WHERE nis=$1 AND lower(verified_email)=$2 AND verified_at=$3`, [nis, email, verifiedAt]);
      if (verified.length !== 1) throw new Error('Synthetic mailbox collision');
    }
    await client.query(`INSERT INTO pakkom_v25.accounts(auth_id,role,active)
      VALUES ($1,'admin',true) ON CONFLICT DO NOTHING`, [fixture.admin]);
    const { rows: [identity] } = await client.query(`SELECT role,nis,active,legacy_firebase_uid FROM pakkom_v25.accounts
      WHERE auth_id=$1`, [fixture.admin]);
    if (identity?.role !== 'admin' || identity.nis !== null || !identity.active || identity.legacy_firebase_uid !== null) {
      throw new Error('Synthetic admin collision');
    }
    await client.query(`INSERT INTO pakkom_v25.attendance_duties(day,class_id,auth_id)
      VALUES ((now() AT TIME ZONE 'Asia/Jakarta')::date,$1,$2) ON CONFLICT DO NOTHING`,
    [classes[0], fixture.roster[0].uuid]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file:').href) {
  let client;
  try {
    const url = new URL(process.env.PAKKOM_FIXTURE_DEV_DATABASE_URL);
    if (process.env.PAKKOM_CONFIRMED_FIXTURE_BRANCH !== 'br-hidden-frog-bi6hdj7t'
        || !endpoint.test(url.hostname) || url.pathname !== '/pakkom_analytics'
        || !['postgres:', 'postgresql:'].includes(url.protocol)
        || !url.username || !url.password || url.port || url.hash
        || decodeURIComponent(url.username) === 'pakkom_v25_runtime') throw new Error('Invalid isolated operator target');
    url.search = '';
    const fixture = fixtureInput(JSON.parse(readFileSync(0, 'utf8')));
    client = new pg.Client({ connectionString: url.href, ssl: { rejectUnauthorized: true },
      connectionTimeoutMillis: 5000 });
    await client.connect();
    await seed(client, fixture, { verifyManaged: true });
    console.log(JSON.stringify({ branch: 'v25-development', classes: 2, admin: 1, pupils: 4, inactive: 1, dailyDuty: 1 }));
  } catch {
    console.error('Synthetic fixture seed failed. Verify the branch, managed identities, collision checks, and operator access.');
    process.exitCode = 1;
  } finally {
    await client?.end();
  }
}
