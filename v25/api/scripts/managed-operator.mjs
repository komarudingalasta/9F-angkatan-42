import { managedAuth, uuid } from '../lib/auth.mjs';
import { authConfig } from '../lib/config.mjs';

const developmentAuth = 'https://ep-floral-pond-bi351qou.neonauth.c-5.ap-southeast-1.aws.neon.tech/pakkom_analytics/auth';

function result(response, action) {
  if (response.error || !response.data) throw new Error(action + '-failed');
  return response.data;
}

export async function changeManagedIdentity(sdk, input, approvedDomain) {
  const { action, email, name, password, targetId } = input;
  if (!['create-student', 'reset-student'].includes(action) || typeof email !== 'string'
      || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254
      || !approvedDomain || email.toLowerCase().split('@')[1] !== approvedDomain.toLowerCase()
      || typeof password !== 'string' || password.length < 16 || password.length > 128) {
    throw new Error('invalid-operator-input');
  }

  if (action === 'create-student') {
    if (typeof name !== 'string' || !name.trim() || name.length > 160) throw new Error('invalid-student-name');
    const data = result(await sdk.admin.createUser({ name: name.trim(), email, password, role: 'user' }), 'create');
    if (!uuid.test(data.user?.id || '')) throw new Error('unexpected-managed-user');
    return { action, id: data.user.id, status: 'created' };
  }

  if (typeof targetId !== 'string' || !uuid.test(targetId)) throw new Error('invalid-target');
  const list = result(await sdk.admin.listUsers({
    query: { filterField: 'email', filterOperator: 'eq', filterValue: email, limit: '2' }
  }), 'verify-account');
  const target = list.users?.length === 1 ? list.users[0] : null;
  if (!target || target.id !== targetId || target.email.toLowerCase() !== email.toLowerCase() || target.role !== 'user') {
    throw new Error('target-not-confirmed');
  }
  result(await sdk.admin.revokeUserSessions({ userId: targetId }), 'revoke-before-reset');
  result(await sdk.admin.setUserPassword({ userId: targetId, newPassword: password }), 'reset');
  result(await sdk.admin.revokeUserSessions({ userId: targetId }), 'revoke-after-reset');
  return { action, id: targetId, status: 'reset-and-revoked' };
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file:').href) {
  try {
    const { origin, baseUrl } = authConfig();
    if (baseUrl !== developmentAuth || process.env.PAKKOM_CONFIRMED_DEV_ORIGIN !== origin) {
      throw new Error('development-target-not-confirmed');
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of process.stdin) {
      size += chunk.length;
      if (size > 16384) throw new Error('operator-input-too-large');
      chunks.push(chunk);
    }
    let input;
    try {
      input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } finally {
      for (const chunk of chunks) chunk.fill(0);
    }
    const session = managedAuth({ method: 'POST', headers: { origin, cookie: input.cookie } }, { setHeader() {} });
    if (!session.hasCookie) throw new Error('managed-admin-session-required');
    const outcome = await changeManagedIdentity(session.sdk, input, process.env.PAKKOM_APPROVED_SCHOOL_DOMAIN);
    console.log(JSON.stringify(outcome));
  } catch {
    console.error('Managed operator action failed. Keep the application account inactive and verify the operator role, branch, and lifecycle state.');
    process.exitCode = 1;
  }
}
