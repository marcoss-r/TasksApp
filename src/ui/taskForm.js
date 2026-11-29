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
      options(lists.map((l) => [l.id, l.name]), T.prefs.get('lastList')));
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

  T.taskForm = { quickAdd };
})();
