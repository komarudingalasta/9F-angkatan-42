import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { promisify } from 'node:util';
import pg from '../api/node_modules/pg/lib/index.js';
import { importPlan, reconcile } from './import.mjs';
import { createPlan } from './plan.mjs';
import { synthetic } from './synthetic.mjs';

const run = promisify(execFile);
const serverBin = resolve(process.env.PAKKOM_PG_SERVER_BIN || '/usr/lib/postgresql/18/bin');
const clientBin = resolve(process.env.PAKKOM_PG_CLIENT_BIN || serverBin);
const scratch = await mkdtemp(join(tmpdir(), 'pakkom-native-'));
const data = join(scratch, 'db');
const backup = join(scratch, 'v25.dump');
const port = 55482;
const actor = 'pakkom_rehearsal_admin';
const originalDb = 'pakkom_rehearsal_source';
const restoredDb = 'pakkom_rehearsal_restored';
const baseConfig = { host: scratch, port, user: actor, connectionTimeoutMillis: 5000 };
const clients = [];
let started = false;

function command(path, name, args) {
  return run(join(path, name), args, {
    timeout: 90000,
    env: { PATH: process.env.PATH, LANG: 'C', LC_ALL: 'C', TZ: 'UTC' }
  });
}

async function connect(database) {
  const client = new pg.Client({ ...baseConfig, database });
  clients.push(client);
  await client.connect();
  return client;
}

function adapter(client) {
  return {
    exec(sql) { return client.query(sql); },
    query(sql, bind) { return client.query(sql, bind); },
    async transaction(work) {
      await client.query('BEGIN');
      try {
        const value = await work(this);
        await client.query('COMMIT');
        return value;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
  };
}

try {
  await command(serverBin, 'initdb', ['-D', data, '-U', actor, '--auth-local=trust', '--auth-host=reject',
    '--locale=C', '--encoding=UTF8', '--no-instructions']);
  await command(serverBin, 'pg_ctl', ['-D', data, '-l', join(scratch, 'server.log'), '-w', 'start',
    '-o', '-c listen_addresses= -c unix_socket_directories=' + scratch + ' -p ' + port]);
  started = true;
  const maintenance = await connect('postgres');
  await maintenance.query('CREATE DATABASE pakkom_rehearsal_source');
  await maintenance.query('CREATE DATABASE pakkom_rehearsal_restored');
  const source = await connect(originalDb);
  const dir = new URL('../db/', import.meta.url);
  for (const migration of (await readdir(dir)).filter(name => name.endsWith('.sql')).sort()) {
    await source.query(await readFile(new URL(migration, dir), 'utf8'));
  }

  const plan = createPlan(synthetic());
  let batches = 0;
  const begun = performance.now();
  await assert.rejects(importPlan(adapter(source), plan, { batchSize: 50, onBatch() {
    if (++batches === 2) throw new Error('synthetic interruption');
  } }), /synthetic interruption/);
  await importPlan(adapter(source), plan);
  const expected = await reconcile(adapter(source), plan);
  assert.equal(expected.ready, true);
  await importPlan(adapter(source), plan);
  assert.deepEqual(await reconcile(adapter(source), plan), expected);
  const importMs = Math.round(performance.now() - begun);

  const startedBackup = performance.now();
  const connectArgs = ['-h', scratch, '-p', String(port), '-U', actor];
  await command(clientBin, 'pg_dump', [...connectArgs, '--format=custom', '--file=' + backup, originalDb]);
  const bytes = await readFile(backup);
  const checksum = createHash('sha256').update(bytes).digest('hex');
  const dumpMs = Math.round(performance.now() - startedBackup);

  const startedRestore = performance.now();
  await command(clientBin, 'pg_restore', [...connectArgs, '--exit-on-error', '--single-transaction', '-d', restoredDb, backup]);
  const restoreMs = Math.round(performance.now() - startedRestore);
  const restored = await connect(restoredDb);
  assert.deepEqual(await reconcile(adapter(restored), plan), expected);

  await restored.query('SET ROLE pakkom_v25_runtime');
  await assert.rejects(restored.query("UPDATE pakkom_v25.students SET name = 'blocked'"), { code: '42501' });
  const { rows: [acl] } = await restored.query(`SELECT current_user AS role,
    has_function_privilege(current_user, 'pakkom_v25.change_attendance(uuid,text,date,text,text)', 'EXECUTE') AS allowed`);
  assert.deepEqual(acl, { role: 'pakkom_v25_runtime', allowed: true });
  console.log(JSON.stringify({
    postgres: (await maintenance.query("SELECT current_setting('server_version') AS version")).rows[0].version,
    sourceRecords: plan.records.length, verifiedRows: Object.values(expected.tables).reduce((total, row) => total + row.verified, 0),
    reconciliationDifferences: expected.discrepancies.length, importMs, dumpMs, restoreMs, backupBytes: bytes.length,
    backupSha256: checksum, restoredRole: acl.role
  }));
} finally {
  await Promise.allSettled(clients.map(client => client.end()));
  try {
    if (started) await command(serverBin, 'pg_ctl', ['-D', data, '-w', 'stop', '-m', 'fast']);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
