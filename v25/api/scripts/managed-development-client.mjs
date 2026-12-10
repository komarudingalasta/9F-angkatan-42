import { Writable } from 'node:stream';
import { createInterface } from 'node:readline/promises';
import { NEON_AUTH_SESSION_COOKIE_NAME } from '@neon/auth/server';

export const developmentAuth = 'https://ep-floral-pond-bi351qou.neonauth.c-5.ap-southeast-1.aws.neon.tech/pakkom_analytics/auth';
export const developmentOrigin = 'https://pakkom-student-analytics-v25.vercel.app';

export function developmentClient(fetcher = fetch) {
  let sessionCookie;
  async function request(path, { query, body } = {}) {
    const url = new URL(developmentAuth + '/' + path);
    for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value);
    const response = await fetcher(url, {
      method: body === undefined ? 'GET' : 'POST',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(20000),
      headers: {
        Origin: developmentOrigin,
        ...(sessionCookie ? { Cookie: sessionCookie } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    for (const header of response.headers.getSetCookie()) {
      const pair = header.split(';', 1)[0];
      if (pair.startsWith(NEON_AUTH_SESSION_COOKIE_NAME + '=')) sessionCookie = pair;
    }
    if (!response.ok) return { error: { status: response.status } };
    return { data: await response.json() };
  }
  return {
    verifyEmail: input => request('email-otp/verify-email', { body: input }),
    sendVerification: email => request('email-otp/send-verification-otp', { body: { email, type: 'email-verification' } }),
    signIn: input => request('sign-in/email', { body: input }),
    session: () => request('get-session', { query: { disableCookieCache: true } }),
    async logout() {
      if (!sessionCookie) return;
      try { await request('sign-out', { body: {} }); }
      finally { sessionCookie = undefined; }
    },
    admin: {
      listUsers: ({ query }) => request('admin/list-users', { query }),
      createUser: input => request('admin/create-user', { body: input }),
      setUserPassword: input => request('admin/set-user-password', { body: input }),
      revokeUserSessions: input => request('admin/revoke-user-sessions', { body: input })
    }
  };
}

export async function operatorInput(args) {
  if (process.stdin.isTTY) {
    const [action, operatorEmail, operatorId, ...emails] = args;
    if (action !== 'inspect') throw new Error('interactive-action-must-be-inspect');
    const prompt = createInterface({
      input: process.stdin,
      output: new Writable({ write(_chunk, _encoding, callback) { callback(); } }),
      terminal: true
    });
    let verificationCode;
    let operatorPassword;
    try {
      process.stderr.write('Kode verifikasi operator (kosong jika sudah terverifikasi): ');
      verificationCode = await prompt.question('');
      process.stderr.write('\nPassword operator: ');
      operatorPassword = await prompt.question('');
      process.stderr.write('\n');
    } finally {
      prompt.close();
    }
    return { action, operatorEmail, operatorId, emails, operatorPassword, verificationCode };
  }
  const chunks = [];
  let size = 0;
  try {
    for await (const chunk of process.stdin) {
      size += chunk.length;
      if (size > 16384) throw new Error('operator-input-too-large');
      chunks.push(chunk);
    }
    const buffer = Buffer.concat(chunks);
    try { return JSON.parse(buffer.toString('utf8')); }
    finally { buffer.fill(0); }
  } finally {
    for (const chunk of chunks) chunk.fill(0);
  }
}
