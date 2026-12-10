import { performance } from 'node:perf_hooks';
import { localDatabase } from './run.mjs';
import { resourceRoute } from '../api/lib/resources.mjs';
import { sessionRoute } from '../api/lib/session.mjs';

process.env.NEON_AUTH_COOKIE_SECRET = 'benchmark-only-no-production-credential';
delete process.env.VERCEL;
const markers = index => ({ nis: String(1000 + index), uid: 'b0000000-0000-4000-8000-' + String(index).padStart(12, '0') });
const administrator = markers(0);

async function measure(tasks) {
  const started = performance.now();
  const results = await Promise.all(tasks.map(async task => {
    const start = performance.now();
    const result = await task();
    return { status: result.status, bytes: result.bytes, duration: performance.now() - start };
  }));
  const times = results.map(result => result.duration).sort((a, b) => a - b);
  const percentile = quantile => Math.round(times[Math.max(0, Math.ceil(quantile * times.length) - 1)]);
  return {
    requests: results.length,
    responses: Object.fromEntries([...new Set(results.map(result => result.status))]
      .map(status => [status, results.filter(result => result.status === status).length])),
    p50ms: percentile(0.5), p95ms: percentile(0.95), wallMs: Math.round(performance.now() - started),
    bytes: results.reduce((total, result) => total + result.bytes, 0)
  };
}

async function scenario(count) {
  const db = await localDatabase();
  try {
    const users = Array.from({ length: count }, (_, index) => markers(index + 1));
    await db.exec("INSERT INTO pakkom_v25.classes VALUES ('9A','Test'); INSERT INTO pakkom_v25.subjects VALUES ('ipa','IPA')");
    await db.query(`INSERT INTO pakkom_v25.students SELECT nis, 'Fixture', '9A'
      FROM jsonb_to_recordset($1) AS s(nis text)`, [JSON.stringify(users)]);
    await db.query(`INSERT INTO pakkom_v25.accounts(auth_id,role,nis,active)
      SELECT uid,'student',nis,true FROM jsonb_to_recordset($1) AS s(nis text,uid uuid)`, [JSON.stringify(users)]);
    await db.query("INSERT INTO pakkom_v25.accounts(auth_id,role,active) VALUES ($1,'admin',true)", [administrator.uid]);
    await db.exec("INSERT INTO pakkom_v25.academic_records SELECT nis, semester, 'ipa', 70 FROM pakkom_v25.students CROSS JOIN generate_series(1,4) semester");
    await db.exec(`INSERT INTO pakkom_v25.school_days(day,kind) VALUES ('2026-08-14','active');
      INSERT INTO pakkom_v25.attendance(nis,day,class_id,status,source,locked)
      SELECT nis,'2026-08-14','9A','Hadir','Manual',true FROM pakkom_v25.students`);
    let queries = 0;
    const tracked = () => ({ query(...parameters) { queries++; return db.query(...parameters); } });
    const credentials = new Map(users.map(user => [user.nis + '@benchmark.invalid', user.uid]));
    const auth = request => ({
      hasCookie: true,
      commit() {},
      sdk: {
        async getSession() {
          return { data: { user: { id: request.testUid }, session: { userId: request.testUid,
            createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 60000).toISOString() } } };
        },
        signIn: { async email({ email }) { return { data: { user: { id: credentials.get(email) } } }; } }
      }
    });
    const login = sessionRoute(tracked, auth);
    const handlers = Object.fromEntries(['records', 'attendance', 'leave', 'summaries', 'calendar', 'sync']
      .map(resource => [resource, resourceRoute(resource, tracked, auth)]));
    async function invoke(handler, uid, input) {
      let status;
      let bytes;
      const req = { method: input ? 'POST' : 'GET', testUid: uid, socket: { remoteAddress: '127.0.0.1' },
        headers: { 'content-type': 'application/json' }, body: input };
      await handler(req, { setHeader() {}, status(code) { status = code; return this; },
        json(body) { bytes = Buffer.byteLength(JSON.stringify(body)); } });
      return { status, bytes };
    }
    async function stage(tasks) {
      const start = queries;
      const report = await measure(tasks);
      return { ...report, dbQueries: queries - start };
    }
    const logins = await stage(users.map(user => () => invoke(login, user.uid,
      { action: 'login', identifier: user.nis + '@benchmark.invalid', password: 'synthetic-password' })));
    const dashboard = await stage(users.map(user => async () => {
      const responses = await Promise.all(Object.values(handlers).map(handler => invoke(handler, user.uid)));
      return { status: responses.find(result => result.status !== 200)?.status ?? 200,
        bytes: responses.reduce((total, result) => total + result.bytes, 0) };
    }));
    const attendance = await stage([() => invoke(handlers.attendance, administrator.uid,
      { rows: users.slice(0, 36).map(user => ({ nis: user.nis, date: '2026-08-14', status: 'Hadir' })) })]);
    return { count, logins, dashboard, attendance };
  } finally {
    await db.close();
  }
}
for (const count of [36, 100, 300]) console.log(JSON.stringify(await scenario(count)));
