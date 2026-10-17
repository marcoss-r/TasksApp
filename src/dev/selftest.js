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

  const $ = (s) => document.querySelector(s);
  const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 20)));
  function type(el, value, key) {
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    if (key) el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  }

  add('UI: alta rápida, completar/deshacer, detalle y checklist', async () => {
    const list = T.store.getState().lists[0];
    location.hash = '#/list/' + list.id; await frame();
    type($('#quick-add'), 'Llamar a Ana !2 @mañana ~45m #casa', 'Enter'); await frame();
    const t = T.store.getState().tasks.find((x) => x.title === 'Llamar a Ana');
    assert(t && t.priority === 2 && t.estimateMin === 45 && t.deadline && t.tags[0] === 'casa', 'alta rápida: ' + JSON.stringify(t));
    const row = $('[data-task-id="' + t.id + '"]');
    assert(row, 'fila visible');
    row.querySelector('.check').click(); await frame();
    assert(T.store.get(t.id).status === 'done' && T.store.get(t.id).completedAt, 'completada');
    $('.toast button').click(); await frame();
    assert(T.store.get(t.id).status === 'todo', 'deshacer');
    $('[data-task-id="' + t.id + '"]').click(); await frame();
    assert(!$('#detail').classList.contains('hidden'), 'panel abierto');
    type($('#td-title'), 'Llamar a Ana (v2)'); await frame();
    type($('#td-check-add'), 'Buscar teléfono', 'Enter'); await frame();
    const t2 = T.store.get(t.id);
    assert(t2.title === 'Llamar a Ana (v2)' && t2.checklist.length === 1, 'detalle: ' + JSON.stringify([t2.title, t2.checklist]));
    T.app.selectTask(null); await frame();
    location.hash = '#/my-day'; await frame();
    assert(document.querySelector('#view h1').textContent.includes('Mi día'), 'Mi día');
  });

  add('prioridad: cambiar la prioridad de una lista reordena «Siguiente» en vivo', async () => {
    const work = T.store.addList({ name: 'Trabajo ST', priority: 1 });
    const fun = T.store.addList({ name: 'Ocio ST', priority: 10 });
    T.store.addTask({ listId: work.id, title: 'ST trabajo', priority: 5 });
    T.store.addTask({ listId: fun.id, title: 'ST ocio', priority: 5 });
    location.hash = '#/next'; await frame();
    const order = () => [...document.querySelectorAll('#view .task-title')].map((e) => e.textContent).filter((t) => t.startsWith('ST '));
    assert(order()[0] === 'ST trabajo', 'antes: ' + order());
    T.store.updateList(work.id, { priority: 10 }); T.store.updateList(fun.id, { priority: 1 }); await frame();
    assert(order()[0] === 'ST ocio', 'después: ' + order());
    assert(document.querySelector('#view .score').title.includes('¿Por qué'), 'desglose');
  });

  add('dependencias: ciclo rechazado con mensaje; completar prerequisito desbloquea', async () => {
    const l = T.store.getState().lists[0];
    const a = T.store.addTask({ listId: l.id, title: 'DEP A', priority: 1 });
    const b = T.store.addTask({ listId: l.id, title: 'DEP B', priority: 9 });
    assert(T.store.addDependency(a.id, b.id).ok, 'A depende de B');
    const r = T.store.addDependency(b.id, a.id);
    assert(!r.ok && /ciclo/.test(r.message) && r.message.includes('DEP A'), 'ciclo: ' + r.message);
    assert(T.selectors.isBlocked(T.store.get(a.id)), 'A bloqueada');
    const s = T.selectors.scores();
    assert(Math.abs(s.get(b.id).effective - 0.9 * s.get(a.id).effective) < 1e-9, 'B hereda de A');
    T.app.selectTask(a.id); await frame();
    type($('#td-dep-search'), 'DEP B'); await frame();
    assert(!$('.dropdown').classList.contains('hidden') && !$('.dropdown').textContent.includes('DEP B'), 'buscador sin dependencias ya añadidas');
    T.store.toggleDone(b.id); await frame();
    assert(!T.selectors.isBlocked(T.store.get(a.id)), 'A desbloqueada');
    type($('#td-blk-text'), 'Esperando a Ana', 'Enter'); await frame();
    assert(T.selectors.isBlocked(T.store.get(a.id)) && T.store.get(a.id).blockers.length === 1, 'bloqueo externo');
    T.app.selectTask(null); await frame();
  });

  add('mapa por lista: nodos, fantasma de otra lista, bloqueo y ruta crítica', async () => {
    const l = T.store.addList({ name: 'Mapa ST', priority: 2 });
    const other = T.store.getState().lists[0];
    const x = T.store.addTask({ listId: other.id, title: 'Externa', estimateMin: 30 });
    const a = T.store.addTask({ listId: l.id, title: 'Diseñar', estimateMin: 60 });
    const b = T.store.addTask({ listId: l.id, title: 'Construir', estimateMin: 120 });
    const c = T.store.addTask({ listId: l.id, title: 'Probar', estimateMin: 30 });
    T.store.addDependency(b.id, a.id); T.store.addDependency(c.id, b.id); T.store.addDependency(a.id, x.id);
    T.store.updateTask(c.id, { blockers: [T.model.createBlocker('Esperar hardware')] });
    T.prefs.set('graph:list:critical', true);
    location.hash = '#/list/' + l.id + '/map'; await frame(); await wait(300);
    const cy = T.graphView.cy;
    assert(cy, 'cytoscape iniciado');
    assert(cy.nodes('[kind="task"]').length === 3 && cy.nodes('.ghost').length === 1 && cy.nodes('.blocker').length === 1, 'nodos: ' + cy.nodes().length);
    assert(cy.edges().length === 4, 'aristas: ' + cy.edges().length);
    assert(cy.nodes('.critical').length === 3, 'ruta crítica');
    cy.getElementById(b.id).emit('tap'); await frame();
    assert(T.ui.selectedTaskId === b.id, 'clic abre detalle');
    T.app.selectTask(null); await frame();
  });

  add('mapa global: todas las listas, agrupación, filtro por lista', async () => {
    T.prefs.set('graph:global:group', true);
    location.hash = '#/map'; await frame(); await wait(300);
    let cy = T.graphView.cy;
    const active = T.store.getState().tasks.length;
    assert(cy && cy.nodes('[kind="task"]').length === active, 'todas las tareas: ' + cy.nodes('[kind="task"]').length + '/' + active);
    assert(cy.nodes('[kind="group"]').length >= 2 && cy.nodes('.ghost').length === 0, 'grupos por lista y sin fantasmas');
    const crossEdge = cy.edges().filter((e) => e.source().data('parent') !== e.target().data('parent')).length;
    assert(crossEdge >= 1, 'dependencia entre listas');
    const first = T.store.getState().lists[0];
    T.prefs.set('graph:global:hidden', [first.id]); T.app.refresh(); await frame(); await wait(200);
    cy = T.graphView.cy;
    assert(cy.nodes('[kind="task"]').every((n) => T.store.get(n.id()).listId !== first.id), 'filtro por lista');
    assert(document.querySelector('.legend').textContent.includes('Mapa ST'), 'leyenda');
    T.prefs.set('graph:global:hidden', []);
  });

  add('planificador: genera plan con dependencias, cuotas, fijar y replanificar', async () => {
    const all = [{ start: '00:00', end: '23:59' }];
    T.store.setAvailability({ weekly: { mon: all, tue: all, wed: all, thu: all, fri: all, sat: all, sun: all }, overrides: {} });
    const fun = T.store.getState().lists.find((l) => l.name === 'Ocio ST');
    T.store.updateList(fun.id, { quota: { minMinutesPerWeek: 120, minPercentOfFree: null, maxMinutesPerDay: null, maxPercentOfFree: null } });
    T.store.updateSettings({ planner: { horizon: 'today', method: 'pomodoro' } });
    location.hash = '#/planner'; await frame();
    $('#pl-generate').click(); await frame();
    const p = T.plannerView.currentPlan();
    assert(p && p.blocks.length > 0, 'plan generado');
    const focus = p.blocks.filter((b) => b.type === 'focus');
    const idx = (title) => focus.findIndex((b) => T.store.get(b.taskId).title === title);
    if (idx('Construir') >= 0) assert(idx('Diseñar') >= 0 && idx('Diseñar') < idx('Construir'), 'dependencias en orden');
    assert(document.querySelectorAll('#view .block').length === p.blocks.length, 'línea temporal');
    const first = focus[0];
    $('[data-block-id="' + first.id + '"] [aria-label="Fijar bloque"]').click(); await frame();
    assert(T.plannerView.currentPlan().blocks.find((b) => b.id === first.id).pinned, 'fijado');
    T.plannerView.replanRest(); await frame();
    const p2 = T.plannerView.currentPlan();
    assert(p2.blocks.some((b) => b.id === first.id && b.pinned), 'el fijado se conserva');
    assert(new Set(p2.blocks.map((b) => b.id)).size === p2.blocks.length, 'ids únicos');
    $('#pl-now').click(); await frame();
    assert(document.querySelector('#view .block strong') || document.body.textContent.includes('No hay ninguna'), 'siguiente tarea ahora');
  });

  add('temporizador: fin de bloque → aviso, registro de tiempo, terminada y descanso', async () => {
    const l = T.store.getState().lists[0];
    const t = T.store.addTask({ listId: l.id, title: 'Cronometrada', estimateMin: 1 });
    T.store.updateTask(t.id, { spentMin: 1 });
    T.timer.startTask(t.id, 0.02); // 1,2 s
    await frame();
    assert(/⏱/.test(document.getElementById('timer-mini').textContent), 'mini temporizador');
    await wait(1600);
    assert(document.querySelector('.banner.alarm'), 'aviso destacado');
    assert(document.title.startsWith('⏰'), 'título de la pestaña: ' + document.title);
    const btn = [...document.querySelectorAll('.modal .btn')].find((b) => b.textContent.includes('Terminada'));
    assert(btn, 'diálogo de cierre');
    btn.click(); await frame();
    const done = T.store.get(t.id);
    assert(done.status === 'done' && done.spentMin === 2 && done.timeLog.length === 1, 'registro: ' + JSON.stringify([done.status, done.spentMin, done.timeLog]));
    assert(T.timer.state() && T.timer.state().mode === 'break', 'descanso iniciado');
    T.timer.discard(); await frame();
    assert(!T.timer.state() && !document.title.startsWith('⏰'), 'descartado');
  });

  add('laboratorio: vista previa en vivo de A–D y guardar', async () => {
    location.hash = '#/settings/lab'; await frame();
    const order = () => [...document.querySelectorAll('#view strong')].map((e) => e.textContent).find((t) => /^[ABCD] > /.test(t));
    assert(order() === 'D > A > B > C', 'por defecto: ' + order());
    const sel = $('#lab-mode'); sel.value = 'lexicographic'; sel.dispatchEvent(new Event('change')); await frame();
    assert(order() === 'B > C > D > A', 'lexicográfico: ' + order());
    sel.value = 'multiplicative'; sel.dispatchEvent(new Event('change')); await frame();
    const beta = $('#lab-beta'); beta.value = '0'; beta.dispatchEvent(new Event('input')); await frame();
    assert(order().startsWith('A'), 'β = 0 ignora la lista: ' + order());
    assert(T.store.getState().settings.priority.beta === 0.7, 'sin guardar no cambia');
    $('#lab-save').click(); await frame();
    assert(T.store.getState().settings.priority.beta === 0, 'guardado');
    T.store.updateSettings({ priority: T.priority.DEFAULTS });
  });

  add('tiempo: estimado, dedicado (pomodoros + a mano) y restante', async () => {
    const l = T.store.getState().lists[0];
    const t = T.store.addTask({ listId: l.id, title: 'Con tiempo', estimateMin: 60 });
    T.store.logTime(t.id, 20, 'timer');
    T.app.selectTask(t.id); await frame();
    assert($('#td-spent').textContent === '20 min' && $('#td-remaining').textContent === '40 min', 'antes: ' + $('#td-remaining').textContent);
    type($('#td-add-time'), '15', 'Enter'); await frame();
    let x = T.store.get(t.id);
    assert(x.spentMin === 35 && x.timeLog[1].source === 'manual' && $('#td-remaining').textContent === '25 min', 'añadir a mano: ' + x.spentMin);
    type($('#td-add-time'), '-10', 'Enter'); await frame();
    assert(T.store.get(t.id).spentMin === 25, 'corregir a la baja');
    type($('#td-estimate'), '1h30m'); await frame();
    assert(T.store.get(t.id).estimateMin === 90 && $('#td-remaining').textContent === '1 h 5 min', 'reestimar');
    assert(document.querySelector('[data-task-id="' + t.id + '"]') === null || document.querySelector('[data-task-id="' + t.id + '"]').textContent.includes('quedan 1 h 5 min'), 'chip de la fila');
    const s = T.selectors.scores();
    assert(s.has(t.id), 'puntúa');
    T.app.selectTask(null); await frame();
  });

  add('eventos: alta, preparación, hueco libre en el plan y Mi día', async () => {
    const l = T.store.getState().lists[0];
    location.hash = '#/list/' + l.id; await frame();
    [...document.querySelectorAll('#view .btn')].find((b) => b.textContent.includes('Nuevo evento')).click(); await frame();
    const start = new Date(Date.now() + 2 * 3600000); start.setMinutes(0, 0, 0);
    const iso = T.time.toISODate(start), hm = T.time.msToHm(start.getTime()), hmEnd = T.time.msToHm(start.getTime() + 3600000);
    const inputs = document.querySelectorAll('.modal input');
    type(inputs[0], 'Dentista'); type(inputs[1], iso); type(inputs[2], hm); type(inputs[3], hmEnd < hm ? '23:59' : hmEnd);
    [...document.querySelectorAll('.modal .btn')].find((b) => b.textContent === 'Crear evento').click(); await frame();
    const ev = T.store.getState().tasks.find((t) => t.title === 'Dentista');
    assert(ev && ev.kind === 'event' && ev.eventStart === iso + 'T' + hm, 'evento creado: ' + JSON.stringify(ev && [ev.kind, ev.eventStart]));
    assert($('#td-ev-start') && !$('#td-estimate'), 'detalle de evento sin sección de tiempo');
    assert($('#td-priority').disabled && $('#td-priority').value === '–' && ev.priority === null, 'evento sin prioridad');
    assert($('[data-task-id="' + ev.id + '"]').textContent.includes('P –'), 'fila con «P –»');
    T.taskForm.newEvent(l.id); await frame();
    const again = document.querySelectorAll('.modal input');
    type(again[0], 'Choca'); type(again[1], iso); type(again[2], hm); type(again[3], hmEnd < hm ? '23:59' : hmEnd);
    [...document.querySelectorAll('.modal .btn')].find((b) => b.textContent === 'Crear evento').click(); await frame();
    assert(!T.store.getState().tasks.some((t) => t.title === 'Choca'), 'no se crea un evento que se solapa');
    assert([...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('no pueden coincidir')), 'mensaje de solape');
    [...document.querySelectorAll('.modal .btn')].find((b) => b.textContent === 'Cancelar').click(); await frame();
    assert([...document.querySelectorAll('#view .group-title')].some((g) => g.textContent.includes('Próximos eventos')), 'sección de eventos en la lista');
    const prep = T.store.addTask({ listId: l.id, title: 'Buscar informe dental', estimateMin: 25 });
    assert(T.store.addDependency(ev.id, prep.id).ok, 'preparación');
    assert(T.selectors.scores().get(prep.id).viaEvent === ev.id, 'la preparación hereda la fecha del evento');
    assert(!T.selectors.nextTasks(100).some((t) => t.id === ev.id), 'un evento no aparece en Siguiente');
    T.store.updateSettings({ planner: { horizon: 'week', method: 'pomodoro' } });
    T.plannerView.generate(); await frame();
    const p = T.plannerView.currentPlan(), r = T.model.eventRange(ev);
    assert(p.blocks.some((b) => b.type === 'event' && b.taskId === ev.id), 'evento en la línea temporal');
    assert(p.blocks.filter((b) => b.type === 'focus').every((b) => b.end <= r.start || b.start >= r.end), 'nada encima del evento');
    const prepBlock = p.blocks.find((b) => b.taskId === prep.id);
    assert(prepBlock && prepBlock.end <= r.start, 'la preparación va antes');
    T.app.selectTask(null);
    location.hash = '#/my-day'; await frame();
    if (T.time.toISODate(start) === T.time.todayISO()) assert(document.querySelector('#view').textContent.includes('Eventos de hoy'), 'Mi día');
    location.hash = '#/list/' + l.id + '/map'; await frame(); await wait(200);
    assert(T.graphView.cy.getElementById(ev.id).hasClass('event'), 'nodo de evento en el mapa');
  });

  const key = (k) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));

  add('pulido: demo, atajos, búsqueda, estadísticas', async () => {
    T.demo.load(); await frame();
    [...document.querySelectorAll('.modal .btn')].find((b) => b.textContent === 'Sustituir').click();
    await wait(300);
    const s = T.store.getState();
    assert(s.lists.length === 4 && s.tasks.length === 18, 'demo: ' + s.lists.length + '/' + s.tasks.length);
    assert(!T.graph.cyclicIds(s.tasks).length, 'demo sin ciclos');
    document.activeElement.blur();
    key('g'); await frame();
    assert(location.hash === '#/map', 'G → mapa');
    key('p'); await frame();
    assert(location.hash === '#/planner', 'P → planificador');
    key('n'); await wait(120);
    assert(document.activeElement.id === 'quick-add', 'N → alta rápida');
    document.activeElement.blur();
    key('/'); await frame();
    assert(document.activeElement.id === 'global-search', '/ → buscar');
    type($('#global-search'), 'pint'); await frame();
    assert(location.hash === '#/search/pint' && document.querySelectorAll('#view .task-row').length === 2, 'búsqueda');
    key('Escape'); await frame();
    T.app.selectTask(s.tasks[1].id); await frame();
    key('Escape'); await frame();
    assert(!T.ui.selectedTaskId, 'Esc cierra el panel');
    location.hash = '#/stats'; await frame();
    assert(document.querySelector('#view').textContent.includes('Real / estimado global'), 'estadísticas');
  });

  add('rendimiento: 2000 tareas en una lista', async () => {
    const l = T.store.addList({ name: 'Carga' });
    const tasks = [];
    for (let i = 0; i < 2000; i++) tasks.push(T.model.createTask({ listId: l.id, title: 'Tarea de carga ' + i, priority: 1 + (i % 10), estimateMin: 25, deadline: i % 7 ? null : T.time.addDays(T.time.todayISO(), i % 30) }));
    const snap = T.store.snapshot();
    await T.store.replaceAll(Object.assign(snap, { tasks: snap.tasks.concat(tasks) }));
    location.hash = '#/list/' + l.id; await frame();
    let t0 = performance.now(); T.app.renderAll(); const list = performance.now() - t0;
    T.store.updateTask(tasks[5].id, { priority: 1 });
    t0 = performance.now(); T.app.renderAll(); const afterChange = performance.now() - t0;
    location.hash = '#/next'; await frame();
    t0 = performance.now(); T.app.renderAll(); const next = performance.now() - t0;
    window.__perf = { list: Math.round(list), afterChange: Math.round(afterChange), next: Math.round(next) };
    assert(afterChange < 1500, 'render tras cambio: ' + JSON.stringify(window.__perf));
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
