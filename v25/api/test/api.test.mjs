import assert from 'node:assert/strict';
import { test } from 'node:test';
import health from '../api/health.mjs';
import { readiness } from '../api/ready.mjs';
import { authConfig, databaseConfig } from '../lib/config.mjs';
import { resolveAccount } from '../lib/auth.mjs';
import { resourceRoute } from '../lib/resources.mjs';
import { sessionRoute } from '../lib/session.mjs';

const uid = '00000000-0000-4000-8000-000000000001';
const student = { uid, role: 'student', active: true, nis: '01', kelas: '9A' };
const fresh = () => ({ user: { id: uid }, session: {
  userId: uid, createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 60000).toISOString()
} });
const auth = session => () => ({ hasCookie: Boolean(session), sdk: { getSession: async () => ({ data: session }) } });
const skipRate = async () => {};
const state = {
  DATABASE_URL: 'postgresql://pakkom_v25_runtime:synthetic@ep-test-pooler.ap-southeast-1.aws.neon.tech/pakkom_analytics',
  NEON_AUTH_BASE_URL: 'https://ep-test.neonauth.ap-southeast-1.aws.neon.tech/pakkom_analytics/auth',
  NEON_AUTH_COOKIE_SECRET: 'synthetic-key-only-for-tests-1234567890',
  APP_ORIGIN: 'https://preview.example.com'
};

function mockDb(account = student, response = { rows: [] }) {
  const calls = [];
  return {
    calls,
    async query(sql, values) {
      calls.push({ sql, values });
      if (sql.includes('LEFT JOIN pakkom_v25.students s ON s.nis = a.nis') && sql.includes('a.session_not_before')) {
        return { rows: [account] };
      }
      return response;
    }
  };
}

async function invoke(handler, req = {}) {
  const result = { headers: {} };
  const res = {
    setHeader(name, value) { result.headers[name] = value; },
    status(status) { result.status = status; return this; },
    json(body) { result.body = body; }
  };
  await handler({ method: 'GET', headers: {}, socket: { remoteAddress: '127.0.0.1' }, ...req }, res);
  return result;
}

test('database requires the pooled V25 runtime and preserves certificate verification', () => {
  const config = databaseConfig(state.DATABASE_URL + '?sslmode=disable&sslrootcert=/tmp/other');
  assert.deepEqual(config.ssl, { rejectUnauthorized: true });
  assert.equal(config.connectionString, state.DATABASE_URL);
  for (const value of [
    state.DATABASE_URL.replace('pakkom_v25_runtime', 'owner'),
    state.DATABASE_URL.replace('-pooler', ''),
    state.DATABASE_URL.replace('pakkom_analytics', 'other'),
    state.DATABASE_URL.replace('neon.tech', 'example.com')
  ]) assert.throws(() => databaseConfig(value));
  assert.equal(authConfig(state).origin, state.APP_ORIGIN);
  assert.throws(() => authConfig({ ...state, APP_ORIGIN: 'http://preview.example.com' }));
});

test('health works independently of env and denies unsupported method', async () => {
  const success = await invoke(health);
  assert.deepEqual(success.body, { status: 'ok', version: '25' });
  assert.equal(success.headers['Cache-Control'], 'no-store');
  const failure = await invoke(health, { method: 'POST' });
  assert.equal(failure.status, 405);
  assert.equal(failure.headers.Allow, 'GET');
});

test('readiness rejects elevated role or missing migrations and returns no internals', async () => {
  const row = { role: 'pakkom_v25_runtime', db: 'pakkom_analytics', can_read: true, can_write: false, rate_ready: true };
  for (const [data, status] of [[row, 200], [{ ...row, role: 'owner' }, 503], [{ ...row, rate_ready: false }, 503]]) {
    const handler = readiness(() => mockDb(student, { rows: [data] }), () => {});
    const result = await invoke(handler);
    assert.equal(result.status, status);
    assert.equal(result.body.role, undefined);
  }
});

test('missing, revoked, expired and mismatched sessions cannot reach account lookup', async () => {
  const db = mockDb();
  const expired = fresh();
  expired.session.expiresAt = '2000-01-01T00:00:00.000Z';
  const mismatch = fresh();
  mismatch.session.userId += 'a';
  for (const session of [null, expired, mismatch]) {
    await assert.rejects(resolveAccount(db, auth(session)()), { status: 401 });
  }
  await assert.rejects(resolveAccount(db, { hasCookie: true, sdk: { getSession: async () => ({ data: null }) } }),
    { status: 401 });
  assert.equal(db.calls.length, 0);
});

test('inactive and pre-deactivation sessions cannot access protected resources', async () => {
  for (const [account, expected] of [[{ ...student, active: false }, 403],
    [{ ...student, session_not_before: new Date(Date.now() + 5000) }, 401]]) {
    const db = mockDb(account);
    const handler = resourceRoute('students', () => db, auth(fresh()), skipRate);
    assert.equal((await invoke(handler)).status, expected);
    assert.equal(db.calls.length, 1);
  }
});

