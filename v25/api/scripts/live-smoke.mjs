import assert from 'node:assert/strict';

const env = process.env;
const origin = new URL(env.PAKKOM_DEV_ORIGIN);
assert.equal(origin.protocol, 'https:');
assert.equal(origin.href, origin.origin + '/');
assert.equal(origin.origin, env.PAKKOM_CONFIRMED_DEV_ORIGIN);
assert.notEqual(origin.origin, env.PAKKOM_PRODUCTION_ORIGIN);
assert.ok(env.PAKKOM_PRODUCTION_ORIGIN, 'Production origin is required as an exclusion');

async function call(path, { method = 'GET', body, cookie, from = origin.origin } = {}) {
  return fetch(new URL(path, origin), {
    method, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { Origin: from, ...(cookie && { Cookie: cookie }), ...(body && { 'Content-Type': 'application/json' }) },
    body: body ? JSON.stringify(body) : undefined
  });
}

async function checkStatus(path, expected, options) {
  const response = await call(path, options);
  assert.equal(response.status, expected, path);
  assert.match(response.headers.get('cache-control') || '', /no-store/, path);
  console.log(path, response.status);
  return response;
}

const frontend = await call('/');
assert.equal(frontend.status, 200, 'frontend');
assert.match(frontend.headers.get('content-type') || '', /text\/html/);
console.log('frontend', frontend.status);
await checkStatus('/api/health', 200);
await checkStatus('/api/ready', 200);
await checkStatus('/api/v1/me', 401);
await checkStatus('/api/v1/accounts', 403, { method: 'PATCH', body: {}, from: 'https://invalid.example' });

if (env.PAKKOM_SMOKE_TRANSPORT_ONLY === '1') process.exit(0);

const loginRequest = (identifier, password) => ({ method: 'POST', body: { action: 'login', identifier, password } });
const inactive = env.PAKKOM_SMOKE_INACTIVE_ID;
const inactivePassword = env.PAKKOM_SMOKE_INACTIVE_PASSWORD;
const missingNis = env.PAKKOM_SMOKE_UNKNOWN_NIS;
assert.ok(inactive && inactivePassword && /^\d{1,32}$/.test(missingNis || ''),
  'Supply confirmed inactive fixture and unused synthetic NIS');
await checkStatus('/api/v1/session', 401, loginRequest(inactive, inactivePassword));
await checkStatus('/api/v1/session', 401, loginRequest(missingNis, 'wrong-password-fixture'));

for (const role of ['admin', 'student']) {
  const prefix = 'PAKKOM_SMOKE_' + role.toUpperCase();
  const identifier = env[prefix + '_ID'];
  const password = env[prefix + '_PASSWORD'];
  assert.ok(identifier && password, 'Provide only synthetic accounts for ' + role);
  if (role === 'student') assert.match(identifier, /^\d{1,32}$/);
  await checkStatus('/api/v1/session', 401, loginRequest(identifier, password + '-wrong'));
  const login = await checkStatus('/api/v1/session', 200, loginRequest(identifier, password));
  const header = login.headers.getSetCookie().find(value => value.startsWith('__Secure-neon-auth.session_token='));
  assert.ok(header, 'Managed session cookie missing');
  for (const flag of [/;\s*Secure/i, /;\s*HttpOnly/i, /;\s*SameSite=Strict/i]) {
    assert.ok(flag.test(header), 'Missing security flag on managed session cookie');
  }
  const cookie = header.split(';', 1)[0];
  try {
    const profile = await (await checkStatus('/api/v1/me', 200, { cookie })).json();
    assert.equal(profile.account.role, role);
    const restored = await (await checkStatus('/api/v1/session', 200, { cookie })).json();
    assert.equal(restored.account.uid, profile.account.uid);
    if (role === 'student') {
      await checkStatus('/api/v1/audit', 403, { cookie });
      await checkStatus('/api/v1/records?nis=unrelated', 400, { cookie });
      await checkStatus('/api/v1/duty?date=2000-01-01', 403, { cookie });
      await checkStatus('/api/v1/accounts', 403, { cookie, method: 'PATCH',
        body: { uid: profile.account.uid, active: true } });
      const other = await checkStatus('/api/v1/session', 200, loginRequest(identifier, password));
      const otherCookie = other.headers.getSetCookie().find(value => value.startsWith('__Secure-neon-auth.session_token='))?.split(';', 1)[0];
      assert.ok(otherCookie && otherCookie !== cookie, 'Managed Auth did not issue a separate session');
      await checkStatus('/api/v1/session', 200, { cookie, method: 'POST', body: { action: 'revoke-others' } });
      await checkStatus('/api/v1/me', 401, { cookie: otherCookie });
    }
  } finally {
    await checkStatus('/api/v1/session', 200, { method: 'DELETE', cookie });
  }
  await checkStatus('/api/v1/me', 401, { cookie });
}
