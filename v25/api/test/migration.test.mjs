import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPlan } from '../../migration/plan.mjs';
import { importPlan, inventory, reconcile } from '../../migration/import.mjs';
import { synthetic } from '../../migration/synthetic.mjs';
import { localDatabase } from '../../migration/run.mjs';

test('migration inventories invalid rows without hiding blocked identities or attachments', async () => {
  const plan = createPlan(synthetic({ invalid: true }));
  const counts = inventory(plan);
  assert.equal(Object.values(counts).reduce((sum, col) => sum + col.blocked, 0), 6);
  await assert.rejects(importPlan(null, plan), /unresolved-source-records/);
});

test('migration into disposable PostgreSQL resumes, reconciles contents, and detects drift', async t => {
  const db = await localDatabase();
  t.after(() => db.close());
  const plan = createPlan(synthetic());
  let batches = 0;
  await assert.rejects(importPlan(db, plan, { batchSize: 25, onBatch() {
    if (++batches === 4) throw new Error('interrupted');
  } }), /interrupted/);
  assert.equal((await db.query('SELECT count(*)::integer AS n FROM pakkom_migration.ledger')).rows[0].n, 100);
  await importPlan(db, plan);
  const report = await reconcile(db, plan);
  assert.deepEqual(report.discrepancies, []);
  assert.equal(report.ready, true);
  assert.equal(report.tables.students.verified, 36);
  assert.equal(report.tables.academic_records.verified, 180);
  assert.equal(report.tables.attendance.verified, 108);
  assert.equal(report.tables.published_reports.verified, 2);
  await importPlan(db, plan);
  assert.deepEqual(await reconcile(db, plan), report);
  const { rows: [grades] } = await db.query(`SELECT count(*)::integer AS n, avg(score)::integer AS average
    FROM pakkom_v25.academic_records WHERE nis='1001' AND semester=1`);
  assert.deepEqual(grades, { n: 1, average: 0 });
  assert.equal((await db.query('SELECT count(*)::integer AS active FROM pakkom_v25.accounts WHERE active')).rows[0].active, 0);
  await db.query("UPDATE pakkom_v25.attendance SET status='Alpa' WHERE nis='1001' AND day='2026-08-12'");
  assert.equal((await reconcile(db, plan)).discrepancies[0].code, 'checksum-mismatch');
  await assert.rejects(importPlan(db, { ...plan, digest: 'different' }), /source-manifest-changed/);
  t.diagnostic(JSON.stringify(report));
});

test('failed source batch rolls back all writes and ledger rows', async t => {
  const db = await localDatabase();
  t.after(() => db.close());
  const input = synthetic();
  input.data.classRoster[1].data.name = 'x';
  const plan = createPlan(input);
  plan.records[1].rows.at(-1).row.class_id = 'missing-class';
  await assert.rejects(importPlan(db, plan, { batchSize: 25 }), { code: '23503' });
  const { rows: [count] } = await db.query(`SELECT (SELECT count(*)::int FROM pakkom_v25.students) AS students,
    (SELECT count(*)::int FROM pakkom_migration.ledger) AS ledger`);
  assert.deepEqual(count, { students: 0, ledger: 0 });
});

test('read-only Firestore export discovers subcollections, pages documents and preserves timestamp metadata', async () => {
  const { exportFirestore } = await import('../../migration/export.mjs');
  const readTime = '2026-08-14T01:00:00Z';
  const root = '/v1/projects/fixture-only/databases/(default)/documents';
  const calls = [];
  const result = await exportFirestore({ project: 'fixture-only', source: 'fixture', token: 'test-token', readTime,
    fetcher: async (url, options) => {
      calls.push(url.href);
      assert.equal(url.hostname, 'firestore.googleapis.com');
      assert.equal(options.redirect, 'error');
      if (options.method === 'POST') {
        assert.equal(JSON.parse(options.body).readTime, readTime);
        return Response.json({ collectionIds: url.pathname === root + ':listCollectionIds' ? ['extras']
          : url.pathname === root + '/extras/001:listCollectionIds' ? ['child'] : [] });
      }
      assert.equal(url.searchParams.get('readTime'), readTime);
      if (url.pathname === root + '/extras' && !url.searchParams.has('pageToken')) {
        return Response.json({ documents: [{
          name: root + '/extras/001', updateTime: readTime, createTime: readTime,
          fields: { count: { integerValue: '5' }, reference: { referenceValue: 'legacy-ref' } }
        }], nextPageToken: 'page-2' });
      }
      if (url.pathname === root + '/extras/001/child') {
        return Response.json({ documents: [{
          name: root + '/extras/001/child/nested', updateTime: readTime,
          fields: { created: { timestampValue: readTime } }
        }] });
      }
      return Response.json({});
    } });
  assert.equal(result.data.extras[0].data.count, 5);
  assert.deepEqual(result.data.extras[0].data.reference, { referenceValue: 'legacy-ref' });
  assert.equal(result.data['extras/001/child'][0].data.created, readTime);
  assert.equal(result.metadata['extras/001'].createdAt, readTime);
  assert.ok(calls.some(url => url.includes('pageToken=page-2')));
});

test('identical attendance duplicates are traceable and inventory omits pupil IDs and values', async () => {
  const { aggregateExport } = await import('../../migration/inventory.mjs');
  const input = synthetic();
  const original = input.data.attendance[0];
  input.data.attendance.push({ id: 'zz-identical', data: { ...original.data } });
  input.data['users/fixture-private-uid/child'] = [{
    id: 'private-id', data: { note: 'Private synthetic name', nis: 'not-on-roster' }
  }];
  const plan = createPlan(input);
  const duplicate = plan.records.find(record => record.id === 'zz-identical');
  assert.equal(duplicate.status, 'mapped');
  assert.equal(duplicate.rows.length, 0);
  assert.equal(duplicate.reused.find(item => item.table === 'attendance').row.nis, original.data.nis);
  const aggregate = aggregateExport(input);
  const serialized = JSON.stringify(aggregate);
  for (const marker of ['fixture-private-uid', 'private-id', 'Private synthetic name', 'not-on-roster']) {
    assert.ok(!serialized.includes(marker));
  }
  assert.equal(Object.entries(aggregate.scopes).find(([path]) => path.startsWith('users/other-'))[1].missingReferences, 1);
});
