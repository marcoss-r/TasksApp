// Barra lateral: vistas fijas y listas.
(function () {
  'use strict';
  const T = window.TaskMap;
  const { h, mount } = T.dom;

  const NAV = [
    ['myDay', '#/my-day', '☀️', 'Mi día'],
    ['next', '#/next', '⏭️', 'Siguiente'],
    ['globalMap', '#/map', '🕸️', 'Mapa global'],
    ['planner', '#/planner', '🗓️', 'Planificador'],
    ['stats', '#/stats', '📊', 'Estadísticas'],
    ['settings', '#/settings', '⚙️', 'Ajustes']
  ];

  function navItem(active, href, icon, label, extra) {
    return h('a', Object.assign({ class: 'nav-item' + (active ? ' active' : ''), href, 'aria-current': active ? 'page' : null }, extra || {}),
      h('span', { 'aria-hidden': 'true' }, icon), h('span', null, label));
  }

  function render(el, route) {
    mount(el,
      h('div', { class: 'sidebar-header' }, h('span', null, 'TaskMap')),
      h('nav', { 'aria-label': 'Vistas' }, NAV.map(([name, href, icon, label]) => navItem(route.name === name, href, icon, label))),
      h('div', { class: 'sidebar-section' }, h('span', null, 'Listas'),
        h('button', { class: 'icon-btn', 'aria-label': 'Nueva lista', title: 'Nueva lista', onclick: () => T.listForm.open() }, '＋')),
      h('nav', { id: 'sidebar-lists', 'aria-label': 'Listas' }, renderLists(route)),
      h('div', { class: 'sidebar-footer muted small' }, 'Atajos: ', h('kbd', null, 'N'), ' nueva · ', h('kbd', null, '/'), ' buscar · ', h('kbd', null, 'G'), ' mapa · ', h('kbd', null, 'P'), ' plan'));
  }

  let dragId = null;
  function renderLists(route) {
    const lists = T.store.getState().lists.filter((l) => !l.archived);
    if (!lists.length) return h('p', { class: 'muted small', style: { padding: '0 .6rem' } }, 'Aún no hay listas. Crea una con ＋.');
    return lists.map((l) => {
      const active = route.name === 'list' && route.params.id === l.id;
      const el = h('a', {
        class: 'nav-item' + (active ? ' active' : ''), href: '#/list/' + l.id, draggable: 'true', 'aria-current': active ? 'page' : null,
        title: l.name + ' · prioridad P' + l.priority + ' (arrastra para reordenar)',
        ondragstart: (e) => { dragId = l.id; e.dataTransfer.effectAllowed = 'move'; el.classList.add('dragging'); },
        ondragend: () => { dragId = null; el.classList.remove('dragging'); },
        ondragover: (e) => { if (dragId && dragId !== l.id) { e.preventDefault(); el.classList.add('drop-target'); } },
        ondragleave: () => el.classList.remove('drop-target'),
        ondrop: (e) => {
          e.preventDefault(); el.classList.remove('drop-target');
          const ids = lists.map((x) => x.id).filter((id) => id !== dragId);
          ids.splice(ids.indexOf(l.id), 0, dragId);
          T.store.reorderLists(ids);
        }
      },
      h('span', { class: 'swatch', style: { background: l.color }, 'aria-hidden': 'true' }),
      l.icon ? h('span', { 'aria-hidden': 'true' }, l.icon) : null,
      h('span', null, l.name), h('span', { class: 'chip', title: 'Prioridad de la lista' }, 'P' + l.priority),
      h('span', { class: 'count', 'aria-label': 'tareas pendientes' }, T.selectors.activeCount(l.id) || ''));
      return el;
    });
  }

  T.views = T.views || {};
  T.views.sidebar = { render, navItem };
})();
