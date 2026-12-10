import { uuid } from '../lib/auth.mjs';
import { developmentClient, developmentOrigin, operatorInput } from './managed-development-client.mjs';

const isEmail = email => typeof email === 'string' && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

async function findManagedUser(sdk, email) {
  if (!isEmail(email)) throw new Error('invalid-email');
  const list = result(await sdk.admin.listUsers({
    query: { filterField: 'email', filterOperator: 'eq', filterValue: email, limit: '2' }
  }), 'verify-account');
  if (!Array.isArray(list.users) || list.users.length > 1) throw new Error('ambiguous-managed-identity');
  const match = list.users[0];
  if (match && (!uuid.test(match.id ?? '') || match.email?.toLowerCase() !== email.toLowerCase())) {
    throw new Error('managed-email-mismatch');
  }
  return match;
}

function result(response, action) {
  if (response.error || !response.data) throw new Error(action + '-failed' + (response.error?.status ? ':' + response.error.status : ''));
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
    if (await findManagedUser(sdk, email)) throw new Error('managed-user-already-exists');
    const data = result(await sdk.admin.createUser({ name: name.trim(), email, password, role: 'user' }), 'create');
    if (!uuid.test(data.user?.id || '')) throw new Error('unexpected-managed-user');
    return { action, id: data.user.id, status: 'created' };
  }

  if (typeof targetId !== 'string' || !uuid.test(targetId)) throw new Error('invalid-target');
  const target = await findManagedUser(sdk, email);
  if (!target || target.id !== targetId || target.email.toLowerCase() !== email.toLowerCase() || target.role !== 'user') {
    throw new Error('target-not-confirmed');
  }
  result(await sdk.admin.revokeUserSessions({ userId: targetId }), 'revoke-before-reset');
  result(await sdk.admin.setUserPassword({ userId: targetId, newPassword: password }), 'reset');
  result(await sdk.admin.revokeUserSessions({ userId: targetId }), 'revoke-after-reset');
  return { action, id: targetId, status: 'reset-and-revoked' };
}

export async function operateDevelopmentIdentity(client, input, approvedDomain) {
  if (input.action === 'verify-email' || input.action === 'send-verification') {
    if (!isEmail(input.email) || input.email.split('@').at(-1).toLowerCase() !== approvedDomain?.toLowerCase()) {
      throw new Error('invalid-verification-email');
    }
    if (input.action === 'send-verification') {
      result(await client.sendVerification(input.email), 'send-verification');
      return { action: input.action, accepted: true };
    }
    if (!/^\d{6}$/.test(input.verificationCode ?? '')) throw new Error('invalid-verification-code');
    result(await client.verifyEmail({ email: input.email, otp: input.verificationCode }), 'verify-email');
    return { action: input.action, verified: true };
  }

  if (!isEmail(input.operatorEmail) || !uuid.test(input.operatorId ?? '')
      || typeof input.operatorPassword !== 'string' || !input.operatorPassword || input.operatorPassword.length > 1024) {
    throw new Error('invalid-operator-input');
  }
  if (input.verificationCode) {
    if (!/^\d{6}$/.test(input.verificationCode)) throw new Error('invalid-verification-code');
    result(await client.verifyEmail({ email: input.operatorEmail, otp: input.verificationCode }), 'verify-email');
  }
  result(await client.signIn({ email: input.operatorEmail, password: input.operatorPassword, rememberMe: false }), 'operator-login');
  const session = result(await client.session(), 'operator-session');
  if (session.user?.id !== input.operatorId || session.user.role !== 'admin'
      || session.user.emailVerified !== true || session.user.email?.toLowerCase() !== input.operatorEmail.toLowerCase()
      || session.session?.userId !== input.operatorId) {
    throw new Error('unverified-managed-admin-session');
  }
  const listedOperator = await findManagedUser(client, input.operatorEmail);
  if (listedOperator?.id !== input.operatorId || listedOperator.role !== 'admin') throw new Error('managed-admin-not-confirmed');

  if (input.action === 'inspect') {
    if (!Array.isArray(input.emails) || input.emails.length > 5) throw new Error('invalid-inspection-list');
    const users = [];
    for (const email of input.emails) {
      const found = await findManagedUser(client, email);
      users.push(found ? { email, id: found.id, role: found.role, emailVerified: found.emailVerified === true }
        : { email, exists: false });
    }
    return { action: input.action, operator: { id: listedOperator.id, managedAdmin: true, emailVerified: true }, users };
  }
  return changeManagedIdentity(client, input, approvedDomain);
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file:').href) {
  const client = developmentClient();
  try {
    if (process.env.PAKKOM_CONFIRMED_DEV_ORIGIN !== developmentOrigin) throw new Error('development-target-not-confirmed');
    const input = await operatorInput(process.argv.slice(2));
    const outcome = await operateDevelopmentIdentity(client, input, process.env.PAKKOM_APPROVED_SCHOOL_DOMAIN);
    console.log(JSON.stringify(outcome));
  } catch (error) {
    const message = /^[a-z0-9-]+(?::[1-5][0-9][0-9])?$/.test(error.message) ? error.message : 'operator-action-failed';
    console.error('Managed operator action failed: ' + message);
    process.exitCode = 1;
  } finally {
    await client.logout().catch(() => {});
  }
}
