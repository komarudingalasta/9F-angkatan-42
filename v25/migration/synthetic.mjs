import { collections } from './plan.mjs';

export function synthetic({ invalid = false } = {}) {
  const data = Object.fromEntries(collections.map(key => [key, []]));
  const identities = {};
  const attachments = {};
  const add = (name, id, document) => data[name].push({ id, data: document });
  const identity = index => ({ uuid: 'e0000000-0000-4000-8000-' + String(index).padStart(12, '0'),
    approved: true });
  const evidence = 'data:image/jpeg;base64,' + Buffer.from([255,216,255,224,0,16,74,70,73,70,0,1,255,217]).toString('base64');
  identities.admin = identity(0);
  add('users', 'admin', { role: 'admin', documentIdentity: { school: 'Sekolah sintetis', teacher: 'Wali sintetis' } });
  add('schoolDays', '_settings', { days: [1,2,3,4,5], cuti: true });
  add('schoolDays', '2026-08-17', { kind: 'holiday', name: 'Libur' });
  add('subjects', 'ipa', { name: 'IPA' });
  add('subjects', 'ips', { name: 'IPS' });
  for (let index = 1; index <= 36; index++) {
    const nis = String(1000 + index);
    const uid = 'fixture-' + nis;
    const person = { nis, name: 'Sintetis ' + index, kelas: index <= 18 ? '9A' : '9B' };
    identities[uid] = identity(index);
    add('users', uid, { ...person, role: 'student', active: index !== 36 });
    add('classRoster', nis, person);
    for (let semester = 1; semester <= 3; semester++) {
      add('records', nis + '-' + semester, { ...person, semester, scores: { ipa: index === 1 ? 0 : 90 - (index % 18), ips: semester === 1 ? '' : 81 } });
      add('studentSummaries', nis + '-' + semester, { nis, semester, rank: ((index - 1) % 18) + 1, classSize: 18 });
    }
    for (const date of ['2026-08-12', '2026-08-13', '2026-08-14']) {
      const special = index <= 2 && date === '2026-08-13';
      if (special) {
        const id = 'leave-' + nis;
        const type = index === 1 ? 'Sakit' : 'Izin';
        attachments[id] = evidence;
        add('leaveRequests', id, { nis, type, status: 'Disetujui', startDate: date, endDate: date,
          createdAt: date + 'T01:00:00Z' });
        add('attendance', nis + date, { ...person, date, status: type, source: 'Pengajuan', leaveRequestId: id });
      } else {
        add('attendance', nis + date, { ...person, date, status: 'Hadir', source: 'Manual' });
      }
    }
  }
  add('studentPhotos', 'fixture-1001', { photo: evidence });
  add('awards', 'award-1', { nis: '1001', kind: 'best', status: 'published', documentDate: '2026-08-14', title: 'Sintetis' });
  add('awards', 'award-2', { nis: '1002', kind: 'best', status: 'draft' });
  add('publishedReports', '1001', { nis: '1001', status: 'published', publishedAt: '2026-08-14T01:00:00Z', rows: [{ semester: 1 }] });
  add('publishedReports', '1002', { nis: '1002', status: 'draft' });
  add('studentCelebrations', 'fixture-1001', { theme: 'ocean', seen: ['award-1'] });
  add('coaching', 'note-1', { nis: '1001', actor: 'admin', date: '2026-08-14', state: 'Dalam pemantauan', note: 'Catatan sintetis' });
  add('auditLog', 'audit-1', { action: 'fixture', actor: 'admin', at: '2026-08-14T01:00:00Z' });
  if (invalid) {
    add('attendance', 'duplicate-conflict', { nis: '1001', date: '2026-08-12', status: 'Alpa', source: 'Manual' });
    add('attendance', 'invalid-day', { nis: '1001', date: '2026-02-30', status: 'Hadir', source: 'Manual' });
    add('records', 'missing-student', { nis: 'missing', semester: 1, scores: { ipa: 80 } });
    add('records', 'over-limit', { nis: '1001', semester: 4, scores: { ipa: 101 } });
    add('users', 'missing-identity', { role: 'admin' });
    add('leaveRequests', 'missing-image', { nis: '1003', type: 'Sakit', status: 'Menunggu', startDate: '2026-08-14' });
  }
  return { source: invalid ? 'fixture-invalid' : 'fixture-clean', data, identities, attachments };
}
