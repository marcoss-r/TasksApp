// Panel lateral de detalle de tarea.
(function () {
  'use strict';
  const T = window.TaskMap;
  const { h, mount, options } = T.dom;
  const { time, model } = T;

  // Markdown ligero y seguro: **negrita**, *cursiva*, `código`, [texto](https://…), listas «- »
  function mdLite(text) {
    const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const inline = (s) => esc(s)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    let html = '', inList = false;
    for (const line of (text || '').split('\n')) {
      const m = /^\s*[-*]\s+(.*)$/.exec(line);
      if (m) { if (!inList) { html += '<ul>'; inList = true; } html += '<li>' + inline(m[1]) + '</li>'; continue; }
      if (inList) { html += '</ul>'; inList = false; }
      html += line.trim() ? '<p>' + inline(line) + '</p>' : '';
    }
    return html + (inList ? '</ul>' : '');
  }

  // Secciones que añaden otras fases: fn(task) → nodo
  const sections = [];
  const topSections = []; // se muestran justo tras los campos principales (p. ej. Tiempo)
  const upd = (task, patch) => T.store.updateTask(task.id, patch);

  function section(title, ...kids) { return h('div', { class: 'detail-section' }, h('h3', null, title), ...kids); }

  function checklist(task) {
    const add = h('input', { id: 'td-check-add', class: 'input', placeholder: 'Añadir paso…', 'aria-label': 'Añadir paso a la checklist',
      onkeydown: (e) => { if (e.key === 'Enter' && add.value.trim()) { upd(task, { checklist: task.checklist.concat([model.createChecklistItem(add.value)]) }); add.value = ''; } } });
    return section('Checklist' + (task.checklist.length ? ' (' + task.checklist.filter((c) => c.done).length + '/' + task.checklist.length + ')' : ''),
      task.checklist.map((c) => h('div', { class: 'item-row' },
        h('input', { type: 'checkbox', checked: c.done, 'aria-label': 'Hecho: ' + c.text, onchange: (e) => upd(task, { checklist: task.checklist.map((x) => x.id === c.id ? Object.assign({}, x, { done: e.target.checked }) : x) }) }),
        h('input', { id: 'td-chk-' + c.id, class: 'input grow' + (c.done ? ' resolved' : ''), value: c.text, 'aria-label': 'Texto del paso',
          onchange: (e) => upd(task, { checklist: task.checklist.map((x) => x.id === c.id ? Object.assign({}, x, { text: e.target.value }) : x) }) }),
        h('button', { class: 'icon-btn', 'aria-label': 'Quitar paso', onclick: () => upd(task, { checklist: task.checklist.filter((x) => x.id !== c.id) }) }, '✕'))),
      add);
  }

  function deadlineInputs(task) {
    const d = task.deadline ? task.deadline.slice(0, 10) : '';
    const t = time.hasTime(task.deadline) ? task.deadline.slice(11, 16) : '';
    const date = h('input', { id: 'td-deadline', class: 'input', type: 'date', value: d, 'aria-label': 'Fecha límite' });
    const hour = h('input', { id: 'td-deadline-time', class: 'input', type: 'time', value: t, 'aria-label': 'Hora límite (opcional)', disabled: !d });
    const apply = () => upd(task, { deadline: date.value ? date.value + (hour.value ? 'T' + hour.value : '') : null });
    date.addEventListener('change', apply); hour.addEventListener('change', apply);
    return h('div', { class: 'field-grid' }, h('label', { class: 'field' }, h('span', null, 'Fecha límite'), date), h('label', { class: 'field' }, h('span', null, 'Hora (opcional)'), hour));
  }

  // Evento: fecha, inicio y fin (mismo día)
  function eventInputs(task) {
    const r = model.eventRange(task);
    const date = h('input', { id: 'td-ev-date', class: 'input', type: 'date', value: (task.eventStart || '').slice(0, 10), 'aria-label': 'Fecha del evento' });
    const start = h('input', { id: 'td-ev-start', class: 'input', type: 'time', value: (task.eventStart || '').slice(11, 16), 'aria-label': 'Hora de inicio' });
    const end = h('input', { id: 'td-ev-end', class: 'input', type: 'time', value: r ? time.msToHm(r.end) : '', 'aria-label': 'Hora de fin' });
    const apply = () => {
      if (!date.value || !start.value) return T.toast.error('El evento necesita fecha y hora de inicio');
      if (end.value && end.value <= start.value) return T.toast.error('La hora de fin debe ser posterior al inicio');
      const patch = { eventStart: date.value + 'T' + start.value, eventEnd: end.value ? date.value + 'T' + end.value : null };
      if (!checkConflicts(Object.assign({}, task, patch))) { T.app.refresh(); return; }
      upd(task, patch);
    };
    [date, start, end].forEach((x) => x.addEventListener('change', apply));
    return h('div', null,
      h('div', { class: 'field-grid', style: { gridTemplateColumns: '1.4fr 1fr 1fr' } },
        h('label', { class: 'field' }, h('span', null, '📅 Fecha'), date), h('label', { class: 'field' }, h('span', null, 'Inicio'), start), h('label', { class: 'field' }, h('span', null, 'Fin'), end)),
      h('p', { class: 'muted small' }, 'Evento con hora fija: el planificador deja libre este hueco. Sus dependencias son la preparación y heredan como fecha límite el inicio del evento.'));
  }

  // Los eventos no pueden coincidir: avisa y devuelve false si el rango choca con otro evento
  function checkConflicts(candidate) {
    const clash = model.eventConflicts(T.store.getState().tasks, candidate);
    if (!clash.length) return true;
    T.modal.open({ title: 'Los eventos no pueden coincidir', body: h('div', null,
      h('p', null, '«' + candidate.title + '» se solaparía con:'),
      h('ul', null, clash.map((c) => h('li', null, '📅 ' + c.title + ' · ' + T.selectors.eventWhen(c)))),
      h('p', { class: 'muted small' }, 'Elige otra hora o mueve primero el otro evento.')) });
    return false;
  }

  function convert(task) {
    if (model.isEvent(task)) {
      upd(task, { kind: 'task', deadline: task.eventStart || null, priority: 5 });
      return;
    }
    const base = task.deadline && time.hasTime(task.deadline) ? task.deadline : (task.deadline || time.todayISO()) + 'T' + time.msToHm(Math.ceil(Date.now() / 3600000) * 3600000);
    const startMs = time.parseISODate(base).getTime();
    const patch = { kind: 'event', eventStart: base, eventEnd: time.toISODateTime(new Date(startMs + (task.estimateMin || 60) * 60000)), deadline: null, pinned: false, priority: null };
    if (!checkConflicts(Object.assign({}, task, patch))) return;
    upd(task, patch);
  }

  function render(el, taskId) {
    const task = T.store.get(taskId);
    if (!task || !task.listId) { T.ui.selectedTaskId = null; el.classList.add('hidden'); return mount(el); }
    const lists = T.store.getState().lists;
    const today = time.todayISO();
    const descPreview = h('div', { class: 'small', html: mdLite(task.description) });
    mount(el,
      h('div', { class: 'row' },
        h('button', { class: 'check' + (task.status === 'done' ? ' on' : ''), 'aria-label': task.status === 'done' ? 'Marcar como pendiente' : 'Marcar como hecha', onclick: () => T.toggleTask(task) }, task.status === 'done' ? '✓' : ''),
        h('input', { id: 'td-title', class: 'input grow', value: task.title, 'aria-label': 'Título', style: { fontWeight: 600, fontSize: '1.05rem' },
          onchange: (e) => upd(task, { title: e.target.value.trim() || task.title }) }),
        h('button', { class: 'icon-btn', 'aria-label': 'Cerrar panel (Esc)', title: 'Cerrar (Esc)', onclick: () => T.app.selectTask(null) }, '✕')),
      h('div', { class: 'row', style: { marginTop: '.5rem' } },
        h('button', { class: 'btn btn-sm', onclick: () => upd(task, { myDay: task.myDay === today ? null : today }) }, task.myDay === today ? '☀️ Quitar de Mi día' : '☀️ Añadir a Mi día'),
        model.isEvent(task) ? null : h('button', { class: 'btn btn-sm', onclick: () => upd(task, { pinned: !task.pinned }) }, task.pinned ? '📌 Desfijar' : '📌 Fijar arriba'),
        h('button', { class: 'btn btn-sm', onclick: () => convert(task) }, model.isEvent(task) ? '☑ Convertir en tarea' : '📅 Convertir en evento')),
      h('div', { class: 'detail-section field-grid' },
        h('label', { class: 'field' }, h('span', null, 'Lista'), h('select', { id: 'td-list', class: 'input', onchange: (e) => upd(task, { listId: e.target.value }) },
          options(lists.map((l) => [l.id, (l.icon ? l.icon + ' ' : '') + l.name]), task.listId))),
        model.isEvent(task)
          ? h('label', { class: 'field' }, h('span', null, 'Prioridad'), h('input', { id: 'td-priority', class: 'input', value: '–', disabled: true, title: 'Los eventos no tienen prioridad: son fijos e inevitables' }))
          : h('label', { class: 'field' }, h('span', null, 'Prioridad'), h('select', { id: 'td-priority', class: 'input', onchange: (e) => upd(task, { priority: +e.target.value }) },
            options(T.listForm.PRIORITIES, task.priority))),
        h('label', { class: 'field' }, h('span', null, 'Estado'), h('select', { id: 'td-status', class: 'input', onchange: (e) => upd(task, { status: e.target.value }) },
          options(model.STATUSES.map((s) => [s, model.STATUS_LABELS[s]]), task.status))),
        h('label', { class: 'field' }, h('span', null, 'Energía'), h('select', { id: 'td-energy', class: 'input', onchange: (e) => upd(task, { energy: e.target.value }) },
          options(model.ENERGIES.map((s) => [s, model.ENERGY_LABELS[s]]), task.energy)))),
      topSections.map((fn) => fn(task)),
      h('div', { class: 'detail-section' }, model.isEvent(task) ? eventInputs(task) : deadlineInputs(task)),
      h('div', { class: 'detail-section row' },
        h('label', { class: 'row' }, h('input', { id: 'td-split', type: 'checkbox', checked: task.splittable, onchange: (e) => upd(task, { splittable: e.target.checked }) }), 'Se puede repartir en varias sesiones')),
      h('label', { class: 'field detail-section' }, h('span', null, 'Etiquetas (separadas por comas)'),
        h('input', { id: 'td-tags', class: 'input', value: task.tags.join(', '), onchange: (e) => upd(task, { tags: e.target.value.split(',').map((s) => s.trim().replace(/^#/, '')).filter(Boolean) }) })),
      h('label', { class: 'field detail-section' }, h('span', null, 'Descripción (Markdown ligero)'),
        h('textarea', { id: 'td-desc', class: 'input', value: task.description, onchange: (e) => upd(task, { description: e.target.value }) })),
      task.description ? descPreview : null,
      sections.map((fn) => fn(task)),
      checklist(task),
      h('div', { class: 'detail-section muted small' },
        'Creada ' + new Date(task.createdAt).toLocaleString() + (task.completedAt ? ' · completada ' + new Date(task.completedAt).toLocaleString() : '')),
      h('div', { class: 'detail-section' }, h('button', { class: 'btn btn-danger', onclick: () => {
        const undo = T.store.deleteTask(task.id);
        T.app.selectTask(null);
        T.toast.show('Tarea borrada', { action: { label: 'Deshacer', fn: () => T.store.restore(undo) } });
      } }, '🗑 Borrar tarea')));
  }

  T.views.taskDetail = { render, sections, topSections, section, mdLite };
})();
