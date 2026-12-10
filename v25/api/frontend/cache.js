(function () {
  'use strict';
  const opened = new Promise(resolve => {
    if (!window.indexedDB) return resolve(null);
    const request = indexedDB.open('pakkom-v25', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('attendance');
    request.onsuccess = () => resolve(request.result);
    request.onerror = request.onblocked = () => resolve(null);
  });

  async function access(mode, operation) {
    try {
      const db = await opened;
      if (!db) return undefined;
      const tx = db.transaction('attendance', mode);
      const result = operation(tx.objectStore('attendance'));
      return await new Promise(resolve => {
        tx.oncomplete = () => resolve(result.result);
        tx.onabort = tx.onerror = () => resolve(undefined);
      });
    } catch {
      return undefined;
    }
  }

  function get(uid, version) {
    return access('readonly', store => store.get(JSON.stringify([uid, version])));
  }

  function put(uid, version, rows) {
    return access('readwrite', store => {
      store.clear();
      return store.put(rows, JSON.stringify([uid, version]));
    });
  }

  window.PakKomCache = { get, put, clear: () => access('readwrite', store => store.clear()) };
})();
