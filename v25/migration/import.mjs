import { checksum, keys } from './plan.mjs';

const column = name => {
  if (!/^[a-z_]+$/.test(name)) throw new Error('invalid-column');
  return '"' + name + '"';
};
const jsonColumns = new Set(['snapshot', 'details', 'value']);
const identity = item => Object.fromEntries(keys[item.table].map(key => [key, item.row[key]]));

function trackedTargets(record) {
  const serialized = (item, reused) => ({ table: item.table, key: identity(item), checksum: checksum(item.row),
    ...(reused && { reused: true }) });
  return [
    ...record.rows.map(item => serialized(item, false)),
    ...(record.reused || []).map(item => serialized(item, true))
  ];
}

async function destination(db, item) {
  const fields = Object.keys(item.row);
  const where = keys[item.table].map((key, index) => column(key) + ' = $' + (index + 1));
  const { rows: [row] } = await db.query(
    'SELECT ' + fields.map(column).join(', ') + ' FROM pakkom_v25.' + column(item.table) + ' WHERE ' + where.join(' AND '),
    Object.values(identity(item))
  );
  if (!row) return null;
  for (const key of fields) {
    if (row[key] instanceof Date) {
      row[key] = /^\d{4}-\d{2}-\d{2}$/.test(item.row[key]) ? row[key].toISOString().slice(0, 10) : row[key].toISOString();
    }
    if (Array.isArray(row[key]) && row[key][0] instanceof Date) {
      row[key] = row[key].map(date => date.toISOString().slice(0, 10));
    }
    if (typeof item.row[key] === 'number' && typeof row[key] === 'string') row[key] = Number(row[key]);
  }
  return row;
}

async function writeRow(db, item) {
  const fields = Object.keys(item.row);
  const values = fields.map(field => jsonColumns.has(field) ? JSON.stringify(item.row[field]) : item.row[field]);
  await db.query('INSERT INTO pakkom_v25.' + column(item.table) + ' (' + fields.map(column).join(', ')
    + ') VALUES (' + fields.map((_, index) => '$' + (index + 1)).join(', ') + ') ON CONFLICT DO NOTHING', values);
  const actual = await destination(db, item);
  if (!actual || checksum(actual) !== checksum(item.row)) throw new Error('destination-conflict:' + item.table);
}

async function initialize(db) {
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS pakkom_migration;
    REVOKE ALL ON SCHEMA pakkom_migration FROM PUBLIC;
    CREATE TABLE IF NOT EXISTS pakkom_migration.manifests (
      source text PRIMARY KEY, digest text NOT NULL
    );
    CREATE TABLE IF NOT EXISTS pakkom_migration.ledger (
      source text NOT NULL REFERENCES pakkom_migration.manifests(source),
      ordinal integer NOT NULL, collection text NOT NULL, source_id text NOT NULL,
      digest text NOT NULL, result text NOT NULL, reason text,
      targets jsonb NOT NULL, legacy jsonb,
      PRIMARY KEY (source, ordinal)
    );
    REVOKE ALL ON ALL TABLES IN SCHEMA pakkom_migration FROM PUBLIC;
  `);
}

export async function importPlan(db, plan, { allowBlocked = false, batchSize = 100, onBatch } = {}) {
  if (!allowBlocked && plan.records.some(record => record.status === 'blocked')) throw new Error('unresolved-source-records');
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 250) throw new Error('invalid-batch-size');
  await initialize(db);
  await db.query('INSERT INTO pakkom_migration.manifests VALUES ($1,$2) ON CONFLICT DO NOTHING', [plan.source, plan.digest]);
  const { rows: [manifest] } = await db.query('SELECT digest FROM pakkom_migration.manifests WHERE source = $1', [plan.source]);
  if (manifest.digest !== plan.digest) throw new Error('source-manifest-changed');
  for (let start = 0; start < plan.records.length; start += batchSize) {
    const batch = plan.records.slice(start, start + batchSize);
    await db.transaction(async tx => {
      await tx.query('SELECT source FROM pakkom_migration.manifests WHERE source = $1 FOR UPDATE', [plan.source]);
      const { rows } = await tx.query('SELECT ordinal FROM pakkom_migration.ledger WHERE source = $1 AND ordinal >= $2 AND ordinal < $3',
        [plan.source, start, start + batch.length]);
      const existing = new Set(rows.map(row => row.ordinal));
      for (const [index, record] of batch.entries()) {
        const ordinal = start + index;
        if (existing.has(ordinal)) continue;
        for (const item of record.rows) await writeRow(tx, item);
        const targets = trackedTargets(record);
        await tx.query('INSERT INTO pakkom_migration.ledger VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
          [plan.source, ordinal, record.collection, record.id, record.digest, record.status, record.reason ?? null,
            JSON.stringify(targets), record.legacy === undefined ? null : JSON.stringify(record.legacy)]);
      }
    });
    await onBatch?.(start + batch.length);
  }
}

export function inventory(plan) {
  const result = {};
  for (const record of plan.records) {
    const count = result[record.collection] ??= { source: 0, mapped: 0, blocked: 0, archived: 0, reasons: {} };
    count.source++;
    count[record.status]++;
    if (record.reason) count.reasons[record.reason] = (count.reasons[record.reason] || 0) + 1;
  }
  return result;
}

export async function reconcile(db, plan) {
  const report = { source: plan.source, digest: plan.digest, collections: inventory(plan), tables: {}, discrepancies: [] };
  const { rows } = await db.query('SELECT ordinal, digest, result, targets FROM pakkom_migration.ledger WHERE source = $1 ORDER BY ordinal', [plan.source]);
  const ledger = new Map(rows.map(row => [row.ordinal, row]));
  for (const [ordinal, record] of plan.records.entries()) {
    const tracked = ledger.get(ordinal);
    const targets = trackedTargets(record);
    if (tracked?.digest !== record.digest || tracked?.result !== record.status || checksum(tracked?.targets ?? null) !== checksum(targets)) {
      report.discrepancies.push({ ordinal, code: 'ledger-mismatch' });
    }
    for (const item of record.rows) {
      const table = report.tables[item.table] ??= { expected: 0, verified: 0 };
      table.expected++;
      const found = await destination(db, item);
      if (found && checksum(found) === checksum(item.row)) table.verified++;
      else report.discrepancies.push({ ordinal, table: item.table, code: found ? 'checksum-mismatch' : 'missing-destination' });
    }
  }
  for (const [name, table] of Object.entries(report.tables)) {
    const { rows: [count] } = await db.query('SELECT count(*)::integer AS total FROM pakkom_v25.' + column(name));
    table.actual = count.total;
    if (table.actual !== table.expected) report.discrepancies.push({ table: name, code: 'unexpected-destination-count' });
  }
  if (rows.length !== plan.records.length) report.discrepancies.push({ code: 'unexpected-ledger-count' });
  report.ready = !report.discrepancies.length && Object.values(report.collections).every(count => count.blocked === 0);
  return report;
}
