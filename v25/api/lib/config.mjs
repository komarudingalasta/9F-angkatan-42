export function databaseConfig(value) {
  const url = new URL(value);
  if (!['postgres:', 'postgresql:'].includes(url.protocol)
      || decodeURIComponent(url.username) !== 'pakkom_v25_runtime'
      || !url.password || url.port || url.hash
      || !/^[a-z0-9-]+-pooler\.[a-z0-9.-]+\.neon\.tech$/.test(url.hostname)
      || url.pathname !== '/pakkom_analytics') {
    throw new Error('Invalid V25 database configuration');
  }
  // pg connection-string parameters can override the explicit TLS options.
  url.search = '';
  return {
    connectionString: url.toString(),
    ssl: { rejectUnauthorized: true },
    max: 2,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 10000,
    query_timeout: 8000
  };
}

export function authConfig(env = process.env) {
  const url = new URL(env.NEON_AUTH_BASE_URL);
  const origin = new URL(env.APP_ORIGIN);
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.neon.tech')
      || url.username || url.password || url.port || url.search || url.hash
      || !/\/pakkom_analytics\/auth\/?$/.test(url.pathname)
      || origin.protocol !== 'https:' || origin.origin !== env.APP_ORIGIN) {
    throw new Error('Invalid V25 authentication configuration');
  }
  return { baseUrl: url.href.replace(/\/$/, ''), origin: origin.origin };
}

export function authSecret(env = process.env) {
  if (typeof env.NEON_AUTH_COOKIE_SECRET !== 'string' || env.NEON_AUTH_COOKIE_SECRET.length < 32) {
    throw new Error('Invalid V25 authentication configuration');
  }
  return env.NEON_AUTH_COOKIE_SECRET;
}
