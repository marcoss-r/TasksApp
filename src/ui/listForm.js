// Modal para crear/editar una lista.
(function () {
  'use strict';
  const T = window.TaskMap;
  const { h, options } = T.dom;
  const PRIORITIES = Array.from({ length: 10 }, (_, i) => [i + 1, 'P' + (i + 1) + (i === 0 ? ' (máxima)' : i === 9 ? ' (mínima)' : '')]);

  // Secciones extra del formulario que añaden otras fases (p. ej. cuotas): fn(draft) → nodo
  const extraSections = [];

  function open(list) {
    const isNew = !list;
    const draft = JSON.parse(JSON.stringify(list || { name: '', color: T.model.LIST_COLORS[T.store.getState().lists.length % T.model.LIST_COLORS.length], icon: '', priority: 5, quota: T.model.emptyQuota(), timeWindows: null }));
    const name = h('input', { class: 'input', value: draft.name, placeholder: 'Nombre de la lista', 'aria-label': 'Nombre', required: true });
    const icon = h('input', { class: 'input', value: draft.icon, placeholder: '💼', maxlength: 4, 'aria-label': 'Icono (emoji)' });
    const color = h('input', { class: 'input', type: 'color', value: draft.color, 'aria-label': 'Color', style: { height: '34px', padding: '2px' } });
    const prio = h('select', { class: 'input', 'aria-label': 'Prioridad' }, options(PRIORITIES, draft.priority));
    const palette = h('div', { class: 'row' }, T.model.LIST_COLORS.map((c) =>
      h('button', { type: 'button', class: 'swatch', style: { background: c, width: '20px', height: '20px', cursor: 'pointer' }, 'aria-label': 'Color ' + c, onclick: () => { color.value = c; } })));
    const body = h('div', { class: 'stack' },
      h('label', { class: 'field' }, h('span', null, 'Nombre'), name),
      h('div', { class: 'field-grid' },
        h('label', { class: 'field' }, h('span', null, 'Icono'), icon),
        h('label', { class: 'field' }, h('span', null, 'Prioridad de la lista'), prio)),
      h('label', { class: 'field' }, h('span', null, 'Color'), color), palette,
      extraSections.map((fn) => fn(draft)));
    const m = T.modal.open({
      title: isNew ? 'Nueva lista' : 'Editar lista', body,
      actions: [{ label: 'Cancelar' }, {
        label: isNew ? 'Crear' : 'Guardar', primary: true, onClick: () => {
          if (!name.value.trim()) { name.focus(); return false; }
          const fields = { name: name.value.trim(), icon: icon.value.trim(), color: color.value, priority: +prio.value, quota: draft.quota, timeWindows: draft.timeWindows };
          if (isNew) { const l = T.store.addList(fields); T.app.go('#/list/' + l.id); }
          else T.store.updateList(list.id, fields);
        }
      }]
    });
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') m.dialog.querySelector('.btn-primary').click(); });
  }

  async function remove(list) {
    const n = T.store.tasksOf(list.id).length;
    const ok = await T.modal.confirm('Borrar lista', '¿Borrar «' + list.name + '»' + (n ? ' y sus ' + n + ' tareas' : '') + '?', 'Borrar', true);
    if (!ok) return;
    const undo = T.store.deleteList(list.id);
    T.app.go('#/my-day');
    T.toast.show('Lista borrada', { action: { label: 'Deshacer', fn: () => T.store.restore(undo) } });
  }

  T.listForm = { open, remove, extraSections, PRIORITIES };
})();