test('student reads bind identity from the session and reject cross-account filters and privilege escalation', async () => {
  const db = mockDb();
  const handler = resourceRoute('students', () => db, auth(fresh()), skipRate);
  assert.equal((await invoke(handler, { query: { nis: '02' } })).status, 400);
  const cursor = "01' OR 1=1 --";
  assert.equal((await invoke(handler, { query: { after: cursor } })).status, 200);
  assert.deepEqual(db.calls.at(-1).values, ['01', cursor, 51]);
  assert.ok(!db.calls.at(-1).sql.includes(cursor));
  const accounts = resourceRoute('accounts', () => db, auth(fresh()), skipRate);
  const mutation = await invoke(accounts, {
    method: 'PATCH', headers: { 'content-type': 'application/json' }, body: { uid, role: 'admin', active: true }
  });
  assert.equal(mutation.status, 403);
  assert.equal((await invoke(accounts)).status, 200);
  assert.equal(db.calls.at(-1).values[0], uid);
  const classes = resourceRoute('classes', () => db, auth(fresh()), skipRate);
  await invoke(classes);
  assert.equal(db.calls.at(-1).values[0], '9A');
});

test('admin pagination can list all students, while input validation rejects malformed attendance', async () => {
  const db = mockDb({ uid, role: 'admin', active: true }, { rows: [{ id: '01' }, { id: '02' }] });
  const handler = resourceRoute('students', () => db, auth(fresh()), skipRate);
  assert.deepEqual((await invoke(handler, { query: { limit: '1' } })).body, { items: [{ id: '01' }], next: '01' });
  assert.deepEqual(db.calls.at(-1).values, [null, '', 2]);
  const attendance = resourceRoute('attendance', () => db, auth(fresh()), skipRate);
  for (const input of [
    { nis: '01', date: '2026-02-30', status: 'Hadir' },
    { nis: '01', date: '2026-12-01', status: 'Unknown' },
    { nis: '01', date: '2026-12-01', status: 'Hadir', actor: uid }
  ]) {
    assert.equal((await invoke(attendance, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: { rows: [input] } })).status, 400);
  }
});

test('official SDK revalidates managed sessions and forwards secure cookies (mock transport)', async t => {
  const previous = Object.fromEntries(Object.keys(state).map(name => [name, process.env[name]]));
  Object.assign(process.env, state);
  t.after(() => {
    for (const name of Object.keys(state)) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  });
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push({ url: new URL(url), init });
    return Response.json(fresh());
  });
  const handler = sessionRoute(() => mockDb());
  const restored = await invoke(handler, { headers: { cookie: '__Secure-neon-auth.session_token=synthetic' } });
  assert.equal(restored.status, 200);
  assert.equal(requests[0].url.pathname, '/pakkom_analytics/auth/get-session');
  assert.equal(requests[0].url.searchParams.get('disableCookieCache'), 'true');
  assert.equal(requests[0].init.headers.get('cookie'), '__Secure-neon-auth.session_token=synthetic');
  const csrf = await invoke(handler, { method: 'DELETE', headers: { origin: 'https://other.example.com' } });
  assert.equal(csrf.status, 403);
  assert.equal(requests.length, 1);
});

test('own password change binds managed session, rejects short and unchanged values, and requests revocation', async () => {
  const changes = [];
  let committed = false;
  const handler = sessionRoute(() => mockDb(), () => ({
    hasCookie: true,
    sdk: { getSession: async () => ({ data: fresh() }), changePassword: async input => {
      changes.push(input);
      return {};
    } },
    commit() { committed = true; }
  }), skipRate);
  function change(newPassword, currentPassword = 'previous-password') {
    return invoke(handler, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: { action: 'change-password', currentPassword, newPassword } });
  }
  assert.equal((await change('short')).status, 400);
  assert.equal((await change('previous-password')).status, 400);
  assert.equal((await change('new-synthetic-password')).status, 200);
  assert.deepEqual(changes, [{ currentPassword: 'previous-password', newPassword: 'new-synthetic-password', revokeOtherSessions: true }]);
  assert.equal(committed, true);
});

test('managed operator reset confirms school account role and revokes sessions on both sides of rotation', async () => {
  const { changeManagedIdentity } = await import('../scripts/managed-operator.mjs');
  const calls = [];
  const email = 'fixture@school.example';
  let role = 'admin';
  const sdk = { admin: {
    async listUsers() { return { data: { users: [{ id: uid, email, role }] } }; },
    async revokeUserSessions() { calls.push('revoke'); return { data: { success: true } }; },
    async setUserPassword() { calls.push('change'); return { data: { success: true } }; }
  } };
  const operation = { action: 'reset-student', targetId: uid, email, password: 'unique-synthetic-password' };
  await assert.rejects(changeManagedIdentity(sdk, operation, 'school.example'), /target-not-confirmed/);
  assert.deepEqual(calls, []);
  role = 'user';
  await assert.rejects(changeManagedIdentity(sdk, operation, 'other.example'), /invalid-operator-input/);
  assert.equal((await changeManagedIdentity(sdk, operation, 'school.example')).status, 'reset-and-revoked');
  assert.deepEqual(calls, ['revoke', 'change', 'revoke']);
});

