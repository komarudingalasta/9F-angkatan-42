import { createHash } from 'node:crypto';

export const collections = ['users', 'classRoster', 'subjects', 'records', 'studentSummaries',
  'attendance', 'schoolDays', 'leaveRequests', 'coaching', 'studentPhotos', 'awards',
  'publishedReports', 'studentCelebrations', 'auditLog'];
export const keys = {
  classes: ['id'], students: ['nis'], accounts: ['auth_id'], login_identities: ['nis'],
  subjects: ['id'], academic_records: ['nis', 'semester', 'subject_id'], student_summaries: ['nis', 'semester'],
  school_days: ['day'], application_settings: ['key'], leave_requests: ['id'], attendance: ['nis', 'day'],
  coaching_notes: ['id'], student_profiles: ['nis'], document_identity: ['id'], awards: ['id'],
  published_reports: ['nis'], achievement_preferences: ['nis']
};
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  }
  return value;
}
export function checksum(value) {
  return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
}
function stableId(reference) {
  const hex = checksum(reference);
  return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-5' + hex.slice(13, 16)
    + '-8' + hex.slice(17, 20) + '-' + hex.slice(20, 32);
}
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const string = value => typeof value === 'string' ? value.trim() : '';
const image = value => /^data:image\/jpeg;base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)
  && value.length >= 30 && Buffer.from(value.split(',')[1], 'base64').subarray(0, 3).equals(Buffer.from([255, 216, 255]));
const iso = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
function requireValue(ok, code) {
  if (!ok) throw new Error(code);
}
function timestamp(value) {
  const input = typeof value === 'object' && value ? value.seconds ?? value._seconds : value;
  const instant = typeof input === 'number' && Math.abs(input) < 1e12 ? input * 1000 : input;
  return instant != null && Number.isFinite(new Date(instant).getTime()) ? new Date(instant).toISOString() : null;
}

