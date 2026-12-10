import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';

const root = new URL('../../../', import.meta.url);
const output = new URL('../public/', import.meta.url);
await import('../frontend/build.mjs');

function extract(source, first, last) {
  const start = source.indexOf(first);
  const end = source.indexOf(last, start);
  assert.ok(start >= 0 && end > start, first);
  return source.slice(start, end);
}
function context(source) {
  const fixture = vm.createContext({ actualNow: '', schoolDays: new Map(), attendanceIndex: new WeakMap() });
  vm.runInContext(`
    const NativeDate = Date;
    Date = class extends NativeDate {
      constructor(...args) { super(...(args.length ? args : [actualNow])); }
    };
  `, fixture);
  vm.runInContext(extract(source, 'function today()', 'function isAdmin()') +
    extract(source, 'function rowAvg(', 'function latestRecord(') +
    extract(source, 'function attendancePriority(', 'function attendanceRowsForMonth(') +
    extract(source, 'function stamp(', 'function stopLive(') +
    extract(source, 'const INDONESIA_NATIONAL_HOLIDAYS_2026=', 'function helperDayState('), fixture);
  return fixture;
}
const baseline = context(await readFile(new URL('app.js', root), 'utf8'));
const candidate = context(await readFile(new URL('app.js', output), 'utf8'));
const normal = result => JSON.parse(JSON.stringify(result));

test('identical V23 and RC1 attendance math on canonical and historical correction fixtures', () => {
  const rows = [
    { id: '1', nis: '001', date: '2026-12-31', status: 'Hadir', source: 'Upload' },
    { id: '2', nis: '001', date: '2026-12-31', status: 'Izin', source: 'Pengajuan' },
    { id: '3', nis: '001', date: '2027-01-04', status: 'Hadir', source: 'Manual' },
    { id: '4', nis: '001', date: '2027-01-05', status: 'Alpa', source: 'Manual' }
  ];
  const old = normal(baseline.attendanceStats(rows));
  assert.deepEqual(normal(candidate.attendanceStats(rows)), old);
  assert.equal(old.total, 3);
  assert.equal(old.alpa, 1);
  assert.equal(old.percentage, 33);
  assert.equal(candidate.attendanceStats([]).total, 0);
  assert.equal(candidate.attendanceStats([]).alpa, 0);
});

test('Jakarta rollover across month/year and school calendar defaults follow baseline', () => {
  for (const fixture of [baseline, candidate]) {
    for (const [instant, day] of [
      ['2026-12-31T16:59:59.900Z', '2026-12-31'], ['2026-12-31T17:00:00.000Z', '2027-01-01'],
      ['2026-08-31T16:59:59.900Z', '2026-08-31'], ['2026-08-31T17:00:00.000Z', '2026-09-01']
    ]) {
      fixture.actualNow = instant;
      assert.equal(fixture.today(), day);
    }
    assert.equal(fixture.calendarStatus('2026-08-17').kind, 'national');
    assert.equal(fixture.calendarStatus('2026-12-24').kind, 'leave');
    fixture.schoolDays.set('_settings', { days: [4], cuti: false });
    assert.equal(fixture.calendarStatus('2026-12-24').kind, 'active');
    fixture.schoolDays.set('2026-12-24', { kind: 'holiday' });
    assert.equal(fixture.calendarStatus('2026-12-24').kind, 'holiday');
  }
});

test('RC1 academic average preserves zero and corrects V23 blank coercion', () => {
  assert.equal(candidate.rowAvg({ scores: { ipa: 0, ips: 88 } }), baseline.rowAvg({ scores: { ipa: 0, ips: 88 } }));
  const fixture = { scores: { ipa: 88, ips: '', bahasa: null } };
  assert.equal(baseline.rowAvg(fixture), 88 / 3);
  assert.equal(candidate.rowAvg(fixture), 88);
  assert.equal(candidate.rowAvg({ scores: { ipa: null } }), null);
});

