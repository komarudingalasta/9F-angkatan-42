import { createHash } from 'node:crypto';
import { exportFirestore } from './export.mjs';
import { collections } from './plan.mjs';

const signature = value => createHash('sha256').update(value).digest('hex').slice(0, 12);
const fieldType = value => value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;

export function aggregateExport(bundle) {
  const buckets = new Map();
  const rosterIds = new Set((bundle.data.classRoster || [])
    .map(doc => String(doc.data?.nis ?? doc.id)));
  const accountIds = new Set((bundle.data.users || []).map(doc => doc.id));
  const leaveIds = new Set((bundle.data.leaveRequests || []).map(doc => doc.id));
  for (const [path, documents] of Object.entries(bundle.data)) {
    // A Firestore path alternates collection IDs and document IDs. Omit the latter entirely.
    const collectionPath = path.split('/').filter((_, index) => index % 2 === 0);
    const label = collectionPath.map((name, index) => index === 0 && collections.includes(name)
      ? name : 'other-' + signature(name)).join('/');
    if (!buckets.has(label)) buckets.set(label, { documents: 0, instances: 0, fieldTypes: {}, missingReferences: 0, attachmentReferences: 0 });
    const row = buckets.get(label);
    row.instances++;
    row.documents += documents.length;
    for (const doc of documents) {
      const data = doc.data ?? {};
      for (const value of Object.values(data)) {
        const type = fieldType(value);
        row.fieldTypes[type] = (row.fieldTypes[type] || 0) + 1;
      }
      if (data.nis != null && collectionPath[0] !== 'classRoster' && !rosterIds.has(String(data.nis))) row.missingReferences++;
      if (collectionPath[0] === 'studentPhotos' && !accountIds.has(doc.id)) row.missingReferences++;
      if (data.leaveRequestId && !leaveIds.has(String(data.leaveRequestId))) row.missingReferences++;
      if (collectionPath[0] === 'leaveRequests' && (data.attachmentUrl || data.driveFileId || data.evidence)) row.attachmentReferences++;
    }
  }
  return { readTime: bundle.readTime, scopes: Object.fromEntries([...buckets.entries()].sort()),
    total: [...buckets.values()].reduce((count, bucket) => count + bucket.documents, 0) };
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file:').href) {
  try {
    const [, , project, readTime] = process.argv;
    if (!project || project !== process.env.PAKKOM_CONFIRMED_FIREBASE_READ_PROJECT) {
      throw new Error('read-only scope not confirmed');
    }
    const data = await exportFirestore({ project, readTime, source: 'inventory',
      token: process.env.PAKKOM_FIRESTORE_READ_TOKEN });
    console.log(JSON.stringify(aggregateExport(data)));
  } catch {
    console.error('Read-only inventory failed. Verify approved project, read time, and reader credentials.');
    process.exitCode = 1;
  }
}
