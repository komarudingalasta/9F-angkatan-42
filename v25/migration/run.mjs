import { readFile, readdir, writeFile } from 'node:fs/promises';
import { PGlite } from '../api/node_modules/@electric-sql/pglite/dist/index.js';
import { createPlan } from './plan.mjs';
import { importPlan, inventory, reconcile } from './import.mjs';

export async function localDatabase() {
  const db = new PGlite();
  try {
    const dir = new URL('../db/', import.meta.url);
    for (const file of (await readdir(dir)).filter(file => file.endsWith('.sql')).sort()) {
      await db.exec(await readFile(new URL(file, dir), 'utf8'));
    }
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file:').href) {
  const [, , mode, input, output, identityFile, attachmentFile] = process.argv;
  if (!['plan', 'rehearse'].includes(mode) || !input || !output) {
    throw new Error('Usage: node run.mjs plan|rehearse export.json report.json [identities.json] [attachments.json]');
  }
  const read = async path => JSON.parse(await readFile(path, 'utf8'));
  const bundle = await read(input);
  if (identityFile) bundle.identities = await read(identityFile);
  if (attachmentFile) bundle.attachments = await read(attachmentFile);
  const plan = createPlan(bundle);
  let report = { source: plan.source, digest: plan.digest, collections: inventory(plan) };
  if (mode === 'rehearse') {
    const db = await localDatabase();
    try {
      await importPlan(db, plan);
      report = await reconcile(db, plan);
    } finally {
      await db.close();
    }
  }
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
  if (report.ready === false || Object.values(report.collections).some(count => count.blocked)) process.exitCode = 2;
}
