// Planificador: método, generación del plan, línea temporal editable, «Siguiente tarea ahora».
(function () {
  'use strict';
  const T = window.TaskMap;
  const { h, mount, options } = T.dom;
  const { time, model } = T;
  const PLAN_ID = 'pln_current';
  const REASONS = { nofit: 'no ha cabido', deps: 'espera a una dependencia', blocked: 'bloqueo externo', estimate: 'estimación agotada (reestima)' };

  const currentPlan = () => T.store.getState().plans.find((p) => p.id === PLAN_ID) || null;
  const weekFreeFrom = (now) => T.availability.freeMinutesBetween(T.store.getState().availability, now, now + 7 * time.DAY_MS);

  function horizonEnd(now, horizon) {
    return horizon === 'today' ? time.addDaysMs(time.startOfDay(now), 1) : time.addDaysMs(time.startOfDay(now), 7);
  }

  // opts: { fixedBlocks, prioritize }
  function generate(opts) {
    opts = opts || {};
    const s = T.store.getState();
    const now = Date.now();
    const cfg = s.settings.planner;
    const end = horizonEnd(now, cfg.horizon);
    const plan = T.planner.generatePlan({
      slots: T.availability.freeSlots(s.availability, now, end), tasks: s.tasks, lists: s.lists, scores: T.selectors.scores(),
      settings: cfg, from: now, to: end, now, weekFreeMinutes: weekFreeFrom(now), fixedBlocks: opts.fixedBlocks, prioritize: opts.prioritize
    });
    T.store.savePlan(Object.assign({ id: PLAN_ID, createdAt: model.timestamp(), from: now, to: end, horizon: cfg.horizon }, plan));
    if (!plan.blocks.length) T.toast.show(plan.freeMinutes ? 'No hay tareas ejecutables que planificar.' : 'No hay tiempo libre en el horizonte: revisa la disponibilidad.');
  }

  function replanRest() {
    const p = currentPlan(); if (!p) return generate();
    const now = Date.now();
    generate({ fixedBlocks: p.blocks.filter((b) => b.pinned && b.end > now) });
  }

  function updateBlocks(fn) {
    const p = currentPlan(); if (!p) return;
    T.store.savePlan(Object.assign({}, p, { blocks: fn(p.blocks.map((b) => Object.assign({}, b))) }));
  }

  async function changeTask(block) {
    const tasks = T.selectors.sortTasks(T.store.getState().tasks.filter((t) => model.isActive(t) && !model.isEvent(t) && !T.selectors.isBlocked(t))).slice(0, 300);
    const sel = h('select', { class: 'input', 'aria-label': 'Tarea del bloque' }, options(tasks.map((t) => [t.id, t.title + ' · ' + (T.store.get(t.listId) || {}).name]), block.taskId));
    const v = await T.modal.choice('Cambiar tarea del bloque', h('label', { class: 'field' }, h('span', null, time.msToHm(block.start) + '–' + time.msToHm(block.end)), sel),
      [{ label: 'Cancelar', value: null }, { label: 'Cambiar y fijar', primary: true, onClick: () => sel.value }]);
    if (!v) return;
    const t = T.store.get(v);
    updateBlocks((bs) => bs.map((b) => (b.id === block.id ? Object.assign(b, { taskId: t.id, listId: t.listId, pinned: true }) : b)));
  }

  let dragBlock = null;
  function blockRow(b) {
    const t = b.taskId ? T.store.get(b.taskId) : null;
    const l = t ? T.store.get(t.listId) : null;
    const done = t && model.isFinished(t);
    const label = b.type === 'break' ? (b.long ? '☕ Descanso largo' : '☕ Descanso') : t ? (b.type === 'event' ? '📅 ' : '') + t.title : '(tarea borrada)';
    const row = h('div', {
      class: 'block' + (b.type === 'break' ? ' break' : '') + (b.type === 'event' ? ' event' : '') + (b.pinned ? ' pinned' : ''), style: { '--list-color': l ? l.color : '' },
      draggable: b.type === 'focus' ? 'true' : null, dataset: { blockId: b.id },
      ondragstart: () => { dragBlock = b.id; }, ondragend: () => { dragBlock = null; },
      ondragover: (e) => { if (b.type === 'focus' && dragBlock && dragBlock !== b.id) { e.preventDefault(); row.classList.add('drop-target'); } },
      ondragleave: () => row.classList.remove('drop-target'),
      ondrop: (e) => { // intercambia las tareas de los dos bloques y los fija
        e.preventDefault();
        const src = dragBlock;
        updateBlocks((bs) => {
          const a = bs.find((x) => x.id === src), c = bs.find((x) => x.id === b.id);
          if (a && c) { [a.taskId, c.taskId] = [c.taskId, a.taskId]; [a.listId, c.listId] = [c.listId, a.listId]; a.pinned = c.pinned = true; }
          return bs;
        });
      }
    },
    h('span', { class: 'time' }, time.msToHm(b.start) + '–' + time.msToHm(b.end)),
    h('span', { class: 'grow' + (done ? ' resolved' : '') }, label, l ? h('span', { class: 'muted small' }, ' · ' + l.name) : null),
    b.type === 'focus' ? [
      T.timer ? h('button', { class: 'icon-btn', 'aria-label': 'Empezar este bloque con el temporizador', title: 'Empezar', onclick: () => T.timer.startBlock(b) }, '▶') : null,
      t ? h('button', { class: 'icon-btn', 'aria-label': 'Abrir tarea', title: 'Abrir tarea', onclick: () => T.app.selectTask(t.id) }, '↗') : null,
      h('button', { class: 'icon-btn', 'aria-label': 'Cambiar tarea', title: 'Cambiar tarea', onclick: () => changeTask(b) }, '✎'),
      h('button', { class: 'icon-btn', 'aria-label': b.pinned ? 'Desfijar bloque' : 'Fijar bloque', title: b.pinned ? 'Desfijar' : 'Fijar (se conserva al replanificar)', onclick: () => updateBlocks((bs) => bs.map((x) => (x.id === b.id ? Object.assign(x, { pinned: !x.pinned }) : x))) }, b.pinned ? '📌' : '📍')
    ] : null,
    b.type === 'event' && t ? h('button', { class: 'icon-btn', 'aria-label': 'Abrir evento', title: 'Abrir evento (hora fija)', onclick: () => T.app.selectTask(t.id) }, '↗') : null,
    b.type === 'event' ? null : h('button', { class: 'icon-btn', 'aria-label': 'Quitar bloque', title: 'Quitar', onclick: () => updateBlocks((bs) => bs.filter((x) => x.id !== b.id)) }, '✕'));
    return row;
  }

  function timeline(p, onlyDate) {
    const days = {};
    p.blocks.forEach((b) => { (days[b.date] = days[b.date] || []).push(b); });
    return Object.keys(days).sort().filter((d) => !onlyDate || d === onlyDate).map((d) => {
      const focusMin = days[d].filter((b) => b.type === 'focus').reduce((s, b) => s + (b.end - b.start) / 60000, 0);
      return h('div', { class: 'timeline-day' }, h('h3', null, time.relativeDayLabel(d) + ' ', h('span', { class: 'muted small' }, time.formatDuration(focusMin) + ' de foco')), days[d].map(blockRow));
    });
  }

  function planCard(p) {
    if (!p) return h('div', { class: 'card' }, h('p', { class: 'empty' }, 'Aún no hay plan. Define tu disponibilidad y pulsa «Generar plan».'));
    const listName = (id) => (T.store.get(id) || { name: '?' }).name;
    const unsched = p.unscheduled.filter((u) => T.store.get(u.taskId));
    return h('div', { class: 'card' },
      h('div', { class: 'row' }, h('h2', { style: { margin: 0 } }, 'Plan'), h('span', { class: 'muted small' },
        T.planner.METHODS[p.method].label + ' · ' + (p.horizon === 'today' ? 'hoy' : '7 días') + ' · generado ' + new Date(p.createdAt).toLocaleString()), h('span', { class: 'grow' }),
        h('button', { class: 'btn', onclick: replanRest, title: 'Conserva los bloques fijados (📌) y recalcula el resto desde ahora' }, '↻ Replanificar el resto'),
        p.atRisk && p.atRisk.length ? h('button', { class: 'btn', onclick: () => generate({ fixedBlocks: p.blocks.filter((b) => b.pinned && b.end > Date.now()), prioritize: p.atRisk }) }, 'Aplicar propuesta (priorizar deadlines)') : null,
        h('button', { class: 'btn btn-danger', onclick: () => T.store.deletePlan(PLAN_ID) }, 'Borrar plan')),
      p.warnings.length ? h('ul', { class: 'warning-list' }, p.warnings.map((w) => h('li', null, '⚠ ' + w))) : null,
      p.quotas.length ? h('table', { class: 'table', style: { margin: '.5rem 0' } }, h('thead', null, h('tr', null, h('th', null, 'Cuota por lista'), h('th', { class: 'num' }, 'Mínimo'), h('th', { class: 'num' }, 'Asignado'))),
        h('tbody', null, p.quotas.map((q) => h('tr', null, h('td', null, listName(q.listId)), h('td', { class: 'num' }, time.formatDuration(q.targetMin)), h('td', { class: 'num' }, time.formatDuration(q.assignedMin)))))) : null,
      h('p', { class: 'muted small' }, 'Arrastra un bloque sobre otro para intercambiar tareas. Los bloques editados quedan fijados.'),
      timeline(p),
      unsched.length ? h('details', null, h('summary', null, 'Sin programar (' + unsched.length + ')'),
        h('ul', null, unsched.map((u) => h('li', null, h('a', { href: 'javascript:void 0', onclick: () => T.app.selectTask(u.taskId) }, T.store.get(u.taskId).title),
          h('span', { class: 'muted small' }, ' — ' + REASONS[u.reason] + (u.remainingMin ? ' · faltan ' + time.formatDuration(u.remainingMin) : '')))))) : null);
  }

  function methodCard() {
    const s = T.store.getState().settings.planner;
    const set = (patch) => T.store.updateSettings({ planner: patch });
    const num = (id, label, key, min, max, step) => h('label', { class: 'field' }, h('span', null, label),
      h('input', { id, class: 'input', type: 'number', min, max, step: step || 1, value: s[key], onchange: (e) => set({ [key]: Math.max(min, +e.target.value || min) }) }));
    const fixed = T.planner.METHODS[s.method].fixed;
    const lists = T.store.getState().lists;
    const warn = T.planner.quotaWarnings(lists, weekFreeFrom(Date.now()));
    return h('div', { class: 'card stack' },
      h('h2', null, 'Generar plan'),
      h('div', { class: 'field-grid' },
        h('label', { class: 'field' }, h('span', null, 'Método'), h('select', { id: 'pl-method', class: 'input', onchange: (e) => set(Object.assign({ method: e.target.value }, T.planner.METHODS[e.target.value].preset)) },
          options(Object.keys(T.planner.METHODS).map((k) => [k, T.planner.METHODS[k].label]), s.method))),
        h('label', { class: 'field' }, h('span', null, 'Horizonte'), h('select', { id: 'pl-horizon', class: 'input', onchange: (e) => set({ horizon: e.target.value }) },
          options([['today', 'Hoy'], ['week', 'Próximos 7 días']], s.horizon)))),
      fixed ? h('div', { class: 'field-grid' }, num('pl-focus', 'Foco (min)', 'focusMin', 5, 180), num('pl-short', 'Descanso corto (min)', 'shortBreakMin', 0, 60),
        num('pl-long', 'Descanso largo (min)', 'longBreakMin', 0, 90), num('pl-every', 'Descanso largo cada', 'longBreakEvery', 1, 12))
        : h('div', { class: 'field-grid' }, num('pl-max', 'Bloque máximo (min)', 'blockMaxMin', 10, 480), num('pl-ratio', 'Descanso proporcional', 'breakRatio', 0, 1, 0.05)),
      s.method === 'flowtime' ? h('p', { class: 'muted small' }, 'Flowtime: el temporizador cuenta hacia arriba y propone un descanso de ≈ 1/5 del tiempo trabajado.') : null,
      warn.length ? h('ul', { class: 'warning-list' }, warn.map((w) => h('li', null, '⚠ ' + w))) : null,
      h('div', { class: 'row' }, h('button', { id: 'pl-generate', class: 'btn btn-primary', onclick: () => generate() }, '⚡ Generar plan')),
      nowBox());
  }

  // «Siguiente tarea ahora»: el tiempo disponible acaba en el fin de la franja o en el próximo evento
  function nextEventStart(now) {
    const ev = T.selectors.eventsBetween(now, Infinity).map((t) => model.eventRange(t).start).filter((ms) => ms > now);
    return ev.length ? ev[0] : Infinity;
  }
  function nowBox() {
    const s = T.store.getState();
    const now = Date.now();
    const slot = T.availability.freeSlots(s.availability, now - 1, time.addDaysMs(time.startOfDay(now), 1)).find((x) => x.start <= now && x.end > now);
    const minutesInput = h('input', { id: 'pl-now-min', class: 'input', type: 'number', min: 5, step: 5, value: slot ? Math.max(0, Math.floor((Math.min(slot.end, nextEventStart(now)) - now) / 60000)) : 30, style: { width: '90px' }, 'aria-label': 'Minutos disponibles' });
    const out = h('div');
    const suggest = () => {
      const r = T.planner.suggestNow(s.tasks, T.selectors.scores(), +minutesInput.value || 30, s.settings.planner.defaultEstimateMin);
      mount(out, r ? h('div', { class: 'block', style: { '--list-color': (T.store.get(r.task.listId) || {}).color } },
        h('span', { class: 'grow' }, h('strong', null, r.task.title), h('span', { class: 'muted small' }, ' · ' + time.formatDuration(r.minutes) + (r.completes ? ' (la terminas)' : ' (avanzas)'))),
        T.timer ? h('button', { class: 'btn btn-sm btn-primary', onclick: () => T.timer.startTask(r.task.id, r.minutes) }, '▶ Empezar') : null,
        h('button', { class: 'btn btn-sm', onclick: () => T.app.selectTask(r.task.id) }, 'Abrir')) : h('p', { class: 'muted' }, 'No hay ninguna tarea ejecutable que quepa.'));
    };
    return h('div', { class: 'stack', style: { borderTop: '1px solid var(--border)', paddingTop: '.75rem' } },
      h('h3', null, '⏱ Siguiente tarea ahora'),
      h('div', { class: 'row' }, 'Tengo', minutesInput, 'min', h('button', { id: 'pl-now', class: 'btn', onclick: suggest }, 'Sugerir'),
        h('span', { class: 'muted small' }, slot ? (nextEventStart(now) < slot.end ? '(hasta tu próximo evento)' : '(hasta el fin de tu franja libre actual)') : '')), out);
  }

  function render(el) {
    const timerCard = h('div');
    const avCard = h('div', { class: 'card' });
    mount(el, h('div', { class: 'view-header' }, h('h1', null, '🗓️ Planificador')),
      timerCard,
      h('div', { class: 'two-col', style: { marginBottom: '1rem' } }, methodCard(), avCard),
      planCard(currentPlan()));
    T.availabilityEditor.render(avCard);
    if (T.timer) T.timer.renderCard(timerCard);
  }

  // «Mi día»: bloques del plan de hoy
  function todayPlan() {
    const p = currentPlan();
    if (!p) return null;
    const today = time.todayISO();
    if (!p.blocks.some((b) => b.date === today && b.end > Date.now())) return null;
    return h('details', { class: 'card', style: { marginBottom: '1rem' }, open: true }, h('summary', null, h('strong', null, '🗓️ Plan de hoy')), timeline(Object.assign({}, p, { blocks: p.blocks.filter((b) => b.end > Date.now()) }), today));
  }

  T.views.planner = { render, title: () => 'Planificador' };
  T.views.myDay.extras.push(todayPlan);
  T.plannerView = { generate, replanRest, currentPlan, PLAN_ID };
})();
