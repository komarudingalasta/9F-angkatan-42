export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function route(methods, handler) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    try {
      if (!methods.includes(req.method)) {
        res.setHeader('Allow', methods.join(', '));
        throw new HttpError(405, 'Method not allowed');
      }
      await handler(req, res);
    } catch (error) {
      if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
      console.error('V25 request failed', { method: req.method });
      return res.status(503).json({ error: 'Service unavailable' });
    }
  };
}

export function jsonObject(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
    throw new HttpError(415, 'Expected JSON');
  }
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    throw new HttpError(400, 'Invalid request body');
  }
  return req.body;
}

export function rejectUnknown(input, keys) {
  if (Object.keys(input).some(key => !keys.includes(key))) throw new HttpError(400, 'Invalid request fields');
}

export function pagination(query = {}) {
  const { limit = '50', after = '' } = query;
  if (typeof limit !== 'string' || !/^[1-9][0-9]{0,2}$/.test(limit)
      || Number(limit) > 100 || typeof after !== 'string' || after.length > 100) {
    throw new HttpError(400, 'Invalid pagination');
  }
  return { limit: Number(limit), after };
}
