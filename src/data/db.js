// Envoltorio de IndexedDB (base taskmap_db). Chrome comparte el almacenamiento de todo file://: prefijo taskmap_.
(function () {
  'use strict';
  const T = window.TaskMap;
  // ?selftest usa una base aparte para no tocar los datos reales.
  const NAME = /[?&]selftest\b/.test(location.search) ? 'taskmap_selftest_db' : 'taskmap_db';
  const VERSION = 2;
  const STORES = { lists: 'id', tasks: 'id', settings: 'id', meta: 'key' };
  const OBSOLETE = ['availability', 'plans']; // v2: se eliminan con la simplificación (esquema de datos 5)
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(NAME, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const s in STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: STORES[s] });
        for (const s of OBSOLETE) if (db.objectStoreNames.contains(s)) db.deleteObjectStore(s);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('La base de datos está bloqueada por otra pestaña de TaskMap.'));
    });
    return dbPromise;
  }
  const done = (tx) => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error || new Error('Transacción cancelada')); });
  const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

  async function getAll(store) { const db = await open(); return reqP(db.transaction(store).objectStore(store).getAll()); }
  async function get(store, key) { const db = await open(); return reqP(db.transaction(store).objectStore(store).get(key)); }

  // changes: { put: { store: [registros] }, del: { store: [claves] } } en una única transacción
  async function apply(changes) {
    const names = Object.keys(Object.assign({}, changes.put, changes.del));
    if (!names.length) return;
    const db = await open();
    const tx = db.transaction(names, 'readwrite');
    for (const s in changes.put || {}) changes.put[s].forEach((v) => tx.objectStore(s).put(v));
    for (const s in changes.del || {}) changes.del[s].forEach((k) => tx.objectStore(s).delete(k));
    return done(tx);
  }

  async function replaceAll(data, meta) {
    const db = await open();
    const names = ['lists', 'tasks', 'settings', 'meta'];
    const tx = db.transaction(names, 'readwrite');
    ['lists', 'tasks'].forEach((s) => { tx.objectStore(s).clear(); (data[s] || []).forEach((v) => tx.objectStore(s).put(v)); });
    tx.objectStore('settings').put(Object.assign({ id: 'settings' }, data.settings));
    for (const k in meta || {}) tx.objectStore('meta').put({ key: k, value: meta[k] });
    return done(tx);
  }

  async function getMeta(key) { const r = await get('meta', key); return r ? r.value : undefined; }
  function setMeta(key, value) { return apply({ put: { meta: [{ key, value }] } }); }
  function delMeta(key) { return apply({ del: { meta: [key] } }); }

  T.db = { NAME, open, getAll, get, apply, replaceAll, getMeta, setMeta, delMeta };
})();
