import { writeFile } from 'node:fs/promises';
import { checksum, collections } from './plan.mjs';

export function decodeFirestore(value) {
  if ('nullValue' in value) return null;
  if ('integerValue' in value) {
    const number = Number(value.integerValue);
    return Number.isSafeInteger(number) ? number : { firestoreInteger: String(value.integerValue) };
  }
  if ('doubleValue' in value) {
    return typeof value.doubleValue === 'number' ? value.doubleValue : { firestoreDouble: value.doubleValue };
  }
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(decodeFirestore);
  if ('mapValue' in value) return decodeFields(value.mapValue.fields);
  for (const type of ['booleanValue', 'stringValue', 'timestampValue']) {
    if (type in value) return value[type];
  }
  // Retain typed references, bytes, coordinates and unexpected types as legacy data.
  return value;
}

function decodeFields(fields = {}) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, decodeFirestore(value)]));
}

export async function exportFirestore({ project, source, readTime, token, fetcher = fetch }) {
  if (!/^[a-z][a-z0-9-]{4,29}$/.test(project ?? '') || !source || !token
      || typeof readTime !== 'string' || !Number.isFinite(Date.parse(readTime))) {
    throw new Error('Firestore project, source label, consistent readTime, and read-only token required');
  }
  const base = new URL('https://firestore.googleapis.com/v1/projects/' + project + '/databases/(default)/documents');
  async function page(url, body) {
    const response = await fetcher(url, {
      method: body ? 'POST' : 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
      headers: { Authorization: 'Bearer ' + token, ...(body && { 'Content-Type': 'application/json' }) },
      ...(body && { body: JSON.stringify(body) })
    });
    if (!response.ok) throw new Error('Firestore export HTTP ' + response.status);
    return response.json();
  }
  async function ids(path) {
    const listed = new Set();
    let pageToken;
    do {
      const result = await page(new URL(base.href + path + ':listCollectionIds'), {
        readTime, pageSize: 100, ...(pageToken && { pageToken })
      });
      for (const id of result.collectionIds || []) listed.add(id);
      pageToken = result.nextPageToken;
    } while (pageToken);
    return listed;
  }

  const data = Object.create(null);
  const metadata = Object.create(null);
  async function visit(path, collection) {
    const key = path ? path.slice(1) + '/' + collection : collection;
    const entries = data[key] = [];
    let next;
    do {
      const url = new URL(base.href + path + '/' + encodeURIComponent(collection));
      url.searchParams.set('pageSize', '200');
      url.searchParams.set('readTime', readTime);
      url.searchParams.set('showMissing', 'true');
      if (next) url.searchParams.set('pageToken', next);
      const response = await page(url);
      for (const document of response.documents || []) {
        const id = document.name.split('/').at(-1);
        if (document.updateTime) {
          entries.push({ id, data: decodeFields(document.fields) });
          metadata[key + '/' + id] = { createdAt: document.createTime, updatedAt: document.updateTime };
        }
        const subpath = path + '/' + encodeURIComponent(collection) + '/' + encodeURIComponent(id);
        for (const child of await ids(subpath)) await visit(subpath, child);
      }
      next = response.nextPageToken;
    } while (next);
  }
  for (const name of new Set([...collections, ...await ids('')])) await visit('', name);
  return { source, readTime, data, metadata, digest: checksum([readTime, data, metadata]) };
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file:').href) {
  const [, , project, source, readTime, output] = process.argv;
  if (!output) throw new Error('Usage: node export.mjs project source-label read-time output.json');
  const result = await exportFirestore({ project, source, readTime, token: process.env.PAKKOM_FIRESTORE_READ_TOKEN });
  await writeFile(output, JSON.stringify(result) + '\n', { mode: 0o600, flag: 'wx' });
}
