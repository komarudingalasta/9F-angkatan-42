(function () {
  'use strict';

  let account = null;
  let generation = 0;
  const pending = new Map();
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('pakkom-v25-session') : null;
  const cache = window.PakKomCache;
  let notify;

  async function clear() {
    generation++;
    account = null;
    pending.clear();
    await cache.clear();
  }

  if (channel) channel.onmessage = async () => {
    await clear();
    if (location.pathname !== '/reset.html') location.reload();
  };

  async function request(resource, { method = 'GET', input, query } = {}) {
    const url = new URL('/api/v1/' + resource, location.origin);
    for (const [name, value] of Object.entries(query || {})) url.searchParams.set(name, value);
    const revision = generation;
    const key = JSON.stringify([revision, url.href]);
    if (method === 'GET' && pending.has(key)) return pending.get(key);
    const job = (async () => {
      const response = await fetch(url, {
        method,
        credentials: 'same-origin',
        cache: 'no-store',
        headers: input ? { 'Content-Type': 'application/json' } : {},
        body: input ? JSON.stringify(input) : undefined
      });
      const body = await response.json().catch(() => ({}));
      if (revision !== generation) throw Error('Sesi akun berubah.');
      const responseUid = response.headers.get('X-Pakkom-Account');
      if (resource !== 'session' && account &&
          ([401, 403].includes(response.status) && !responseUid || responseUid && responseUid !== account.uid)) {
        await clear();
        location.reload();
        throw Error('Sesi akun berubah.');
      }
      if (!response.ok) {
        const error = Error(body.error || 'Layanan belum tersedia.');
        error.status = response.status;
        throw error;
      }
      return body;
    })();
    if (method === 'GET') pending.set(key, job);
    try {
      return await job;
    } finally {
      if (pending.get(key) === job) pending.delete(key);
    }
  }

  async function restore() {
    const next = (await request('session')).account;
    if (account && account.uid !== next.uid) await clear();
    const lastUid = localStorage.getItem('pakkom-v25-last-account');
    if (lastUid && lastUid !== next.uid) await clear();
    localStorage.setItem('pakkom-v25-last-account', next.uid);
    account = next;
    return { uid: next.uid };
  }

  const session = {
    async onAuthStateChanged(callback) {
      notify = callback;
      let user = null;
      try {
        user = await restore();
      } catch (error) {
        if ([401, 403].includes(error.status)) await clear();
        else document.getElementById('loginMessage').textContent = error.message;
      }
      return notify(user);
    },
    async signInWithEmailAndPassword(email, password) {
      await clear();
      await request('session', { method: 'POST', input: { action: 'login', identifier: email, password } });
      const user = await restore();
      channel?.postMessage('changed');
      await notify(user);
    },
    async signOut() {
      await request('session', { method: 'DELETE' });
      localStorage.removeItem('pakkom-v25-last-account');
      await clear();
      channel?.postMessage('changed');
      location.reload();
    },
    sendPasswordResetEmail(email) {
      return request('session', { method: 'POST', input: { action: 'request-reset', email } });
    }
  };

  const resources = {
    users: 'accounts', classRoster: 'students', records: 'records', studentSummaries: 'summaries',
    subjects: 'subjects', attendance: 'attendance', leaveRequests: 'leave', schoolDays: 'calendar',
    publishedReports: 'reports', awards: 'awards', coaching: 'coaching', auditLog: 'audit'
  };
  const unavailable = () => Error('Tindakan ini belum tersedia pada V25.');

  async function list(resource, query) {
    const items = [];
    let after = '';
    do {
      const result = await request(resource, { query: { ...query, limit: '100', after } });
      items.push(...result.items);
      after = result.next;
    } while (after);
    return items;
  }

  async function ownAttendance() {
    const uid = account.uid;
    const revision = generation;
    const before = await request('sync');
    const version = before.versions.attendance || '0';
    const cached = await cache.get(uid, version);
    if (revision !== generation) throw Error('Sesi akun berubah.');
    if (cached) return cached;
    const items = await list('attendance', {});
    const after = await request('sync');
    if (revision === generation && (after.versions.attendance || '0') === version) await cache.put(uid, version, items);
    return items;
  }

  function doc(name, id, data) {
    return {
      id, exists: Boolean(data), data: () => data, ref: { name, id },
      async set(value) { return commit([{ name, id, value }]); },
      async update(value) { return commit([{ name, id, value }]); },
      async delete() { return commit([{ name, id }]); }
    };
  }

  function collection(name, predicates = []) {
    return {
      orderBy() { return collection(name, predicates); },
      limit() { return collection(name, predicates); },
      async add(value) {
        if (name !== 'coaching') throw unavailable();
        const { nis, date, note, state } = value;
        return request('coaching', { method: 'POST', input: { nis, date, note, state } });
      },
      where(field, operator, value) { return collection(name, [...predicates, { field, operator, value }]); },
      doc(id = crypto.randomUUID()) {
        return {
          ...doc(name, id),
          async get() {
            if (name === 'studentPhotos') {
              return doc(name, id, (await request('profiles', { query: { uid: id } })).item);
            }
            if (name === 'studentCelebrations' && id === account?.uid) {
              return doc(name, id, (await request('preferences')).item);
            }
            if (name === 'users' && id === account?.uid) {
              const documentIdentity = account.role === 'admin' ? (await request('identity')).item : undefined;
              return doc(name, id, {
                ...account, documentIdentity, attendanceHelperClass: account.helper_class
              });
            }
            const snapshot = await collection(name).get();
            return snapshot.docs.find(item => item.id === id || (name === 'awards' && item.data().number === id)) || doc(name, id);
          }
        };
      },
      async get() {
        let resource = resources[name];
        const query = {};
        const date = predicates.find(item => item.field === 'date' && item.operator === '==')?.value;
        const classId = predicates.find(item => item.field === 'kelas' && item.operator === '==')?.value;
        if (account.role === 'student' && classId && name === 'classRoster') {
          resource = 'duty';
          query.date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date());
        }
        if (name === 'attendance' && date) query.date = date;
        if (account.role === 'student' && classId && name === 'attendance') query.duty = '1';
        if (name === 'coaching') query.nis = predicates.find(item => item.field === 'nis')?.value;
        if (!resource) throw unavailable();
        const rows = name === 'attendance' && account.role === 'student' && !date && !classId
          ? await ownAttendance() : await list(resource, query);
        const docs = rows.filter(row => predicates.every(item => item.operator === '=='
          ? row[item.field] === item.value : item.operator === '<=' && row[item.field] <= item.value))
          .map(row => doc(name, row.id, row));
        return { docs, empty: !docs.length, forEach: callback => docs.forEach(callback) };
      }
    };
  }

  async function commit(operations) {
    const names = new Set(operations.map(op => op.name));
    if (names.has('attendance') && [...names].every(name => ['attendance', 'auditLog'].includes(name))) {
      const rows = operations.filter(op => op.name === 'attendance').map(op => {
        if (op.value) {
          const { nis, date, status, note = '' } = op.value;
          return { nis, date, status, note };
        }
        const date = op.id.slice(0, 10);
        if (op.id[10] !== ':') throw unavailable();
        return { nis: op.id.slice(11), date, status: null };
      });
      if (rows.length) return request('attendance', { method: 'POST', input: { rows } });
      return;
    }
    if (names.size === 1 && names.has('records')) {
      const rows = operations.map(op => {
        const record = op.value?.nis ? op.value : null;
        const index = op.id.lastIndexOf(':');
        return {
          nis: record?.nis || op.id.slice(0, index),
          semester: Number(String(record?.semester || op.id.slice(index + 1)).match(/[1-6]/)?.[0]),
          scores: op.value?.scores || {}
        };
      });
      return request('records', { method: 'POST', input: { rows } });
    }
    if (names.size === 1 && names.has('schoolDays')) {
      const rows = operations.filter(op => op.id !== '_settings')
        .map(op => ({ date: op.id, kind: op.value?.kind ?? null, note: op.value?.name || '' }));
      const settings = operations.find(op => op.id === '_settings')?.value;
      return request('calendar', { method: 'POST', input: { rows, ...(settings && { settings }) } });
    }
    if (operations.length === 1 && names.has('leaveRequests') && operations[0].value?.status === 'Ditolak') {
      return request('leave', { method: 'PATCH', input: { id: operations[0].id, status: 'Ditolak' } });
    }
    if (names.size === 1 && names.has('awards') && operations.every(op => op.value?.status === 'draft')) {
      return request('awards', { method: 'POST', input: { rows: operations.map(op => op.value) } });
    }
    if (operations.length === 1) {
      const [{ name, id, value }] = operations;
      if (name === 'studentPhotos' && id === account.uid) {
        return request('profiles', { method: 'POST', input: { photo: value?.photo ?? null } });
      }
      if (name === 'studentCelebrations' && id === account.uid) {
        return request('preferences', { method: 'POST', input: value });
      }
      if (name === 'users' && typeof value?.attendanceHelper === 'boolean') {
        const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date());
        return request('accounts', { method: 'PATCH', input: { uid: id, day,
          helperClass: value.attendanceHelper ? value.attendanceHelperClass : null } });
      }
      if (name === 'users' && id === account.uid && value?.documentIdentity) {
        return request('identity', { method: 'POST', input: value.documentIdentity });
      }
      if (name === 'publishedReports') {
        return request('reports', value ? { method: 'POST', input: { nis: id, document: value } }
          : { method: 'DELETE', input: { nis: id } });
      }
      if (name === 'awards' && value) {
        return request('awards', { method: 'PATCH', input: { id, ...value } });
      }
    }
    throw unavailable();
  }

  function batch() {
    const operations = [];
    return {
      set(ref, value) { operations.push({ ...ref.ref, value }); },
      update(ref, value) { operations.push({ ...ref.ref, value }); },
      delete(ref) { operations.push(ref.ref); },
      commit: () => commit(operations)
    };
  }

  async function runTransaction(work) {
    const ids = [];
    await work({
      get: ref => ref.get(),
      delete(ref) {
        if (ref.ref.name !== 'awards') throw unavailable();
        ids.push(ref.id);
      }
    });
    if (ids.length) return request('awards', { method: 'DELETE', input: { ids } });
  }

  window.PakKomV25 = { request, session, data: { collection, batch, runTransaction }, unavailable };
})();