export function createPlan({ data, identities = {}, attachments = {}, metadata = {}, readTime = null, source }) {
  requireValue(typeof source === 'string' && /^[\w.-]{1,100}$/.test(source), 'invalid-source');
  requireValue(data && typeof data === 'object', 'invalid-export');
  for (const name of collections) requireValue(Array.isArray(data[name]), 'missing-collection:' + name);
  const seen = new Set();
  const awarded = new Map();
  const accounts = new Map();
  const students = new Map();
  const subjects = new Set();
  const leave = new Map();
  const plan = [];
  const destinations = new Map();

  function save(outcome, table, row) {
    const { rows, reused } = outcome;
    const id = JSON.stringify(keys[table].map(key => row[key]));
    const key = table + id;
    const prior = destinations.get(key) ?? rows.find(item => item.key === key);
    if (prior) {
      requireValue(checksum(prior.row) === checksum(row), 'conflicting-destination');
      if (!reused.some(item => item.key === key)) reused.push(prior);
      return;
    }
    rows.push({ table, row, key });
  }
  function student(outcome, entry, id, fallbackClass) {
    const nis = string(String(entry.nis ?? id ?? ''));
    const classId = string(entry.kelas || entry.classId || fallbackClass);
    const name = string(entry.name || entry.nama);
    requireValue(nis && classId && name, 'incomplete-roster');
    const current = students.get(nis);
    if (current) {
      requireValue(current.class_id === classId, 'conflicting-class');
      return current;
    }
    save(outcome, 'classes', { id: classId, name: classId });
    const person = { nis, name, class_id: classId };
    save(outcome, 'students', person);
    return person;
  }

  const order = ['classRoster', 'users', 'subjects', 'schoolDays', 'records', 'studentSummaries',
    'leaveRequests', 'attendance', 'coaching', 'studentPhotos', 'awards', 'publishedReports',
    'studentCelebrations', 'auditLog'];
  for (const collection of [...order, ...Object.keys(data).filter(key => !collections.includes(key)).sort()]) {
    requireValue(Array.isArray(data[collection]), 'invalid-collection');
    for (const doc of [...data[collection]].sort((a, b) => String(a?.id).localeCompare(String(b?.id), 'en'))) {
      requireValue(typeof doc?.id === 'string' && doc.id && doc.data && typeof doc.data === 'object'
        && !Array.isArray(doc.data), 'invalid-document-envelope');
      const { id, data: d } = doc;
      const ref = collection + '/' + id;
      const rows = [];
      const outcome = { collection, id, digest: checksum([d, Object.hasOwn(metadata, ref) ? metadata[ref] : null]), status: 'mapped', rows, reused: [],
        legacy: { data: d, metadata: Object.hasOwn(metadata, ref) ? metadata[ref] : null } };
      const nis = String(d.nis ?? id);
      try {
        requireValue(!seen.has(ref), 'duplicate-source-id');
        seen.add(ref);
        switch (collection) {
          case 'classRoster': {
            const person = student(outcome, d, id);
            students.set(person.nis, person);
            break;
          }
          case 'users': {
            requireValue(!Object.keys(d).some(key => /password|token|secret/i.test(key) && typeof d[key] === 'string'), 'credential-field');
            requireValue(['admin', 'student'].includes(d.role), 'invalid-role');
            const person = d.role === 'student' ? students.get(nis) || student(outcome, d, nis) : null;
            const identity = Object.hasOwn(identities, id) ? identities[id] : null;
            requireValue(uuid.test(identity?.uuid || '') && identity.approved === true, 'identity-unmapped');
            save(outcome, 'accounts', { auth_id: identity.uuid, legacy_firebase_uid: id, role: d.role,
              nis: person?.nis ?? null, active: false });
            if (person && identity.verified === true && typeof identity.email === 'string') {
              requireValue(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identity.email) && timestamp(identity.verifiedAt), 'invalid-verified-address');
              save(outcome, 'login_identities', { nis, verified_email: identity.email.toLowerCase(),
                verified_at: timestamp(identity.verifiedAt) });
            }
            if (d.documentIdentity && typeof d.documentIdentity === 'object') {
              save(outcome, 'document_identity', { id: identity.uuid, details: d.documentIdentity });
            }
            if (person) students.set(nis, person);
            accounts.set(id, { uid: identity.uuid, nis: person?.nis });
            break;
          }
          case 'subjects':
            save(outcome, 'subjects', { id, name: string(d.name || d.label || id) });
            subjects.add(id);
            break;
          case 'schoolDays': {
            if (id === '_settings') {
              requireValue(Array.isArray(d.days) && d.days.length && d.days.every(day => Number.isInteger(day) && day >= 0 && day <= 6), 'invalid-school-week');
              save(outcome, 'application_settings', { key: 'school_calendar', value: { days: [...new Set(d.days)], cuti: d.cuti !== false } });
              break;
            }
            requireValue(iso(id) && ['active', 'leave', 'holiday'].includes(d.kind), 'invalid-school-day');
            save(outcome, 'school_days', { day: id, kind: d.kind, note: string(d.name || d.note) });
            break;
          }
          case 'records':
          case 'studentSummaries': {
            requireValue(students.has(nis), 'missing-student');
            const semester = Number(String(d.semester ?? '').match(/^(?:semester\s*)?([1-6])$/i)?.[1]);
            requireValue(Number.isInteger(semester), 'invalid-semester');
            if (collection === 'studentSummaries') {
              requireValue(Number.isInteger(d.rank) && Number.isInteger(d.classSize) && d.rank > 0 && d.rank <= d.classSize, 'invalid-summary');
              save(outcome, 'student_summaries', { nis, semester, position: d.rank, cohort_size: d.classSize });
              break;
            }
            requireValue(d.scores && typeof d.scores === 'object' && !Array.isArray(d.scores), 'invalid-scores');
            for (const [subject, raw] of Object.entries(d.scores).sort()) {
              if (raw == null || (typeof raw === 'string' && !raw.trim())) continue;
              const score = Number(raw);
              requireValue(['number', 'string'].includes(typeof raw) && Number.isFinite(score) && score >= 0 && score <= 100, 'invalid-score');
              if (!subjects.has(subject)) save(outcome, 'subjects', { id: subject, name: subject });
              save(outcome, 'academic_records', { nis, semester, subject_id: subject, score });
            }
            break;
          }
          case 'leaveRequests': {
            requireValue(students.has(nis), 'missing-student');
            const end = d.endDate || d.startDate;
            const days = (Date.parse(end) - Date.parse(d.startDate)) / 86400000;
            const evidence = (Object.hasOwn(attachments, id) && attachments[id]) || d.evidence || '';
            const excluded = Array.isArray(d.excludedDates) ? [...new Set(d.excludedDates)].sort() : [];
            requireValue(iso(d.startDate) && iso(end) && days >= 0 && days <= 31
              && excluded.every(day => iso(day) && day >= d.startDate && day <= end), 'invalid-leave-dates');
            requireValue(['Izin', 'Sakit'].includes(d.type) && ['Menunggu', 'Disetujui', 'Ditolak'].includes(d.status), 'invalid-leave-status');
            requireValue(typeof evidence === 'string' && evidence.length <= 400000 && image(evidence), 'missing-or-invalid-evidence');
            const row = { id: stableId([source, ref]), nis, start_day: d.startDate, end_day: end,
              kind: d.type, status: d.status, note: string(d.note), evidence, excluded_days: excluded };
            const created = timestamp(d.createdAt);
            if (created) row.created_at = created;
            save(outcome, 'leave_requests', row);
            leave.set(id, row);
            break;
          }
          case 'attendance': {
            const person = students.get(nis);
            requireValue(person, 'missing-student');
            requireValue(iso(d.date), 'invalid-date');
            requireValue(['Hadir', 'Izin', 'Sakit', 'Alpa'].includes(d.status), 'invalid-attendance-status');
            const operation = ({ Manual: 'Manual', Upload: 'Impor', Impor: 'Impor',
              'Petugas Siswa': 'Petugas Siswa', Pengajuan: 'Pengajuan' })[d.source];
            requireValue(typeof operation === 'string', 'unmapped-attendance-source');
            const request = leave.get(d.leaveRequestId);
            if (operation === 'Pengajuan') requireValue(request?.nis === nis && request.status === 'Disetujui'
              && request.kind === d.status && d.date >= request.start_day && d.date <= request.end_day
              && !request.excluded_days.includes(d.date), 'invalid-leave-reference');
            const classId = string(d.kelas) || person.class_id;
            save(outcome, 'classes', { id: classId, name: classId });
            const row = { nis, day: d.date, class_id: classId, status: d.status, source: operation,
              locked: operation === 'Manual' || operation === 'Pengajuan', leave_id: operation === 'Pengajuan' ? request.id : null,
              note: string(d.note) };
            const updated = timestamp(d.updatedAt);
            if (updated) row.updated_at = updated;
            save(outcome, 'attendance', row);
            break;
          }
          case 'coaching': {
            const actor = accounts.get(d.actor);
            requireValue(students.has(nis) && actor && iso(d.date) && string(d.note), 'invalid-coaching-reference');
            requireValue(['Perlu tindak lanjut', 'Dalam pemantauan', 'Selesai'].includes(d.state), 'invalid-coaching-state');
            save(outcome, 'coaching_notes', { id: stableId([source, ref]), nis, day: d.date, note: d.note, author: actor.uid, state: d.state });
            break;
          }
          case 'studentPhotos': {
            const owner = accounts.get(id);
            requireValue(owner?.nis && typeof d.photo === 'string' && d.photo.length <= 120000 && image(d.photo), 'missing-photo-identity-or-invalid-photo');
            save(outcome, 'student_profiles', { nis: owner.nis, photo: d.photo });
            break;
          }
          case 'awards':
          case 'publishedReports': {
            requireValue(students.has(nis), 'missing-student');
            requireValue(['draft', 'published', 'withdrawn', 'unpublished'].includes(d.status), 'invalid-publication-status');
            const published_at = d.status === 'published' ? timestamp(d.publishedAt || d.publishedDate || d.documentDate) : null;
            requireValue(d.status !== 'published' || published_at, 'missing-publication-date');
            if (collection === 'awards') {
              requireValue(string(d.kind), 'missing-award-kind');
              const award = stableId([source, ref]);
              save(outcome, 'awards', { id: award, nis, kind: d.kind, snapshot: d, published_at, document_number: string(d.number) || id });
              awarded.set(id, { id: award, nis });
            } else {
              save(outcome, 'published_reports', { nis, snapshot: d, published_at });
            }
            break;
          }
          case 'studentCelebrations': {
            const owner = accounts.get(id);
            requireValue(owner?.nis && Array.isArray(d.seen || []), 'missing-preference-identity');
            const notices = (d.seen || []).map(id => awarded.get(id));
            requireValue(notices.every(notice => notice?.nis === owner.nis), 'invalid-award-reference');
            save(outcome, 'achievement_preferences', { nis: owner.nis, theme: string(d.theme) || 'ocean',
              title: string(d.title), seen: [...new Set(notices.map(notice => notice.id))].sort() });
            break;
          }
          default:
            outcome.status = 'archived';
            outcome.reason = collection === 'auditLog' ? 'legacy-audit-payload' : 'legacy-metadata';
        }
        for (const item of rows) destinations.set(item.key, item);
      } catch (error) {
        rows.length = 0;
        outcome.reused.length = 0;
        outcome.status = 'blocked';
        outcome.reason = error.message;
        if (error.message === 'credential-field') delete outcome.legacy;
      }
      plan.push(outcome);
    }
  }
  return { source, digest: checksum([source, data, identities, attachments, metadata, readTime]), records: plan };
}
