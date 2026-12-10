import { clientIp, managedAuth, resolveAccount, takeRateLimit, uuid } from './auth.mjs';
import { HttpError, jsonObject, rejectUnknown, route } from './http.mjs';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const validEmail = value => typeof value === 'string' && value.length <= 254 && emailPattern.test(value);
const validPassword = value => typeof value === 'string' && value.length > 0 && value.length <= 256;

function authResult(result, issueStatus = 400) {
  if (!result.error) return;
  if (result.error.status === 429) throw new HttpError(429, 'Too many requests');
  if (result.error.status >= 500) throw new HttpError(503, 'Authentication unavailable');
  throw new HttpError(issueStatus, issueStatus === 401 ? 'Identitas atau password salah' : 'Permintaan autentikasi gagal');
}

export function sessionRoute(db, createAuth = managedAuth, rate = takeRateLimit) {
  return route(['GET', 'POST', 'DELETE'], async (req, res) => {
    const auth = createAuth(req, res);
    if (req.method === 'DELETE') {
      if (auth.hasCookie) {
        const result = await auth.sdk.signOut();
        if (![401, 403].includes(result.error?.status)) authResult(result);
      }
      auth.clear();
      return res.status(200).json({ signedOut: true });
    }
    if (req.method === 'GET') {
      const account = await resolveAccount(db(), auth);
      return res.status(200).json({ account });
    }

    const input = jsonObject(req);
    if (input.action === 'login' || input.action === 'request-reset') {
      const login = input.action === 'login';
      rejectUnknown(input, login ? ['action', 'identifier', 'password'] : ['action', 'email']);
      const identifier = login ? input.identifier : input.email;
      const nis = login && typeof identifier === 'string' && /^[0-9]{1,32}$/.test(identifier);
      if ((!validEmail(identifier) && !nis) || (login && !validPassword(input.password))) {
        throw new HttpError(400, 'Identitas atau password tidak valid');
      }
      await rate(db(), res, 'auth', 'ip:' + clientIp(req), 120);
      await rate(db(), res, 'auth', (login ? 'login:' : 'recovery:') + identifier.toLowerCase(), login ? 8 : 3);
      if (input.action === 'request-reset') {
        const result = await auth.sdk.requestPasswordReset({ email: input.email, redirectTo: `${auth.origin}/reset.html` });
        if (result.error?.status >= 500 || result.error?.status === 429) authResult(result);
        return res.status(202).json({ accepted: true });
      }
      let email = identifier;
      let expectedId;
      if (nis) {
        const { rows: [identity] } = await db().query('SELECT * FROM pakkom_v25.resolve_student_login($1)', [identifier]);
        if (!identity) throw new HttpError(401, 'Identitas atau password salah');
        email = identity.email;
        expectedId = identity.auth_id;
      }
      const result = await auth.sdk.signIn.email({ email, password: input.password });
      authResult(result, 401);
      const id = result.data?.user?.id;
      if (!uuid.test(id || '') || (nis && (id !== expectedId || result.data.user.emailVerified !== true))) {
        throw new HttpError(401, 'Identitas atau password salah');
      }
      const { rowCount } = await db().query('SELECT 1 FROM pakkom_v25.accounts WHERE auth_id = $1 AND active', [id]);
      if (!rowCount) throw new HttpError(401, 'Identitas atau password salah');
      auth.commit();
      return res.status(200).json({ signedIn: true });
    }
    if (input.action === 'send-email-verification' || input.action === 'verify-email') {
      const verify = input.action === 'verify-email';
      rejectUnknown(input, verify ? ['action', 'email', 'otp'] : ['action', 'email']);
      if (!validEmail(input.email) || (verify && (typeof input.otp !== 'string' || !/^\d{6}$/.test(input.otp)))) {
        throw new HttpError(400, 'Email atau kode tidak valid');
      }
      const email = input.email.toLowerCase();
      await rate(db(), res, 'auth', 'verify-ip:' + clientIp(req), 30);
      await rate(db(), res, 'auth', (verify ? 'verify-code:' : 'verify-send:') + email, verify ? 8 : 1);
      if (verify) {
        const result = await auth.emailVerification(email, input.otp);
        if (result.error && result.error.status < 500 && result.error.status !== 429) {
          throw new HttpError(400, 'Kode salah atau kedaluwarsa');
        }
        authResult(result);
        return res.status(200).json({ verified: true });
      }
      // Keep the public send response identical for missing accounts and provider failures.
      await auth.emailVerification(email).catch(() => {});
      return res.status(202).json({ accepted: true });
    }
    if (input.action === 'reset') {
      rejectUnknown(input, ['action', 'token', 'password']);
      if (typeof input.token !== 'string' || input.token.length < 8 || input.token.length > 512
          || !validPassword(input.password) || input.password.length < 8) {
        throw new HttpError(400, 'Token atau password tidak valid');
      }
      await rate(db(), res, 'auth', 'reset-ip:' + clientIp(req), 15);
      authResult(await auth.sdk.resetPassword({ token: input.token, newPassword: input.password }));
      auth.clear();
      return res.status(200).json({ reset: true });
    }
    if (input.action === 'change-password') {
      rejectUnknown(input, ['action', 'currentPassword', 'newPassword']);
      if (!validPassword(input.currentPassword) || !validPassword(input.newPassword)
          || input.newPassword.length < 12 || input.currentPassword === input.newPassword) {
        throw new HttpError(400, 'Gunakan password baru minimal 12 karakter.');
      }
      const account = await resolveAccount(db(), auth);
      await rate(db(), res, 'auth', 'password:' + account.uid, 5);
      authResult(await auth.sdk.changePassword({
        currentPassword: input.currentPassword, newPassword: input.newPassword, revokeOtherSessions: true
      }));
      auth.commit();
      return res.status(200).json({ changed: true });
    }
    if (input.action === 'revoke-others') {
      rejectUnknown(input, ['action']);
      const account = await resolveAccount(db(), auth);
      await rate(db(), res, 'api', account.uid);
      authResult(await auth.sdk.revokeOtherSessions());
      return res.status(200).json({ revoked: true });
    }
    throw new HttpError(400, 'Invalid session action');
  });
}