test('all awards preserve V23 ranking on the same academic and recorded-day fixture', async () => {
  function engine(source, fixture) {
    return vm.runInContext(extract(source, 'const AwardEngine=', 'const awardKinds=') + '\nAwardEngine;', fixture);
  }
  const old = engine(await readFile(new URL('awards.js', root), 'utf8'), baseline);
  const current = engine(await readFile(new URL('awards.js', output), 'utf8'), candidate);
  const roster = [{ nis: '01', name: 'A' }, { nis: '02', name: 'B' }];
  const rows = [
    { nis: '01', semester: 1, scores: { ipa: 85, ips: 87 } },
    { nis: '01', semester: 2, scores: { ipa: 87, ips: 89 } },
    { nis: '02', semester: 1, scores: { ipa: 80, ips: 87 } },
    { nis: '02', semester: 2, scores: { ipa: 90, ips: 92 } }
  ];
  const attendance = [
    { nis: '01', date: '2026-08-13', status: 'Hadir' },
    { nis: '01', date: '2026-08-14', status: 'Hadir' },
    { nis: '02', date: '2026-08-13', status: 'Hadir' },
    { nis: '01', date: '2026-08-12', status: 'Alpa' },
    { nis: '02', date: '2026-08-12', status: 'Hadir' }
  ];
  const rank = (engine, kind) => normal(engine.rank(roster, rows, attendance, kind, 1, 2,
    '2026-08-13', '2026-08-14', 'ipa', '2026-08-12', '2026-08-12'));
  for (const kind of ['academic', 'improvement', 'subject', 'subjectImprovement',
    'consistency', 'perfect', 'attendanceImprovement', 'manual']) {
    assert.deepEqual(rank(current, kind), rank(old, kind), kind);
  }
  assert.deepEqual(rank(current, 'perfect').map(row => row.nis), ['01']);
  assert.deepEqual(rank(current, 'attendanceImprovement').map(row => row.nis), ['01']);
});

test('custom attendance crosses the year boundary and leaves uncaptured days out of the denominator', async () => {
  const source = await readFile(new URL('app.js', output), 'utf8');
  const fixture = context(source);
  fixture.actualNow = '2027-01-10T10:00:00Z';
  fixture.attendance = [{ nis: '01', date: '2026-12-30', status: 'Hadir' },
    { nis: '01', date: '2027-01-04', status: 'Izin' }, { nis: '01', date: '2027-01-05', status: 'Alpa' },
    { nis: '01', date: '2027-01-06', status: 'Hadir' }];
  const fields = {
    recapMode: { value: 'custom' }, recapStartDate: { value: '2026-12-30' },
    recapEndDate: { value: '2027-01-05' }, recapPeriodLabel: {}, recapBody: {}
  };
  fixture.$ = name => fields[name];
  fixture.esc = value => value;
  fixture.activeRoster = () => [{ nis: '01', name: 'Synthetic' }];
  vm.runInContext(extract(source, 'function recapPeriod()', '/* ATTENDANCE IMPORT */') + '\nrenderRecap();', fixture);
  assert.match(fields.recapBody.innerHTML, /<td>1<\/td><td>0<\/td><td>1<\/td><td>1<\/td>\s*<td>3<\/td><td>33%<\/td>/);
  fields.recapEndDate.value = '2026-12-29';
  fixture.renderRecap();
  assert.match(fields.recapBody.innerHTML, /Periode belum lengkap/);
});

test('EWS thresholds cover raised Alpa priority, last average, grade drops, and blank scores', async () => {
  const source = await readFile(new URL('app.js', output), 'utf8');
  const fixture = context(source);
  fixture.actualNow = '2027-01-01T16:50:00Z';
  fixture.attendance = [];
  fixture.records = [];
  fixture.activeRoster = () => [{ nis: '01', name: 'Synthetic' }];
  fixture.esc = value => value;
  fixture.fmt = value => Number(value).toFixed(1);
  fixture.$ = () => ({ classList: { toggle() {} } });
  const run = vm.runInContext(extract(source, 'let attentionIssues=', '$("showAllAttentionBtn").addEventListener') +
    '\n(() => { renderAttentionList(); return attentionIssues; })', fixture);
  const get = () => normal(run())[0];
  const attendance = (count, status) => Array.from({ length: count }, (_, index) => ({
    nis: '01', date: '2026-12-' + String(12 + index), status
  }));
  fixture.attendance = attendance(2, 'Alpa');
  assert.equal(get(), undefined);
  fixture.attendance = attendance(3, 'Alpa');
  assert.equal(get().level, 1);
  fixture.attendance = attendance(5, 'Alpa');
  assert.equal(get().level, 2);
  fixture.attendance = attendance(5, 'Izin');
  assert.match(get().reasons.map(reason => reason.text).join(), /Izin\/Sakit 5/);
  fixture.attendance = [];
  fixture.records = [{ nis: '01', semester: 1, scores: { ipa: 74, ips: 75 } }, { nis: '01', semester: 2, scores: { ipa: 70, ips: null } }];
  assert.equal(get(), undefined);
  fixture.records[1].scores = { ipa: 69, ips: null };
  assert.equal(get().reasons.length, 2);
  fixture.records[1].scores = { ipa: 64, ips: null };
  assert.match(get().reasons.at(-1).text, /1 mapel turun/);
});