test('managed inspect proves admin authorization with a verified provider session and exact identity', async () => {
  const { operateDevelopmentIdentity } = await import('../scripts/managed-operator.mjs');
  const operator = { id: uid, email: 'operator@school.example', role: 'admin', emailVerified: true };
  const calls = [];
  const client = {
    async verifyEmail({ email, otp }) { calls.push(['verify', email, otp.length]); return { data: { success: true } }; },
    async signIn() { calls.push(['login']); return { data: { user: operator } }; },
    async session() { return { data: { user: operator, session: { userId: uid } } }; },
    admin: { async listUsers({ query }) {
      calls.push(['managed-list', query.filterValue]);
      return { data: { users: query.filterValue === operator.email ? [operator] : [] } };
    } }
  };
  const input = { action: 'inspect', operatorId: uid, operatorEmail: operator.email,
    verificationCode: '123456', operatorPassword: 'synthetic-private-password', emails: ['missing@school.example'] };
  assert.deepEqual(await operateDevelopmentIdentity(client, input), { action: 'inspect',
    operator: { id: uid, managedAdmin: true, emailVerified: true },
    users: [{ email: 'missing@school.example', exists: false }] });
  assert.deepEqual(calls, [['verify', operator.email, 6], ['login'],
    ['managed-list', operator.email], ['managed-list', 'missing@school.example']]);
  operator.emailVerified = false;
  await assert.rejects(operateDevelopmentIdentity(client, { ...input, verificationCode: '' }), /unverified-managed-admin-session/);
  operator.emailVerified = true;
  client.admin.listUsers = async () => ({ error: { status: 403 } });
  await assert.rejects(operateDevelopmentIdentity(client, { ...input, verificationCode: '' }), /verify-account-failed:403/);
});

test('managed development client keeps the session cookie in memory and validates with uncached lookup', async () => {
  const { developmentClient, developmentOrigin, developmentAuth } = await import('../scripts/managed-development-client.mjs');
  const providerCookie = '__Secure-neon-auth.session_token=synthetic-private';
  const calls = [];
  const client = developmentClient(async (url, request) => {
    calls.push({ path: url.pathname, query: url.searchParams, headers: request.headers });
    assert.ok(url.href.startsWith(developmentAuth + '/'));
    assert.equal(request.redirect, 'error');
    return Response.json({ ok: true }, { headers: url.pathname.endsWith('/sign-in/email')
      ? { 'set-cookie': providerCookie + '; Secure; HttpOnly' } : {} });
  });
  await client.signIn({ email: 'fixture@school.example', password: 'synthetic' });
  await client.session();
  await client.logout();
  await client.session();
  assert.equal(calls[0].headers.Origin, developmentOrigin);
  assert.equal(calls[0].headers.Cookie, undefined);
  assert.equal(calls[1].query.get('disableCookieCache'), 'true');
  assert.equal(calls[1].headers.Cookie, providerCookie);
  assert.equal(calls[3].headers.Cookie, undefined);
});

test('managed create rejects an existing identity rather than issuing a second create', async () => {
  const { changeManagedIdentity } = await import('../scripts/managed-operator.mjs');
  const email = 'existing@school.example';
  const sdk = { admin: {
    listUsers: async () => ({ data: { users: [{ id: uid, email, role: 'user' }] } }),
    createUser: () => assert.fail('duplicate managed create attempted')
  } };
  await assert.rejects(changeManagedIdentity(sdk, {
    action: 'create-student', email, name: 'Synthetic', password: 'synthetic-temporary'
  }, 'school.example'), /managed-user-already-exists/);
});

test('email OTP verification validates format, rate-limits, and never issues a session', async () => {
  const requests = [];
  const rateKeys = [];
  let error;
  const handler = sessionRoute(() => mockDb(), () => ({
    commit() { assert.fail('verification must not issue a session'); },
    async emailVerification(email, otp) {
      requests.push({ email, otp });
      return error ? { error: { status: error, detail: 'private-upstream-response' } } : {};
    }
  }), async (_db, _res, _kind, key, limit) => { rateKeys.push({ key, limit }); });
  const form = (action, otp) => invoke(handler, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: { action, email: 'Fixture@school.example', ...(otp ? { otp } : {}) } });
  assert.equal((await form('verify-email', 'alphabet')).status, 400);
  assert.equal(requests.length, 0);
  const success = await form('verify-email', '012345');
  assert.deepEqual(success.body, { verified: true });
  assert.equal(success.headers['Set-Cookie'], undefined);
  assert.deepEqual(requests[0], { email: 'fixture@school.example', otp: '012345' });
  assert.deepEqual(rateKeys.at(-1), { key: 'verify-code:fixture@school.example', limit: 8 });
  error = 400;
  assert.deepEqual((await form('verify-email', '999999')).body, { error: 'Kode salah atau kedaluwarsa' });
  for (const status of [undefined, 400, 404, 429, 503]) {
    error = status;
    const sent = await form('send-email-verification');
    assert.equal(sent.status, 202);
    assert.deepEqual(sent.body, { accepted: true });
  }
  assert.deepEqual(rateKeys.at(-1), { key: 'verify-send:fixture@school.example', limit: 1 });
});
