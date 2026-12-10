import { requireAdmin, uuid } from './auth.mjs';
import { HttpError, jsonObject, pagination, rejectUnknown } from './http.mjs';

const photoPattern = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
const text = (value, max) => typeof value === 'string' && value.length > 0 && value.length <= max;
const isUuid = value => typeof value === 'string' && uuid.test(value);
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const isoDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const invalid = () => new HttpError(400, 'Invalid document data');

export const documentResources = ['profiles', 'preferences', 'identity', 'coaching', 'audit'];

export async function documentRoute(db, account, resource, req) {
  if (resource === 'profiles') {
    if (req.method === 'GET') {
      rejectUnknown(req.query || {}, ['uid']);
      const target = req.query?.uid ?? account.uid;
      if (!isUuid(target)) throw invalid();
      if (target !== account.uid) requireAdmin(account);
      const { rows: [row] } = await db.query('SELECT pakkom_v25.read_profile($1,$2) AS profile', [account.uid, target]);
      return { item: row.profile };
    }
    if (account.role !== 'student') throw new HttpError(403, 'Access denied');
    const input = jsonObject(req);
    rejectUnknown(input, ['photo']);
    if (input.photo !== null && (!text(input.photo, 120000) || !photoPattern.test(input.photo))) throw invalid();
    await db.query('SELECT pakkom_v25.save_profile($1,$2)', [account.uid, input.photo]);
    return { saved: true };
  }
  if (resource === 'preferences') {
    if (account.role !== 'student') throw new HttpError(403, 'Access denied');
    if (req.method === 'GET') {
      const { rows: [row] } = await db.query(`
        SELECT p.theme, p.title, ARRAY(SELECT a.id FROM pakkom_v25.awards a
          WHERE a.id = ANY(p.seen) AND a.nis = p.nis AND a.published_at IS NOT NULL) AS seen
        FROM pakkom_v25.achievement_preferences p WHERE p.nis = $1
      `, [account.nis]);
      return { item: row || null };
    }
    const input = jsonObject(req);
    rejectUnknown(input, ['theme', 'title', 'seen']);
    if (!text(input.theme, 32) || typeof (input.title ?? '') !== 'string' || (input.title ?? '').length > 32
        || !Array.isArray(input.seen) || input.seen.length > 1000 || !input.seen.every(isUuid)) throw invalid();
    await db.query('SELECT pakkom_v25.save_preference($1,$2,$3,$4)',
      [account.uid, input.theme, input.title ?? '', input.seen]);
    return { saved: true };
  }

  requireAdmin(account);
  if (resource === 'identity' && req.method === 'GET') {
    const { rows: [row] } = await db.query('SELECT details FROM pakkom_v25.document_identity WHERE id = $1', [account.uid]);
    return { item: row?.details || null };
  }
  if (resource === 'coaching' && req.method === 'GET') {
    const { limit, after } = pagination(req.query);
    const nis = req.query?.nis;
    if (!text(nis, 64)) throw invalid();
    const { rows } = await db.query(`
      SELECT id::text, nis, day::text AS date, note, author AS actor, state
      FROM pakkom_v25.coaching_notes WHERE nis = $1 AND id::text > $2 ORDER BY id LIMIT $3
    `, [nis, after, limit + 1]);
    const items = rows.slice(0, limit);
    return { items, next: rows.length > limit ? items.at(-1).id : null };
  }
  if (resource === 'audit') {
    const { rows } = await db.query(`
      SELECT id::text, actor, action, target, created_at AS at
      FROM pakkom_v25.audit_log ORDER BY id DESC LIMIT 100
    `);
    return { items: rows };
  }

  const input = jsonObject(req);
  let action = resource;
  let target = account.uid;
  let details = input;
  if (resource === 'coaching') {
    rejectUnknown(input, ['nis', 'date', 'note', 'state']);
    if (!text(input.nis, 64) || !isoDay(input.date) || !text(input.note, 2000)
        || !['Perlu tindak lanjut', 'Dalam pemantauan', 'Selesai'].includes(input.state)) throw invalid();
    target = input.nis;
  }
  if (resource === 'reports') {
    rejectUnknown(input, ['nis', 'document']);
    if (!text(input.nis, 64) || (req.method !== 'DELETE' && !object(input.document))) throw invalid();
    target = input.nis;
    details = input.document || {};
    action = req.method === 'DELETE' ? 'report.withdraw' : 'report.publish';
  }
  if (resource === 'awards') {
    rejectUnknown(input, ['id', 'rows', 'ids', 'status', 'documentDate', 'identity', 'publishedDate', 'serial']);
    if (req.method === 'POST') {
      if (!Array.isArray(input.rows) || !input.rows.length || input.rows.length > 100
          || input.rows.some(row => !object(row) || !text(row.number, 200)
            || !text(row.nis, 64) || !text(row.kind, 32))) throw invalid();
      details = input.rows;
      action = 'award.drafts';
    } else if (req.method === 'DELETE') {
      if (!Array.isArray(input.ids) || !input.ids.length || input.ids.length > 100 || !input.ids.every(isUuid)) throw invalid();
      details = input.ids;
      action = 'award.delete';
    } else {
      if (!isUuid(input.id) || !['published', 'withdrawn'].includes(input.status)) throw invalid();
      if (input.status === 'published' && (!isoDay(input.documentDate) || !object(input.identity))) throw invalid();
      action = input.status === 'published' ? 'award.publish' : 'award.withdraw';
      target = input.id;
      details = input.status === 'published' ? { documentDate: input.documentDate, identity: input.identity, publishedDate: input.publishedDate, serial: input.serial } : {};
    }
  }
  const payload = JSON.stringify(details);
  if (payload.length > 1000000) throw invalid();
  await db.query('SELECT pakkom_v25.save_document($1,$2,$3,$4)', [account.uid, action, target, payload]);
  return { saved: true };
}
