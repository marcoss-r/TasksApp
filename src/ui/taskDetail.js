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

  // Ajusta la altura de un textarea a su contenido (sin scroll interno)
  function autosize(el) { el.style.height = 'auto'; el.style.height = (el.scrollHeight + 2) + 'px'; }
  function autoTextarea(props) {
    const ta = h('textarea', Object.assign({ rows: 1 }, props, { class: (props.class || '') + ' autosize' }));
    ta.addEventListener('input', () => autosize(ta));
    requestAnimationFrame(() => autosize(ta));
    return ta;
  }

  // Descripción: una sola caja. Muestra el Markdown completo; al hacer clic se edita en el sitio y al salir se guarda.
  let descEdit = null; // { taskId, draft } mientras se edita
  function description(task) {
    if (descEdit && descEdit.taskId === task.id) {
      const ta = autoTextarea({ id: 'td-desc', class: 'input desc-edit', value: descEdit.draft, 'aria-label': 'Descripción (Markdown ligero)',
        placeholder: '**negrita**, *cursiva*, `código`, [enlace](https://…), listas con «- »',
        oninput: (e) => { descEdit.draft = e.target.value; },
        onkeydown: (e) => {
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); descEdit = null; T.app.refresh(); }
          else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ta.blur(); }
        },
        // Al volver a pintar el panel el foco pasa al textarea nuevo: solo se guarda si de verdad se ha salido
        onblur: () => setTimeout(() => { const a = document.activeElement; if (!(a && a.id === 'td-desc')) commitDesc(); }, 0) });
      return ta;
    }
    return h('div', { id: 'td-desc-view', class: 'input desc-view' + (task.description ? '' : ' muted'), tabindex: '0', role: 'button',
      'aria-label': 'Descripción (clic para editar)', title: 'Clic para editar',
      onclick: (e) => { if (!e.target.closest('a')) startDesc(task); },
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); startDesc(task); } },
      html: task.description ? mdLite(task.description) : 'Añadir descripción…' });
  }
  function startDesc(task) {
    descEdit = { taskId: task.id, draft: task.description || '' };
    T.app.refresh();
    requestAnimationFrame(() => requestAnimationFrame(() => { const ta = document.getElementById('td-desc'); if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } }));
  }
  function commitDesc() {
    if (!descEdit) return;
    const { taskId, draft } = descEdit;
    descEdit = null;
    const t = T.store.get(taskId);
    if (t && draft !== t.description) T.store.updateTask(taskId, { description: draft }); else T.app.refresh();
  }

  function checklist(task) {
    const add = h('input', { id: 'td-check-add', class: 'input', placeholder: 'Añadir paso…', 'aria-label': 'Añadir paso a la checklist',
      onkeydown: (e) => { if (e.key === 'Enter' && add.value.trim()) { upd(task, { checklist: task.checklist.concat([model.createChecklistItem(add.value)]) }); add.value = ''; } } });
    return section('Checklist' + (task.checklist.length ? ' (' + task.checklist.filter((c) => c.done).length + '/' + task.checklist.length + ')' : ''),
      task.checklist.map((c) => h('div', { class: 'item-row' },
        h('input', { type: 'checkbox', checked: c.done, 'aria-label': 'Hecho: ' + c.text, onchange: (e) => upd(task, { checklist: task.checklist.map((x) => x.id === c.id ? Object.assign({}, x, { done: e.target.checked }) : x) }) }),
        autoTextarea({ id: 'td-chk-' + c.id, class: 'input grow chk-text' + (c.done ? ' resolved' : ''), value: c.text, 'aria-label': 'Texto del paso',
          onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } }, // un paso es una sola línea (que se ajusta)
          onchange: (e) => upd(task, { checklist: task.checklist.map((x) => x.id === c.id ? Object.assign({}, x, { text: e.target.value.replace(/\s*\n\s*/g, ' ').trim() || x.text }) : x) }) }),
        h('button', { class: 'icon-btn', 'aria-label': 'Quitar paso', onclick: () => upd(task, { checklist: task.checklist.filter((x) => x.id !== c.id) }) }, T.icon('close')))),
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

  function render(el, taskId) {
    const task = T.store.get(taskId);
    if (!task || !task.listId) { T.ui.selectedTaskId = null; el.classList.add('hidden'); return mount(el); }
    const lists = T.store.getState().lists;
    const today = time.todayISO();
    mount(el,
      h('div', { class: 'row' },
        h('button', { class: 'check' + (task.status === 'done' ? ' on' : ''), 'aria-label': task.status === 'done' ? 'Marcar como pendiente' : 'Marcar como hecha', onclick: () => T.toggleTask(task) }, task.status === 'done' ? T.icon('check') : null),
        h('input', { id: 'td-title', class: 'input grow', value: task.title, 'aria-label': 'Título', style: { fontWeight: 600, fontSize: '1.05rem' },
          onchange: (e) => upd(task, { title: e.target.value.trim() || task.title }) }),
        h('button', { class: 'icon-btn', 'aria-label': 'Cerrar panel (Esc)', title: 'Cerrar (Esc)', onclick: () => T.app.selectTask(null) }, T.icon('close'))),
      h('div', { class: 'row', style: { marginTop: '.5rem' } },
        h('button', { class: 'btn btn-sm', onclick: () => upd(task, { myDay: task.myDay === today ? null : today }) }, T.icon('clock'), task.myDay === today ? 'Quitar de Mi día' : 'Añadir a Mi día'),
        h('button', { class: 'btn btn-sm', onclick: () => upd(task, { pinned: !task.pinned }) }, T.icon('pin'), task.pinned ? 'Desfijar' : 'Fijar arriba')),
      h('div', { class: 'detail-section field-grid' },
        h('label', { class: 'field' }, h('span', null, 'Lista'), h('select', { id: 'td-list', class: 'input', onchange: (e) => upd(task, { listId: e.target.value }) },
          options(lists.map((l) => [l.id, l.name]), task.listId))),
        h('label', { class: 'field' }, h('span', null, 'Prioridad'), h('select', { id: 'td-priority', class: 'input', onchange: (e) => upd(task, { priority: +e.target.value }) },
          options(T.listForm.PRIORITIES, task.priority))),
        h('label', { class: 'field' }, h('span', null, 'Estado'), h('select', { id: 'td-status', class: 'input', onchange: (e) => upd(task, { status: e.target.value }) },
          options(model.STATUSES.map((s) => [s, model.STATUS_LABELS[s]]), task.status)))),
      topSections.map((fn) => fn(task)),
      h('div', { class: 'detail-section' }, deadlineInputs(task)),
      h('label', { class: 'field detail-section' }, h('span', null, 'Etiquetas (separadas por comas)'),
        h('input', { id: 'td-tags', class: 'input', value: task.tags.join(', '), onchange: (e) => upd(task, { tags: e.target.value.split(',').map((s) => s.trim().replace(/^#/, '')).filter(Boolean) }) })),
      h('div', { class: 'field detail-section' }, h('span', null, 'Descripción'), description(task)),
      sections.map((fn) => fn(task)),
      checklist(task),
      h('div', { class: 'detail-section muted small' },
        'Creada ' + new Date(task.createdAt).toLocaleString() + (task.completedAt ? ' · completada ' + new Date(task.completedAt).toLocaleString() : '')),
      h('div', { class: 'detail-section' }, h('button', { class: 'btn btn-danger', onclick: () => {
        const undo = T.store.deleteTask(task.id);
        T.app.selectTask(null);
        T.toast.show('Tarea borrada', { action: { label: 'Deshacer', fn: () => T.store.restore(undo) } });
      } }, T.icon('trash'), 'Borrar tarea')));
  }

  T.views.taskDetail = { render, sections, topSections, section, mdLite };
})();
