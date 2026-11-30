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
    const blocked = !done && T.selectors.isBlocked ? T.selectors.isBlocked(task) : false;
    const chips = [h('span', { class: 'chip', title: 'Prioridad de la tarea' }, 'P' + task.priority)];
    if (task.pinned) chips.push(h('span', { class: 'chip chip-ok', title: 'Fijada arriba' }, T.icon('pin'), 'fijada'));
    if (opts.showList && list) chips.push(h('span', { class: 'chip', style: { color: list.color }, title: 'Lista' }, h('span', { class: 'swatch', style: { background: list.color, width: '8px', height: '8px', marginRight: '.2rem' } }), list.name));
    if (task.deadline) chips.push(h('span', { class: 'chip ' + T.selectors.deadlineClass(task), title: 'Fecha límite' }, T.icon('calendar'), time.relativeDayLabel(task.deadline)));
    const tc = timeChip(task, done);
    if (tc) chips.push(tc);
    if (blocked) chips.push(h('span', { class: 'chip chip-danger', title: T.selectors.blockReasons(task).join('\n') }, T.icon('blocked'), 'bloqueada'));
    if (task.dependsOn.length) chips.push(h('span', { class: 'chip', title: 'Dependencias' }, T.icon('link'), task.dependsOn.length));
    if (task.checklist.length) chips.push(h('span', { class: 'chip' }, T.icon('checklist'), task.checklist.filter((c) => c.done).length + '/' + task.checklist.length));
    task.tags.forEach((t) => chips.push(h('span', { class: 'chip' }, '#' + t)));
    if (task.status === 'doing') chips.push(h('span', { class: 'chip chip-ok' }, 'En curso'));
    if (task.status === 'cancelled') chips.push(h('span', { class: 'chip' }, 'Cancelada'));
    const scoreEl = !done && T.selectors.scoreBadge ? T.selectors.scoreBadge(task) : null;
    const li = h('li', {
      class: 'task-row' + (done ? ' done' : '') + (blocked ? ' blocked' : '') + (T.ui.selectedTaskId === task.id ? ' selected' : ''),
      style: { '--list-color': list ? list.color : '' }, tabindex: '0', 'aria-label': task.title + (done ? ' (hecha)' : '') + (blocked ? ' (bloqueada)' : ''),
      dataset: { taskId: task.id },
      onclick: () => T.app.selectTask(task.id),
      onkeydown: (e) => { if (e.key === 'Enter' && e.target === li) T.app.selectTask(task.id); }
    },
    h('button', { class: 'check' + (task.status === 'done' ? ' on' : ''), 'aria-label': task.status === 'done' ? 'Marcar como pendiente' : 'Marcar como hecha', title: task.status === 'done' ? 'Deshacer' : 'Completar',
      onclick: (e) => { e.stopPropagation(); toggle(task); } }, task.status === 'done' ? T.icon('check') : null),
    h('div', { class: 'task-main' }, h('div', { class: 'task-title' }, task.title), h('div', { class: 'task-meta' }, chips)),
    scoreEl);
    li.style.setProperty('--list-color', list ? list.color : '');
    return li;
  }

  // «dedicado / estimado · quedan X» (o «+X» si se ha excedido)
  function timeChip(task, done) {
    const est = task.estimateMin, spent = task.spentMin || 0, f = time.formatDuration;
    if (est == null && !spent) return null;
    if (est == null) return h('span', { class: 'chip', title: 'Dedicado (sin estimación)' }, T.icon('timer'), f(spent) + ' dedicados');
    const rest = est - spent;
    const tail = spent && !done ? (rest >= 0 ? ' · quedan ' + f(rest) : ' · +' + f(-rest)) : '';
    return h('span', { class: 'chip' + (rest < 0 ? ' chip-warn' : ''), title: 'Dedicado / estimado' + (tail ? ' · restante' : '') },
      T.icon('timer'), (spent ? f(spent) + ' / ' : '') + f(est) + tail);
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
      h('h1', null, list.name),
      h('span', { class: 'chip', title: 'Prioridad de la lista' }, 'P' + list.priority),
      h('span', { class: 'grow' }),
      h('button', { class: 'btn', onclick: () => T.listForm.open(list) }, T.icon('pencil'), 'Editar lista'),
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
    const groupBy = T.prefs.get('groupBy', 'none');
    const all = T.store.tasksOf(list.id);
    const active = T.selectors.sortTasks(all.filter(model.isActive));
    const finished = all.filter(model.isFinished).sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
    let content;
    if (groupBy === 'status') {
      content = ['doing', 'todo', 'done', 'cancelled'].map((s) => {
        const ts = (s === 'doing' || s === 'todo' ? active : finished).filter((t) => t.status === s);
        return ts.length ? section('st_' + s, model.STATUS_LABELS[s] + ' (' + ts.length + ')', taskList(ts), s === 'doing' || s === 'todo') : null;
      });
    } else {
      content = [taskList(active, { empty: all.length ? 'Todo hecho' : 'Añade la primera tarea con el campo de arriba.' }),
        finished.length ? section('finished', 'Completadas (' + finished.length + ')', taskList(finished), false) : null];
    }
    mount(el, header, tabs,
      T.taskForm.quickAdd(list.id),
      h('div', { class: 'row', style: { marginBottom: '.6rem' } },
        h('label', { class: 'row small' }, 'Agrupar: ', h('select', { id: 'lv-group', class: 'input', style: { width: 'auto' }, onchange: (e) => { T.prefs.set('groupBy', e.target.value); T.app.refresh(); } },
          options([['none', 'Sin agrupar'], ['status', 'Por estado']], groupBy))),
        h('span', { class: 'muted small' }, active.length + ' pendientes · ' + finished.length + ' completadas')),
      content);
  }

  // Sección plegable; su estado (abierta/cerrada) se recuerda en las preferencias de interfaz
  function section(key, title, body, openByDefault) {
    const state = T.prefs.get('openGroups', {}) || {};
    const isOpen = key in state ? !!state[key] : openByDefault;
    return h('details', { class: 'group', dataset: { group: key }, open: isOpen,
      ontoggle: (e) => { const st = Object.assign({}, T.prefs.get('openGroups', {}) || {}); st[key] = e.target.open; T.prefs.set('openGroups', st); } },
      h('summary', { class: 'group-title' }, title), body);
  }

  T.views.list = { render, title: (p) => { const l = T.store.get(p.id); return l ? l.name : 'Lista'; } };
  T.taskRow = taskRow;
  T.taskList = taskList;
  T.toggleTask = toggle;
})();
