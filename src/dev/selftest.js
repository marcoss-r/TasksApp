// Autoprueba de integración en el navegador. Solo se ejecuta con index.html?selftest (base de datos aparte).
// La usa tools/smoke.js con Chrome headless.
(function () {
  'use strict';
  const T = window.TaskMap;
  const checks = [];
  const add = (name, fn) => checks.push([name, fn]);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  function assert(cond, msg) { if (!cond) throw new Error(msg || 'falló la aserción'); }

  add('store: CRUD persiste en IndexedDB', async () => {
    const s = T.store;
    const l = s.addList({ name: 'Trabajo', priority: 2 });
    const t = s.addTask({ listId: l.id, title: 'Preparar presupuesto', priority: 3, estimateMin: 50 });
    s.updateTask(t.id, { title: 'Presupuesto v2' });
    const t2 = s.addTask({ listId: l.id, title: 'Borrar', dependsOn: [] });
    s.updateTask(t2.id, { dependsOn: [t.id] });
    s.deleteTask(t2.id);
    await wait(150);
    const rows = await T.db.getAll('tasks');
    assert(rows.length === 1 && rows[0].title === 'Presupuesto v2', 'tareas en IDB: ' + JSON.stringify(rows.map((r) => r.title)));
    assert((await T.db.getAll('lists'))[0].priority === 2, 'lista en IDB');
    assert(await T.db.getMeta('updatedAt'), 'updatedAt guardado');
  });

  add('backup: export → import reproduce el estado', async () => {
    const before = JSON.stringify(T.store.snapshot(), ['lists', 'tasks', 'id', 'title', 'name', 'priority']);
    const text = JSON.stringify(T.store.snapshot());
    const r = T.backup.parseBackup(text);
    assert(!r.errors, 'errores: ' + r.errors);
    T.store.addTask({ listId: T.store.getState().lists[0].id, title: 'Se perderá' });
    await T.store.replaceAll(r.data);
    const after = JSON.stringify(T.store.snapshot(), ['lists', 'tasks', 'id', 'title', 'name', 'priority']);
    assert(before === after, 'estado distinto tras importar');
    assert((await T.db.getAll('tasks')).length === T.store.getState().tasks.length, 'IDB sincronizada');
    assert(T.backup.parseBackup('{"x":1}').errors, 'debe rechazar JSON inválido');
  });

  async function run() {
    const out = [];
    let fails = 0;
    for (const [name, fn] of checks) {
      try { await fn(); out.push('✔ ' + name); }
      catch (e) { fails++; out.push('✖ ' + name + ' — ' + e.message); console.error('selftest', name, e); }
    }
    out.push(fails ? fails + ' fallos' : 'Todo correcto (' + checks.length + ')');
    window.__selftestResult = out.join('\n');
    window.__selftestDone = true;
  }
  if (/[?&]selftest\b/.test(location.search)) window.__selftestDone = false;
  T.selftest = { add, run, assert, wait };
})();
