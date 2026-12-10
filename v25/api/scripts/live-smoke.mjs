import assert from 'node:assert/strict';

const env = process.env;
const origin = new URL(env.PAKKOM_DEV_ORIGIN);
assert.equal(origin.protocol, 'https:');
assert.equal(origin.href, origin.origin + '/');
assert.equal(origin.origin, env.PAKKOM_CONFIRMED_DEV_ORIGIN);
assert.equal(origin.origin, 'https://pakkom-student-analytics-v25.vercel.app', 'Only the isolated V25 dev alias is allowed');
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

function sessionCookie(response) {
  const header = response.headers.getSetCookie().find(value => value.startsWith('__Secure-neon-auth.session_token='));
  assert.ok(header, 'Managed session cookie missing');
  for (const flag of [/;\s*Secure/i, /;\s*HttpOnly/i, /;\s*SameSite=Strict/i]) {
    assert.ok(flag.test(header), 'Missing security flag on managed session cookie');
  }
  return header.split(';', 1)[0];
}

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
  const cookie = sessionCookie(login);
  try {
    const profile = await (await checkStatus('/api/v1/me', 200, { cookie })).json();
    assert.equal(profile.account.role, role);
    const restored = await (await checkStatus('/api/v1/session', 200, { cookie })).json();
    assert.equal(restored.account.uid, profile.account.uid);
    if (role === 'admin' && env.PAKKOM_SMOKE_ACTIVATION_FLOW === '1') {
      const uid = env.PAKKOM_SMOKE_INACTIVE_UID;
      assert.equal(inactive, '990025004', 'Activation smoke may only change the fourth synthetic student');
      assert.match(uid || '', /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i);
      const activate = active => checkStatus('/api/v1/accounts', 200, {
        method: 'PATCH', cookie, body: { uid, active }
      });
      const accounts = await (await checkStatus('/api/v1/accounts', 200, { cookie })).json();
      const fixture = accounts.items?.find(account => account.uid === uid);
      assert.ok(fixture?.nis === inactive && fixture.active === false && fixture.role === 'student' && fixture.kelas === 'rc2-synthetic-2',
        'Synthetic inactive fixture is missing from the current account page');
      let staleCookie;
      try {
        await activate(true);
        staleCookie = sessionCookie(await checkStatus('/api/v1/session', 200, loginRequest(inactive, inactivePassword)));
        const activated = await (await checkStatus('/api/v1/me', 200, { cookie: staleCookie })).json();
        assert.equal(activated.account.uid, uid);
        await activate(false);
        await checkStatus('/api/v1/me', 403, { cookie: staleCookie });
        await activate(true);
        await checkStatus('/api/v1/me', 401, { cookie: staleCookie });
      } finally {
        await activate(false);
        if (staleCookie) await checkStatus('/api/v1/session', 200, { method: 'DELETE', cookie: staleCookie });
      }
    }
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
      const life = env.PAKKOM_SMOKE_PASSWORD_FLOW;
      if (life) {
        const next = env.PAKKOM_SMOKE_STUDENT_NEXT_PASSWORD;
        assert.ok(next && next.length >= 12 && next !== password, 'A distinct synthetic replacement password is required');
        if (life === 'change') {
          await checkStatus('/api/v1/session', 200, { cookie, method: 'POST', body: {
            action: 'change-password', currentPassword: password, newPassword: next
          } });
        } else if (life === 'email-reset') {
          assert.ok(env.PAKKOM_SMOKE_RESET_TOKEN, 'A fresh token from the verified synthetic mailbox is required');
          await checkStatus('/api/v1/session', 200, { method: 'POST', body: {
            action: 'reset', token: env.PAKKOM_SMOKE_RESET_TOKEN, password: next
          } });
          await checkStatus('/api/v1/me', 401, { cookie });
        } else {
          throw new Error('Unknown synthetic password lifecycle');
        }
        await checkStatus('/api/v1/session', 401, loginRequest(identifier, password));
        const replaced = await checkStatus('/api/v1/session', 200, loginRequest(identifier, next));
        const finalCookie = replaced.headers.getSetCookie()
          .find(value => value.startsWith('__Secure-neon-auth.session_token='))?.split(';', 1)[0];
        assert.ok(finalCookie, 'Missing replacement session');
        await checkStatus('/api/v1/session', 200, { method: 'DELETE', cookie: finalCookie });
      }

    }
  } finally {
    await checkStatus('/api/v1/session', 200, { method: 'DELETE', cookie });
  }
  await checkStatus('/api/v1/me', 401, { cookie });
}
