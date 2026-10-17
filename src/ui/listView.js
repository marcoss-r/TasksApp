// Vista de lista (pestañas Tareas | Mapa) y fila de tarea reutilizable.
(function () {
  'use strict';
  const T = window.TaskMap;
  const { h, mount, options } = T.dom;
  const { time, model } = T;

  // Fila de tarea. opts: { showList }
  function taskRow(task, opts) {
    opts = opts || {};
    const list = T.store.get(task.listId);
    const done = model.isFinished(task);
    const isEv = model.isEvent(task);
    const blocked = !done && !isEv && T.selectors.isBlocked ? T.selectors.isBlocked(task) : false;
    const chips = [];
    if (isEv) {
      const prep = done ? [] : T.graph.pendingDeps(task, T.selectors.taskIndex());
      chips.push(h('span', { class: 'chip chip-caution', title: 'Evento con fecha y hora fijas' }, '📅 Evento · ' + T.selectors.eventWhen(task)));
      if (prep.length) chips.push(h('span', { class: 'chip chip-warn', title: prep.map((p) => 'Preparar: ' + p.title).join('\n') }, '⚠ preparación pendiente (' + prep.length + ')'));
      if (done && task.status !== 'done' && task.status !== 'cancelled') chips.push(h('span', { class: 'chip' }, 'pasado'));
    }
    chips.push(isEv ? h('span', { class: 'chip', title: 'Los eventos no tienen prioridad: son fijos' }, 'P –')
      : h('span', { class: 'chip', title: 'Prioridad de la tarea' }, 'P' + task.priority));
    if (task.pinned) chips.push(h('span', { class: 'chip chip-ok', title: 'Fijada arriba' }, '📌 fijada'));
    if (opts.showList && list) chips.push(h('span', { class: 'chip', style: { color: list.color }, title: 'Lista' }, '■ ' + list.name));
    if (task.deadline && !isEv) chips.push(h('span', { class: 'chip ' + T.selectors.deadlineClass(task), title: 'Fecha límite' }, '📅 ' + time.relativeDayLabel(task.deadline)));
    const tc = isEv ? null : timeChip(task, done);
    if (tc) chips.push(tc);
    if (blocked) chips.push(h('span', { class: 'chip chip-danger', title: T.selectors.blockReasons(task).join('\n') }, '🔒 bloqueada'));
    if (task.dependsOn.length) chips.push(h('span', { class: 'chip', title: 'Dependencias' }, '🔗 ' + task.dependsOn.length));
    if (task.checklist.length) chips.push(h('span', { class: 'chip' }, '☑ ' + task.checklist.filter((c) => c.done).length + '/' + task.checklist.length));
    task.tags.forEach((t) => chips.push(h('span', { class: 'chip' }, '#' + t)));
    if (task.status === 'doing') chips.push(h('span', { class: 'chip chip-ok' }, 'En curso'));
    if (task.status === 'cancelled') chips.push(h('span', { class: 'chip' }, 'Cancelada'));
    const scoreEl = !done && !isEv && T.selectors.scoreBadge ? T.selectors.scoreBadge(task) : null;
    const li = h('li', {
      class: 'task-row' + (done ? ' done' : '') + (blocked ? ' blocked' : '') + (T.ui.selectedTaskId === task.id ? ' selected' : ''),
      style: { '--list-color': list ? list.color : '' }, tabindex: '0', 'aria-label': task.title + (done ? ' (hecha)' : '') + (blocked ? ' (bloqueada)' : ''),
      dataset: { taskId: task.id },
      onclick: () => T.app.selectTask(task.id),
      onkeydown: (e) => { if (e.key === 'Enter' && e.target === li) T.app.selectTask(task.id); }
    },
    h('button', { class: 'check' + (task.status === 'done' ? ' on' : ''), 'aria-label': task.status === 'done' ? 'Marcar como pendiente' : 'Marcar como hecha', title: task.status === 'done' ? 'Deshacer' : 'Completar',
      onclick: (e) => { e.stopPropagation(); toggle(task); } }, task.status === 'done' ? '✓' : ''),
    h('div', { class: 'task-main' }, h('div', { class: 'task-title' }, task.title), h('div', { class: 'task-meta' }, chips)),
    scoreEl);
    li.style.setProperty('--list-color', list ? list.color : '');
    return li;
  }

  // «⏱ dedicado / estimado · quedan X» (o «+X» si se ha excedido)
  function timeChip(task, done) {
    const est = task.estimateMin, spent = task.spentMin || 0, f = time.formatDuration;
    if (est == null && !spent) return null;
    if (est == null) return h('span', { class: 'chip', title: 'Dedicado (sin estimación)' }, '⏱ ' + f(spent) + ' dedicados');
    const rest = est - spent;
    const tail = spent && !done ? (rest >= 0 ? ' · quedan ' + f(rest) : ' · +' + f(-rest)) : '';
    return h('span', { class: 'chip' + (rest < 0 ? ' chip-warn' : ''), title: 'Dedicado / estimado' + (tail ? ' · restante' : '') },
      '⏱ ' + (spent ? f(spent) + ' / ' : '') + f(est) + tail);
  }

  function toggle(task) {
    const wasDone = task.status === 'done';
    T.store.toggleDone(task.id);
    if (!wasDone) T.toast.show('«' + task.title + '» completada', { action: { label: 'Deshacer', fn: () => T.store.updateTask(task.id, { status: 'todo' }) } });
  }

  function taskList(tasks, opts) {
    if (!tasks.length) return h('p', { class: 'empty' }, (opts && opts.empty) || 'No hay tareas.');
    return h('ul', { class: 'task-list' }, tasks.map((t) => taskRow(t, opts)));
  }

  function render(el, params) {
    const list = T.store.get(params.id);
    if (!list || !list.name) return mount(el, h('p', { class: 'empty' }, 'Lista no encontrada.'));
    const tab = params.tab || 'tasks';
    const header = h('div', { class: 'view-header' },
      h('span', { class: 'swatch', style: { background: list.color, width: '18px', height: '18px' } }),
      h('h1', null, (list.icon ? list.icon + ' ' : '') + list.name),
      h('span', { class: 'chip', title: 'Prioridad de la lista' }, 'P' + list.priority),
      h('span', { class: 'grow' }),
      h('button', { class: 'btn', onclick: () => T.taskForm.newEvent(list.id) }, '📅 Nuevo evento'),
      h('button', { class: 'btn', onclick: () => T.listForm.open(list) }, '✎ Editar lista'),
      h('button', { class: 'btn btn-danger', onclick: () => T.listForm.remove(list) }, 'Borrar'));
    const tabs = h('div', { class: 'tabs', role: 'tablist' },
      h('a', { class: 'tab' + (tab === 'tasks' ? ' active' : ''), role: 'tab', 'aria-selected': String(tab === 'tasks'), href: '#/list/' + list.id + '/tasks' }, 'Tareas'),
      h('a', { class: 'tab' + (tab === 'map' ? ' active' : ''), role: 'tab', 'aria-selected': String(tab === 'map'), href: '#/list/' + list.id + '/map' }, 'Mapa'));
    if (tab === 'map') {
      const body = h('div');
      mount(el, header, tabs, body);
      if (T.graphView) T.graphView.render(body, { scope: 'list', listId: list.id });
      else mount(body, h('p', { class: 'empty' }, 'El mapa estará disponible pronto.'));
      return;
    }
    const groupBy = T.prefs.get('groupBy', 'none'), showDone = T.prefs.get('showDone', false);
    const all = T.store.tasksOf(list.id);
    const active = T.selectors.sortTasks(all.filter((t) => model.isActive(t) && !model.isEvent(t)));
    const upcoming = T.selectors.eventsBetween(Date.now(), Infinity, list.id).filter((t) => model.isActive(t));
    const finished = all.filter(model.isFinished).sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
    let content;
    if (groupBy === 'status') {
      content = ['doing', 'todo'].map((s) => {
        const ts = active.filter((t) => t.status === s);
        return ts.length ? [h('h3', { class: 'group-title' }, model.STATUS_LABELS[s] + ' (' + ts.length + ')'), taskList(ts)] : null;
      });
    } else content = taskList(active, { empty: all.length ? 'Todo hecho 🎉' : 'Añade la primera tarea con el campo de arriba.' });
    mount(el, header, tabs,
      T.taskForm.quickAdd(list.id),
      upcoming.length ? [h('h3', { class: 'group-title' }, '📅 Próximos eventos (' + upcoming.length + ')'), taskList(upcoming)] : null,
      h('div', { class: 'row', style: { marginBottom: '.6rem' } },
        h('label', { class: 'row small' }, 'Agrupar: ', h('select', { id: 'lv-group', class: 'input', style: { width: 'auto' }, onchange: (e) => { T.prefs.set('groupBy', e.target.value); T.app.refresh(); } },
          options([['none', 'Sin agrupar'], ['status', 'Por estado']], groupBy))),
        h('label', { class: 'row small' }, h('input', { id: 'lv-done', type: 'checkbox', checked: showDone, onchange: (e) => { T.prefs.set('showDone', e.target.checked); T.app.refresh(); } }), 'Mostrar completadas'),
        h('span', { class: 'muted small' }, active.length + ' pendientes · ' + finished.length + ' completadas')),
      content,
      showDone && finished.length ? [h('h3', { class: 'group-title' }, 'Completadas (' + finished.length + ')'), taskList(finished)] : null);
  }

  T.views.list = { render, title: (p) => { const l = T.store.get(p.id); return l ? l.name : 'Lista'; } };
  T.taskRow = taskRow;
  T.taskList = taskList;
  T.toggleTask = toggle;
})();
