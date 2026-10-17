// Alta rápida de tareas y preferencias de interfaz.
(function () {
  'use strict';
  const T = window.TaskMap;
  const { h, options } = T.dom;

  // Preferencias de interfaz por navegador (no son datos): localStorage taskmap_ui
  let prefs = {};
  try { prefs = JSON.parse(localStorage.getItem('taskmap_ui') || '{}'); } catch (e) { prefs = {}; }
  T.prefs = {
    get: (k, def) => (k in prefs ? prefs[k] : def),
    set: (k, v) => { prefs[k] = v; try { localStorage.setItem('taskmap_ui', JSON.stringify(prefs)); } catch (e) { /* sin almacenamiento */ } }
  };

  // Campo de alta rápida. listId fijo, o selector de lista si es null. extra: campos añadidos (p. ej. myDay)
  function quickAdd(listId, extra) {
    const lists = T.store.getState().lists.filter((l) => !l.archived);
    const sel = listId ? null : h('select', { id: 'quick-add-list', class: 'input', style: { width: '180px' }, 'aria-label': 'Lista de la nueva tarea' },
      options(lists.map((l) => [l.id, (l.icon ? l.icon + ' ' : '') + l.name]), T.prefs.get('lastList')));
    const input = h('input', {
      id: 'quick-add', class: 'input', type: 'text', autocomplete: 'off',
      placeholder: lists.length ? 'Añadir tarea…  p. ej.: Preparar presupuesto !2 @mañana ~45m #trabajo' : 'Crea primero una lista',
      disabled: !lists.length, 'aria-label': 'Añadir tarea (alta rápida)',
      onkeydown: (e) => {
        if (e.key !== 'Enter' || !input.value.trim()) return;
        const parsed = T.quickadd.parseQuickAdd(input.value);
        if (!parsed.title) { T.toast.show('Falta el título'); return; }
        const lid = listId || sel.value;
        T.prefs.set('lastList', lid);
        T.store.addTask(Object.assign({ listId: lid }, parsed, extra || {}));
        input.value = '';
      }
    });
    return h('div', { class: 'quick-add' },
      h('div', { class: 'row' }, sel, h('div', { class: 'grow' }, input)),
      h('div', { class: 'muted small', style: { marginTop: '.25rem' } }, h('kbd', null, '!1–!10'), ' prioridad · ', h('kbd', null, '@mañana'), ' ', h('kbd', null, '@viernes'), ' ', h('kbd', null, '@30/10'), ' ', h('kbd', null, '@18:00'), ' fecha · ', h('kbd', null, '~45m'), ' ', h('kbd', null, '~1h30m'), ' duración · ', h('kbd', null, '#etiqueta')));
  }

  // Modal «Nuevo evento»: compromiso con fecha y hora fijas
  function newEvent(listId, preset) {
    const lists = T.store.getState().lists.filter((l) => !l.archived);
    if (!lists.length) { T.toast.show('Crea primero una lista'); return; }
    const time = T.time;
    const next = new Date(); next.setMinutes(0, 0, 0); next.setHours(next.getHours() + 1);
    const p = Object.assign({ date: time.toISODate(next), start: time.msToHm(next.getTime()), end: time.msToHm(next.getTime() + 3600000) }, preset);
    const title = h('input', { class: 'input', placeholder: 'Reunión con el cliente', 'aria-label': 'Título del evento' });
    const list = h('select', { class: 'input', 'aria-label': 'Lista' }, options(lists.map((l) => [l.id, (l.icon ? l.icon + ' ' : '') + l.name]), listId || T.prefs.get('lastList')));
    const date = h('input', { class: 'input', type: 'date', value: p.date, 'aria-label': 'Fecha' });
    const start = h('input', { class: 'input', type: 'time', value: p.start, 'aria-label': 'Hora de inicio' });
    const end = h('input', { class: 'input', type: 'time', value: p.end, 'aria-label': 'Hora de fin' });
    const notes = h('textarea', { class: 'input', placeholder: 'Lugar, enlace, notas…', 'aria-label': 'Notas' });
    const body = h('div', { class: 'stack' },
      h('p', { class: 'muted small' }, 'Un evento ocupa su hueco: el planificador no pone nada encima. Las tareas de las que depende son su preparación y deben estar listas antes de que empiece.'),
      h('label', { class: 'field' }, h('span', null, 'Título'), title),
      h('label', { class: 'field' }, h('span', null, 'Lista'), list),
      h('div', { class: 'field-grid', style: { gridTemplateColumns: '1.4fr 1fr 1fr' } },
        h('label', { class: 'field' }, h('span', null, 'Fecha'), date), h('label', { class: 'field' }, h('span', null, 'Inicio'), start), h('label', { class: 'field' }, h('span', null, 'Fin'), end)),
      h('label', { class: 'field' }, h('span', null, 'Notas'), notes));
    T.modal.open({
      title: '📅 Nuevo evento', body,
      actions: [{ label: 'Cancelar' }, { label: 'Crear evento', primary: true, onClick: () => {
        if (!title.value.trim()) { title.focus(); return false; }
        if (!date.value || !start.value) { T.toast.error('Indica fecha y hora de inicio'); return false; }
        if (end.value && end.value <= start.value) { T.toast.error('La hora de fin debe ser posterior al inicio'); return false; }
        const candidate = { id: null, kind: 'event', title: title.value.trim(), eventStart: date.value + 'T' + start.value, eventEnd: end.value ? date.value + 'T' + end.value : null };
        const clash = T.model.eventConflicts(T.store.getState().tasks, candidate);
        if (clash.length) { T.toast.error('Los eventos no pueden coincidir: se solapa con ' + clash.map((c) => '«' + c.title + '» (' + T.selectors.eventWhen(c) + ')').join(', ')); return false; }
        const t = T.store.addTask({ kind: 'event', listId: list.value, title: title.value, description: notes.value,
          eventStart: date.value + 'T' + start.value, eventEnd: end.value ? date.value + 'T' + end.value : null, estimateMin: null });
        T.app.selectTask(t.id);
      } }]
    });
  }

  T.taskForm = { quickAdd, newEvent };
})();
