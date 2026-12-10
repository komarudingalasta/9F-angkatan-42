import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import {
  createAuthServer, extractNeonAuthCookies, NEON_AUTH_SESSION_COOKIE_NAME,
  NEON_AUTH_SESSION_DATA_COOKIE_NAME, parseCookieValue, serializeSetCookie
} from '@neon/auth/server';
import { authConfig, authSecret } from './config.mjs';
import { HttpError } from './http.mjs';

export const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function managedAuth(req, res) {
  const { baseUrl, origin } = authConfig();
  const cookieSecret = authSecret();
  const header = name => typeof req.headers[name] === 'string' ? req.headers[name] : null;
  if (req.method !== 'GET' && header('origin') !== origin) {
    throw new HttpError(403, 'Origin not allowed');
  }
  const cookies = extractNeonAuthCookies(new Headers({ cookie: req.headers.cookie || '' }));
  const seen = [];
  const clear = () => {
    for (const name of [NEON_AUTH_SESSION_COOKIE_NAME, NEON_AUTH_SESSION_DATA_COOKIE_NAME]) {
      seen.push(serializeSetCookie({ name, value: '', maxAge: 0, path: '/', secure: true, httpOnly: true, sameSite: 'strict' }));
    }
    res.setHeader('Set-Cookie', [...seen]);
  };
  const sdk = createAuthServer({
    baseUrl,
    cookieSecret,
    log: { level: 'silent' },
    context: () => ({
      getCookies: () => cookies,
      getHeader: header,
      getOrigin: () => origin,
      getFramework: () => 'vercel-functions',
      setCookie(name, value, options) {
        if (name !== NEON_AUTH_SESSION_COOKIE_NAME) return;
        seen.push(serializeSetCookie({ ...options, name, value, path: '/', secure: true, httpOnly: true, sameSite: 'strict' }));
        if (req.method !== 'POST') res.setHeader('Set-Cookie', [...seen]);
      }
    })
  });
  async function emailVerification(email, otp) {
    const path = otp ? 'verify-email' : 'send-verification-otp';
    const response = await fetch(`${baseUrl}/email-otp/${path}`, {
      method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000),
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify(otp ? { email, otp } : { email, type: 'email-verification' })
    });
    // This route verifies the address only. No upstream auth cookie or response body reaches the browser.
    await response.body?.cancel();
    return response.ok ? {} : { error: { status: response.status } };
  }
  return { sdk, origin, clear, emailVerification, commit: () => { if (seen.length) res.setHeader('Set-Cookie', [...seen]); }, hasCookie: Boolean(parseCookieValue(cookies, NEON_AUTH_SESSION_COOKIE_NAME)) };
}

export async function takeRateLimit(db, res, kind, key, maxHits = 180) {
  const bucket = createHmac('sha256', authSecret()).update(key).digest('hex');
  const { rows: [row] } = await db.query(
    'SELECT pakkom_v25.take_rate_limit($1, $2) AS allowed',
    [`${kind}:${bucket}`, maxHits]
  );
  if (!row.allowed) {
    res.setHeader('Retry-After', '60');
    throw new HttpError(429, 'Too many requests');
  }
}

export function clientIp(req) {
  const ip = process.env.VERCEL === '1' ? req.headers['x-vercel-forwarded-for'] : req.socket?.remoteAddress;
  if (typeof ip !== 'string' || !isIP(ip)) throw new HttpError(503, 'Service unavailable');
  return ip;
}

export async function resolveAccount(db, auth) {
  if (!auth.hasCookie) throw new HttpError(401, 'Authentication required');
  const { data, error } = await auth.sdk.getSession({ query: { disableCookieCache: 'true' } });
  if (error && ![401, 403].includes(error.status)) throw new HttpError(503, 'Authentication unavailable');
  const id = data?.user?.id;
  const expiresAt = Date.parse(data?.session?.expiresAt);
  if (!uuid.test(id || '') || data.session?.userId !== id
      || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    throw new HttpError(401, 'Authentication required');
  }
  return loadAccount(db, id, Date.parse(data.session.createdAt), expiresAt);
}

export async function loadAccount(db, id, issuedAt, expiresAt = null) {
  const { rows: [account] } = await db.query(`
    SELECT a.auth_id AS uid, a.role, a.nis, a.active, a.helper_class, a.session_not_before,
      s.name, s.class_id AS kelas,
      EXISTS (SELECT FROM pakkom_v25.attendance_duties d
        WHERE d.auth_id = a.auth_id AND d.class_id = a.helper_class
        AND d.day = (now() AT TIME ZONE 'Asia/Jakarta')::date) AS "attendanceHelper"
    FROM pakkom_v25.accounts a
    LEFT JOIN pakkom_v25.students s ON s.nis = a.nis
    WHERE a.auth_id = $1
  `, [id]);
  if (!account?.active || !['admin', 'student'].includes(account.role)
      || (account.role === 'student' && !account.nis)) {
    throw new HttpError(403, 'Account unavailable');
  }
  const { session_not_before: sessionNotBefore, ...profile } = account;
  if (sessionNotBefore && (!Number.isFinite(issuedAt) || issuedAt <= Date.parse(sessionNotBefore))) {
    throw new HttpError(401, 'Authentication required');
  }
  return { ...profile, name: account.name || 'Administrator', expiresAt };
}

export function requireAdmin(account) {
  if (account.role !== 'admin') throw new HttpError(403, 'Access denied');
}
