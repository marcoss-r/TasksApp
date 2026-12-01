// Arranque, router por hash y render de la aplicación. Se carga el último.
(function () {
  'use strict';
  const T = window.TaskMap;
  const { h, mount, $ } = T.dom;
  T.views = T.views || {};
  T.ui = T.ui || { selectedTaskId: null };

  const ROUTES = [
    [/^#?\/?$/, 'myDay', []],
    [/^#\/my-day$/, 'myDay', []],
    [/^#\/next$/, 'next', []],
    [/^#\/list\/([^/]+)(?:\/(tasks|map))?$/, 'list', ['id', 'tab']],
    [/^#\/map$/, 'globalMap', []],
    [/^#\/stats$/, 'stats', []],
    [/^#\/clock$/, 'clock', []],
    [/^#\/search(?:\/(.*))?$/, 'search', ['q']],
    [/^#\/settings(?:\/(\w+))?$/, 'settings', ['section']]
  ];
  const TITLES = { myDay: 'Mi día', next: 'Siguiente', list: 'Lista', globalMap: 'Mapa global', stats: 'Estadísticas', clock: 'Reloj', search: 'Buscar', settings: 'Ajustes' };

  function parse(hash) {
    for (const [re, name, keys] of ROUTES) {
      const m = re.exec(hash || '');
      if (m) {
        const params = {};
        keys.forEach((k, i) => { params[k] = m[i + 1] != null ? decodeURIComponent(m[i + 1]) : null; });
        return { name, params, hash };
      }
    }
    return { name: 'notFound', params: {}, hash };
  }

  const placeholder = (name) => ({
    render(el) { mount(el, h('div', { class: 'view-header' }, h('h1', null, TITLES[name] || 'No encontrado')), h('p', { class: 'empty' }, name === 'notFound' ? 'Esta ruta no existe.' : 'Vista en construcción.')); }
  });

  let currentRoute = null, currentView = null;

  function saveFocus() {
    const a = document.activeElement;
    if (!a || !a.id || a === document.body) return null;
    return { id: a.id, start: a.selectionStart, end: a.selectionEnd };
  }
  function restoreFocus(f) {
    if (!f) return;
    const el = document.getElementById(f.id);
    if (el && document.activeElement !== el) {
      el.focus({ preventScroll: true });
      try { if (f.start != null) el.setSelectionRange(f.start, f.end); } catch (e) { /* no aplica */ }
    }
  }

  function renderView() {
    const r = parse(location.hash);
    const view = T.views[r.name] || placeholder(r.name);
    const el = $('#view');
    const same = currentRoute && currentRoute.hash === r.hash;
    const scroll = same ? el.scrollTop : 0;
    if (currentView && (currentView !== view || !same) && currentView.destroy) currentView.destroy();
    currentView = view; currentRoute = r;
    view.render(el, r.params, { sameRoute: same });
    el.scrollTop = scroll;
    document.title = (T.timer && T.timer.titlePrefix ? T.timer.titlePrefix() : '') + (view.title ? view.title(r.params) : TITLES[r.name] || 'TaskMap') + ' · TaskMap';
  }

  function renderAll() {
    const f = saveFocus();
    if (T.views.sidebar) T.views.sidebar.render($('#sidebar'), currentRouteFor());
    renderView();
    const detail = $('#detail');
    // Al volver a pintar la misma tarea (p. ej. al añadir un paso a la checklist) se conserva el scroll del panel
    const keepScroll = detailTaskId && detailTaskId === T.ui.selectedTaskId ? detail.scrollTop : 0;
    if (T.views.taskDetail && T.ui.selectedTaskId) { detail.classList.remove('hidden'); T.views.taskDetail.render(detail, T.ui.selectedTaskId); }
    else { detail.classList.add('hidden'); mount(detail); }
    detailTaskId = T.ui.selectedTaskId || null;
    detail.scrollTop = keepScroll;
    restoreFocus(f);
  }
  let detailTaskId = null;
  const currentRouteFor = () => parse(location.hash);

  let raf = 0;
  function refresh() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; renderAll(); }); }

  function currentTheme() {
    if (T.store) return T.store.getState().settings.theme || 'system';
    try { return localStorage.getItem('taskmap_theme') || 'system'; } catch (e) { return 'system'; }
  }
  function applyTheme() {
    const t = currentTheme();
    const dark = t === 'dark' || (t === 'system' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const b = $('#theme-btn');
    if (b) mount(b, T.icon(t === 'system' ? 'monitor' : t === 'dark' ? 'moon' : 'sun'));
  }
  function cycleTheme() {
    const next = { system: 'light', light: 'dark', dark: 'system' }[currentTheme()];
    if (T.store) T.store.updateSettings({ theme: next });
    else { try { localStorage.setItem('taskmap_theme', next); } catch (e) { /* sin almacenamiento */ } }
    applyTheme();
  }

  function renderTopbar() {
    mount($('#topbar'),
      h('button', { class: 'icon-btn', 'aria-label': 'Mostrar menú', onclick: () => $('#sidebar').classList.toggle('open') }, T.icon('menu')),
      h('input', { id: 'global-search', class: 'input search', type: 'search', placeholder: 'Buscar tareas… (/)', 'aria-label': 'Buscar tareas',
        oninput: (e) => { const q = e.target.value; location.hash = q ? '#/search/' + encodeURIComponent(q) : '#/my-day'; } }),
      h('span', { class: 'grow' }),
      h('span', { id: 'timer-mini' }),
      h('span', { id: 'file-status', class: 'file-status', 'aria-live': 'polite' }),
      h('button', { id: 'theme-btn', class: 'icon-btn', 'aria-label': 'Cambiar tema (sistema/claro/oscuro)', title: 'Tema', onclick: cycleTheme }, T.icon('monitor')));
  }

  function selectTask(id) { T.ui.selectedTaskId = id || null; refresh(); }

  T.app = { refresh, renderAll, parse, applyTheme, selectTask, go: (hash) => { location.hash = hash; }, route: () => currentRoute };

  async function boot() {
    renderTopbar();
    applyTheme();
    if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
    if (T.store) {
      try { await T.store.init(); } catch (e) { console.error(e); if (T.toast) T.toast.error('No se pudo abrir la base de datos local: ' + e.message); }
      T.store.subscribe(() => { applyTheme(); refresh(); });
      applyTheme();
    }
    if (T.backup) T.backup.init();
    if (T.keyboard) T.keyboard.init();
    if (T.timer) T.timer.init();
    window.addEventListener('hashchange', () => { $('#sidebar').classList.remove('open'); renderAll(); if (document.activeElement.id !== 'global-search') $('#view').focus({ preventScroll: true }); });
    renderAll();
    if (/[?&]selftest\b/.test(location.search) && T.selftest) T.selftest.run();
  }
  window.addEventListener('error', (e) => { if (T.toast) T.toast.error('Error: ' + e.message); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
