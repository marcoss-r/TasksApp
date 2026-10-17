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
      h('div', { class: 'sidebar-section' }, h('span', null, 'Listas')),
      h('nav', { id: 'sidebar-lists', 'aria-label': 'Listas' }));
  }

  T.views = T.views || {};
  T.views.sidebar = { render, navItem };
})();
