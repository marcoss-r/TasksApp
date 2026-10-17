// Vistas transversales: Mi día, Siguiente y Buscar.
(function () {
  'use strict';
  const T = window.TaskMap;
  const { h, mount } = T.dom;
  const { time } = T;

  // Bloques extra de «Mi día» que añaden otras fases (bloqueos a revisar, plan de hoy…): fn() → nodo
  const myDayExtras = [];

  function todayEvents() {
    const start = time.startOfDay(Date.now());
    const evs = T.selectors.eventsBetween(start, time.addDaysMs(start, 1));
    if (!evs.length) return null;
    return h('div', { style: { marginBottom: '1rem' } }, h('h3', { class: 'group-title' }, '📅 Eventos de hoy (' + evs.length + ')'), T.taskList(evs));
  }

  function myDay(el) {
    const tasks = T.selectors.myDayTasks();
    const d = new Date();
    mount(el,
      h('div', { class: 'view-header' }, h('h1', null, '☀️ Mi día'), h('span', { class: 'muted' }, d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' })),
        h('span', { class: 'grow' }), T.store.isEmpty() ? null : h('button', { class: 'btn', onclick: () => T.taskForm.newEvent(null) }, '📅 Nuevo evento')),
      T.store.isEmpty() ? h('div', { class: 'card row', style: { marginBottom: '1rem' } }, h('span', { class: 'grow' }, '¿Primera vez? Crea una lista con ＋ en la barra lateral o prueba la app con datos de ejemplo.'),
        h('button', { class: 'btn btn-primary', onclick: () => T.demo.load() }, '🧪 Cargar datos de demostración')) : null,
      T.taskForm.quickAdd(null, { myDay: time.todayISO() }),
      todayEvents(),
      myDayExtras.map((fn) => fn()),
      T.taskList(tasks, { showList: true, empty: 'Nada para hoy. Añade tareas a «Mi día» desde su panel de detalle, o con el campo de arriba. Las tareas que vencen hoy aparecen solas.' }));
  }

  function next(el) {
    const n = T.store.getState().settings.nextCount;
    const tasks = T.selectors.nextTasks ? T.selectors.nextTasks(n) : T.selectors.sortTasks(T.store.getState().tasks.filter(T.model.isActive)).slice(0, n);
    mount(el,
      h('div', { class: 'view-header' }, h('h1', null, '⏭️ Siguiente'), h('span', { class: 'muted' }, 'Las ' + n + ' mejores tareas ejecutables de todas las listas')),
      T.taskList(tasks, { showList: true, empty: 'No hay tareas pendientes ejecutables.' }));
  }

  function search(el, params) {
    const q = params.q || '';
    const box = document.getElementById('global-search');
    if (box && box.value !== q && document.activeElement !== box) box.value = q;
    const results = T.selectors.search(q);
    mount(el,
      h('div', { class: 'view-header' }, h('h1', null, '🔎 Buscar'), h('span', { class: 'muted' }, q ? results.length + ' resultados para «' + q + '»' : 'Escribe en el buscador')),
      T.taskList(results, { showList: true, empty: q ? 'Sin resultados.' : '' }));
  }

  T.views.myDay = { render: myDay, extras: myDayExtras, title: () => 'Mi día' };
  T.views.next = { render: next, title: () => 'Siguiente' };
  T.views.search = { render: search, title: () => 'Buscar' };
})();
