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

await checkStatus('/api/health', 200);
await checkStatus('/api/ready', 200);
await checkStatus('/api/v1/me', 401);
await checkStatus('/api/v1/accounts', 403, { method: 'PATCH', body: {}, from: 'https://invalid.example' });

for (const role of ['admin', 'student']) {
  const prefix = 'PAKKOM_SMOKE_' + role.toUpperCase();
  const identifier = env[prefix + '_ID'];
  const password = env[prefix + '_PASSWORD'];
  assert.ok(identifier && password, 'Provide only synthetic accounts for ' + role);
  const login = await checkStatus('/api/v1/session', 200, { method: 'POST', body: { action: 'login', identifier, password } });
  const header = login.headers.getSetCookie().find(value => value.startsWith('__Secure-neon-auth.session_token='));
  assert.ok(header, 'Managed session cookie missing');
  for (const flag of [/;\s*Secure/i, /;\s*HttpOnly/i, /;\s*SameSite=Strict/i]) assert.match(header, flag);
  const cookie = header.split(';', 1)[0];
  try {
    const profile = await (await checkStatus('/api/v1/me', 200, { cookie })).json();
    assert.equal(profile.account.role, role);
    const restored = await (await checkStatus('/api/v1/session', 200, { cookie })).json();
    assert.equal(restored.account.uid, profile.account.uid);
    if (role === 'student') {
      await checkStatus('/api/v1/audit', 403, { cookie });
      await checkStatus('/api/v1/records?nis=unrelated', 400, { cookie });
    }
  } finally {
    await checkStatus('/api/v1/session', 200, { method: 'DELETE', cookie });
  }
  await checkStatus('/api/v1/me', 401, { cookie });
}
