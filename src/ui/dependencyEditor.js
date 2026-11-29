// Secciones del panel de detalle: dependencias (con búsqueda entre listas) y bloqueos externos.
(function () {
  'use strict';
  const T = window.TaskMap;
  const { h, mount } = T.dom;
  const { model, time } = T;
  const D = T.views.taskDetail;

  function taskLabel(t) {
    const l = T.store.get(t.listId);
    return [h('span', { class: 'swatch', style: { background: l ? l.color : '#999' } }), ' ', h('span', { class: model.isFinished(t) ? 'resolved' : '' }, t.title),
      l ? h('span', { class: 'muted small' }, ' · ' + l.name) : null];
  }

  function depSearch(task) {
    const dropdown = h('div', { class: 'dropdown hidden', role: 'listbox' });
    const input = h('input', { id: 'td-dep-search', class: 'input', placeholder: 'Buscar tarea de cualquier lista…', autocomplete: 'off', 'aria-label': 'Añadir dependencia: buscar tarea',
      oninput: () => {
        const q = input.value.trim();
        if (!q) { dropdown.classList.add('hidden'); return; }
        const tasks = T.store.getState().tasks;
        const results = T.selectors.search(q).filter((t) => t.id !== task.id && !task.dependsOn.includes(t.id)).slice(0, 8);
        mount(dropdown, results.length ? results.map((t) => {
          const cycle = T.graph.wouldCreateCycle(tasks, task.id, t.id);
          return h('button', { type: 'button', role: 'option', disabled: !!cycle, title: cycle ? 'Crearía un ciclo' : 'Añadir como dependencia',
            onclick: () => pick(task, t.id) }, taskLabel(t), cycle ? h('span', { class: 'chip chip-danger' }, ' ciclo') : null);
        }) : h('div', { class: 'muted small', style: { padding: '.4rem .6rem' } }, 'Sin resultados'));
        dropdown.classList.remove('hidden');
      },
      onkeydown: (e) => {
        if (e.key === 'Escape') { e.stopPropagation(); input.value = ''; dropdown.classList.add('hidden'); }
        if (e.key === 'ArrowDown') { const b = dropdown.querySelector('button:not([disabled])'); if (b) { e.preventDefault(); b.focus(); } }
      } });
    return h('div', { class: 'search-box' }, input, dropdown);
  }

  function pick(task, depId) {
    const r = T.store.addDependency(task.id, depId);
    if (!r.ok) T.modal.open({ title: 'Dependencia rechazada', body: h('p', null, r.message) });
  }

  function dependencies(task) {
    const byId = T.selectors.taskIndex();
    const dependents = T.selectors.dependentsOf(task.id).map((id) => byId.get(id)).filter(Boolean);
    return D.section('Dependencias (' + task.dependsOn.length + ')',
      h('p', { class: 'muted small' }, 'Tareas que deben terminarse antes que esta.'),
      task.dependsOn.map((id) => {
        const d = byId.get(id);
        if (!d) return null;
        return h('div', { class: 'item-row' },
          model.isFinished(d) ? T.icon('check', 'ico-gray') : T.icon('clock', 'ico-gray'),
          h('a', { href: 'javascript:void 0', class: 'grow', onclick: () => T.app.selectTask(d.id) }, taskLabel(d)),
          h('button', { class: 'icon-btn', 'aria-label': 'Quitar dependencia ' + d.title, onclick: () => T.store.removeDependency(task.id, d.id) }, T.icon('close')));
      }),
      depSearch(task),
      dependents.length ? h('div', { style: { marginTop: '.5rem' } }, h('div', { class: 'muted small' }, 'Bloquea a:'),
        dependents.map((t) => h('div', { class: 'item-row' }, T.icon('arrowRight', 'ico-gray'), h('a', { href: 'javascript:void 0', onclick: () => T.app.selectTask(t.id) }, taskLabel(t))))) : null);
  }

  function setBlocker(task, id, patch) {
    T.store.updateTask(task.id, { blockers: task.blockers.map((b) => (b.id === id ? Object.assign({}, b, patch) : b)) });
  }

  function blockers(task) {
    const text = h('input', { id: 'td-blk-text', class: 'input', placeholder: 'Esperando respuesta de…', 'aria-label': 'Nuevo bloqueo' });
    const review = h('input', { id: 'td-blk-review', class: 'input', type: 'date', 'aria-label': 'Fecha de revisión (opcional)', title: 'Fecha de revisión (opcional)', style: { width: '150px' } });
    const addBlocker = () => {
      if (!text.value.trim()) return;
      T.store.updateTask(task.id, { blockers: task.blockers.concat([model.createBlocker(text.value, time.todayISO(), review.value || null)]) });
    };
    text.addEventListener('keydown', (e) => { if (e.key === 'Enter') addBlocker(); });
    const open = task.blockers.filter((b) => !b.resolved).length;
    return D.section('Bloqueos externos' + (open ? ' (' + open + ' sin resolver)' : ''),
      task.blockers.map((b) => h('div', { class: 'item-row' },
        h('input', { type: 'checkbox', checked: b.resolved, 'aria-label': 'Resuelto: ' + b.text, title: 'Resuelto',
          onchange: (e) => setBlocker(task, b.id, { resolved: e.target.checked, resolvedAt: e.target.checked ? model.timestamp() : null }) }),
        h('div', { class: 'grow' }, h('div', { class: b.resolved ? 'resolved' : '' }, T.icon('blocked'), b.text),
          h('div', { class: 'muted small' }, 'desde ' + time.formatDateEs(b.since), ' · revisar: ',
            h('input', { type: 'date', class: 'input', value: b.reviewDate || '', style: { width: '140px', padding: '0 .3rem' }, 'aria-label': 'Fecha de revisión',
              onchange: (e) => setBlocker(task, b.id, { reviewDate: e.target.value || null }) }))),
        h('button', { class: 'icon-btn', 'aria-label': 'Borrar bloqueo', onclick: () => T.store.updateTask(task.id, { blockers: task.blockers.filter((x) => x.id !== b.id) }) }, T.icon('close')))),
      h('div', { class: 'row' }, h('div', { class: 'grow' }, text), review, h('button', { class: 'btn', onclick: addBlocker }, 'Añadir')));
  }

  // «Mi día»: bloqueos cuya fecha de revisión ha llegado
  function reviewBlock() {
    const items = T.selectors.blockersToReview();
    if (!items.length) return null;
    return h('div', { class: 'card', style: { marginBottom: '1rem' } },
      h('h3', null, T.icon('blocked'), ' Revisar bloqueo (' + items.length + ')'),
      items.map(({ task, blocker }) => h('div', { class: 'item-row' },
        h('div', { class: 'grow' }, h('strong', null, blocker.text), h('span', { class: 'muted small' }, ' · ', task.title)),
        h('button', { class: 'btn btn-sm', onclick: () => setBlocker(task, blocker.id, { resolved: true, resolvedAt: model.timestamp() }) }, 'Resuelto'),
        h('button', { class: 'btn btn-sm', onclick: () => setBlocker(task, blocker.id, { reviewDate: time.addDays(time.todayISO(), 3) }) }, 'Revisar en 3 días'),
        h('button', { class: 'btn btn-sm', onclick: () => T.app.selectTask(task.id) }, 'Abrir'))));
  }

  D.sections.push(dependencies, blockers);
  T.views.myDay.extras.push(reviewBlock);
})();
