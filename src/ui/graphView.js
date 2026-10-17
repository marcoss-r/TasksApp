// Mapas con Cytoscape + dagre: por lista (scope 'list') y global (scope 'global').
(function () {
  'use strict';
  const T = window.TaskMap;
  const { h, mount, options } = T.dom;
  const { model } = T;
  const MAX_NODES_ALL = 500;
  let cy = null;
  const viewports = {}; // zoom/pan por ámbito para no perderlo al re-renderizar

  const strike = (s) => Array.from(s).map((c) => c + '̶').join('');
  const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  function prefKey(opts, k) { return 'graph:' + opts.scope + ':' + k; }

  // Construye los elementos de Cytoscape (sin DOM)
  function buildElements(opts, filters) {
    const s = T.store.getState();
    const byId = T.selectors.taskIndex();
    const scores = T.selectors.scores();
    const listById = new Map(s.lists.map((l) => [l.id, l]));
    const inScopeList = opts.scope === 'list' ? (l) => l === opts.listId : (l) => !filters.hiddenLists.includes(l) && listById.has(l) && !listById.get(l).archived;
    const statusOk = (t) => filters.status === 'all' || (filters.status === 'pending' ? model.isActive(t) : model.isFinished(t));
    const tasks = s.tasks.filter((t) => inScopeList(t.listId) && statusOk(t));
    const ids = new Set(tasks.map((t) => t.id));
    const maxScore = Math.max(0.01, ...tasks.map((t) => (scores.get(t.id) || { effective: 0 }).effective));
    const els = [];
    const crit = filters.critical ? T.graph.criticalPath(tasks) : { ids: [], edges: [] };
    const critNodes = new Set(crit.ids), critEdges = new Set(crit.edges.map((e) => e[0] + '>' + e[1]));

    if (opts.scope === 'global' && filters.group) {
      for (const l of s.lists) if (tasks.some((t) => t.listId === l.id)) els.push({ group: 'nodes', data: { id: 'grp:' + l.id, label: (l.icon ? l.icon + ' ' : '') + l.name, color: l.color, kind: 'group' } });
    }
    for (const t of tasks) {
      const l = listById.get(t.listId);
      const sc = scores.get(t.id);
      const done = model.isFinished(t);
      const isEv = model.isEvent(t);
      const title = cut(t.title, 32);
      els.push({
        group: 'nodes',
        data: {
          id: t.id, kind: 'task', label: (isEv ? '📅 ' + T.selectors.eventWhen(t) + ' · ' : '') + (done ? strike(title) : title), color: l ? l.color : '#888',
          size: isEv ? 40 : done ? 26 : Math.round(28 + 46 * ((sc ? sc.effective : 0) / maxScore)), status: t.status,
          blocked: !done && T.selectors.isBlocked(t) ? 1 : 0, parent: opts.scope === 'global' && filters.group ? 'grp:' + t.listId : undefined
        },
        classes: [t.status, isEv ? 'event' : '', critNodes.has(t.id) ? 'critical' : '', !done && !isEv && T.selectors.isBlocked(t) ? 'blocked' : ''].join(' ')
      });
      for (const b of t.blockers) {
        if (b.resolved) continue;
        els.push({ group: 'nodes', data: { id: 'blk:' + b.id, kind: 'blocker', taskId: t.id, label: cut(b.text, 28), parent: opts.scope === 'global' && filters.group ? 'grp:' + t.listId : undefined }, classes: 'blocker' });
        els.push({ group: 'edges', data: { id: 'eb:' + b.id, source: 'blk:' + b.id, target: t.id }, classes: 'blocker-edge' });
      }
    }
    const ghosts = new Set();
    const ghost = (id) => {
      const g = byId.get(id);
      if (!g || ghosts.has(id)) return !!g;
      ghosts.add(id);
      const l = listById.get(g.listId);
      els.push({ group: 'nodes', data: { id: 'ghost:' + id, kind: 'ghost', taskId: id, label: '↗ ' + cut(g.title, 26) + (l ? ' (' + l.name + ')' : ''), color: l ? l.color : '#888' }, classes: 'ghost' });
      return true;
    };
    for (const t of tasks) {
      for (const d of t.dependsOn) {
        if (ids.has(d)) els.push({ group: 'edges', data: { id: 'e:' + d + '>' + t.id, source: d, target: t.id }, classes: critEdges.has(d + '>' + t.id) ? 'critical' : '' });
        else if (opts.scope === 'list' && byId.get(d) && byId.get(d).listId !== opts.listId && ghost(d)) els.push({ group: 'edges', data: { id: 'eg:' + d + '>' + t.id, source: 'ghost:' + d, target: t.id }, classes: 'ghost-edge' });
      }
    }
    if (opts.scope === 'list') { // tareas de otras listas que dependen de esta
      for (const other of s.tasks) {
        if (other.listId === opts.listId) continue;
        for (const d of other.dependsOn) if (ids.has(d) && ghost(other.id)) els.push({ group: 'edges', data: { id: 'eg:' + d + '>' + other.id, source: d, target: 'ghost:' + other.id }, classes: 'ghost-edge' });
      }
    }
    return { els, count: tasks.length, crit };
  }

  function style() {
    const text = cssVar('--text') || '#222', surface = cssVar('--surface') || '#fff', muted = cssVar('--text-muted') || '#777', danger = cssVar('--danger') || '#c62828', accent = cssVar('--accent') || '#3b6ef5';
    return [
      { selector: 'node[kind="task"]', style: { 'background-color': 'data(color)', width: 'data(size)', height: 'data(size)', label: 'data(label)', color: text, 'font-size': 11,
        'text-valign': 'bottom', 'text-margin-y': 4, 'text-wrap': 'wrap', 'text-max-width': 140, 'border-width': 3, 'border-color': text, 'text-outline-color': surface, 'text-outline-width': 2 } },
      { selector: 'node.todo', style: { 'border-style': 'solid', 'border-width': 2 } },
      { selector: 'node.doing', style: { 'border-style': 'double', 'border-width': 6 } },
      { selector: 'node.done', style: { 'border-style': 'dashed', opacity: 0.55, 'background-opacity': 0.5 } },
      { selector: 'node.cancelled', style: { 'border-style': 'dotted', opacity: 0.45, 'background-opacity': 0.3 } },
      { selector: 'node.blocked', style: { opacity: 0.45, 'border-color': danger } },
      { selector: 'node.event', style: { shape: 'hexagon', 'border-width': 4, 'border-style': 'double', 'border-color': text } },
      { selector: 'node.blocker', style: { shape: 'diamond', 'background-color': danger, width: 22, height: 22, label: 'data(label)', color: danger, 'font-size': 10, 'text-valign': 'bottom', 'text-margin-y': 3, 'text-outline-color': surface, 'text-outline-width': 2 } },
      { selector: 'node.ghost', style: { shape: 'round-rectangle', 'background-color': 'data(color)', 'background-opacity': 0.2, 'border-width': 2, 'border-style': 'dashed', 'border-color': 'data(color)', width: 26, height: 18, label: 'data(label)', color: muted, 'font-size': 10, 'text-valign': 'bottom', 'text-margin-y': 3 } },
      { selector: 'node[kind="group"]', style: { label: 'data(label)', 'background-color': 'data(color)', 'background-opacity': 0.07, 'border-color': 'data(color)', 'border-width': 2, 'text-valign': 'top', color: text, 'font-weight': 600, padding: 18, shape: 'round-rectangle' } },
      { selector: 'edge', style: { width: 2, 'line-color': muted, 'target-arrow-color': muted, 'target-arrow-shape': 'triangle', 'curve-style': 'bezier', 'arrow-scale': 1.1 } },
      { selector: 'edge.ghost-edge', style: { 'line-style': 'dashed' } },
      { selector: 'edge.blocker-edge', style: { 'line-style': 'dashed', 'line-color': danger, 'target-arrow-color': danger } },
      { selector: 'edge.critical', style: { 'line-color': accent, 'target-arrow-color': accent, width: 4 } },
      { selector: 'node.critical', style: { 'border-color': accent, 'border-width': 5 } },
      { selector: 'node:selected', style: { 'overlay-color': accent, 'overlay-opacity': 0.15 } }
    ];
  }

  function destroy() {
    if (cy) { viewports[cy.scratch('_key')] = { zoom: cy.zoom(), pan: cy.pan(), n: cy.nodes().length }; cy.destroy(); cy = null; }
  }

  // opts: { scope: 'list', listId } | { scope: 'global' }
  function render(container, opts) {
    destroy();
    const s = T.store.getState();
    const scopeTotal = opts.scope === 'list' ? T.store.tasksOf(opts.listId).length : s.tasks.length;
    const filters = {
      status: T.prefs.get(prefKey(opts, 'status'), scopeTotal > MAX_NODES_ALL ? 'pending' : 'all'),
      critical: T.prefs.get(prefKey(opts, 'critical'), false),
      group: T.prefs.get(prefKey(opts, 'group'), false),
      hiddenLists: T.prefs.get(prefKey(opts, 'hidden'), [])
    };
    const key = opts.scope + ':' + (opts.listId || '') + ':' + filters.group;
    const setPref = (k, v) => { T.prefs.set(prefKey(opts, k), v); T.app.refresh(); };
    const built = buildElements(opts, filters);
    const toolbar = h('div', { class: 'graph-toolbar' },
      h('label', { class: 'row small' }, 'Estado: ', h('select', { id: 'g-status-' + opts.scope, class: 'input', style: { width: 'auto' }, onchange: (e) => setPref('status', e.target.value) },
        options([['all', 'Todas'], ['pending', 'Pendientes'], ['done', 'Completadas']], filters.status))),
      h('label', { class: 'row small' }, h('input', { id: 'g-crit-' + opts.scope, type: 'checkbox', checked: filters.critical, onchange: (e) => setPref('critical', e.target.checked) }), 'Resaltar ruta crítica'),
      opts.scope === 'global' ? h('label', { class: 'row small' }, h('input', { id: 'g-group', type: 'checkbox', checked: filters.group, onchange: (e) => setPref('group', e.target.checked) }), 'Agrupar por lista') : null,
      h('button', { class: 'btn btn-sm', onclick: () => { if (cy) cy.fit(undefined, 30); } }, '⤢ Ajustar'),
      h('button', { class: 'btn btn-sm', onclick: () => { delete viewports[key]; T.app.renderAll(); } }, '↻ Reordenar'),
      filters.critical && built.crit.ids.length ? h('span', { class: 'chip chip-ok' }, 'Ruta crítica: ' + built.crit.ids.length + ' tareas · ' + T.time.formatDuration(built.crit.minutes)) : null,
      h('span', { class: 'muted small' }, built.count + ' tareas'));
    const listFilter = opts.scope === 'global' ? h('div', { class: 'graph-toolbar' }, h('span', { class: 'small muted' }, 'Listas:'),
      s.lists.filter((l) => !l.archived).map((l) => h('label', { class: 'row small' },
        h('input', { type: 'checkbox', checked: !filters.hiddenLists.includes(l.id), 'aria-label': 'Mostrar lista ' + l.name,
          onchange: (e) => setPref('hidden', e.target.checked ? filters.hiddenLists.filter((x) => x !== l.id) : filters.hiddenLists.concat([l.id])) }),
        h('span', { class: 'swatch', style: { background: l.color } }), l.name))) : null;
    const canvas = h('div', { class: 'graph-canvas', role: 'img', 'aria-label': 'Mapa de ' + built.count + ' tareas; flechas de prerequisito a dependiente; rombos rojos = bloqueos externos' });
    const legend = h('div', { class: 'legend', 'aria-label': 'Leyenda' },
      opts.scope === 'global' ? s.lists.filter((l) => !l.archived && !filters.hiddenLists.includes(l.id)).map((l) => h('div', null, h('span', { class: 'swatch', style: { background: l.color } }), l.name)) : null,
      h('div', null, '● borde continuo = pendiente'), h('div', null, '◎ borde doble = en curso'), h('div', null, '◌ discontinuo = hecha'),
      h('div', null, 'atenuada = bloqueada'), h('div', null, '⬢ hexágono = evento (hora fija)'), h('div', null, h('span', { style: { color: cssVar('--danger') } }, '◆'), ' bloqueo externo'),
      opts.scope === 'list' ? h('div', null, '▭ discontinuo = otra lista') : null, h('div', null, 'tamaño ∝ puntuación'));
    const wrap = h('div', { class: 'graph-wrap' }, canvas, legend);
    mount(container, toolbar, listFilter, wrap);
    if (typeof window.cytoscape !== 'function') { mount(canvas, h('p', { class: 'empty' }, 'No se pudo cargar Cytoscape (vendor/cytoscape.min.js).')); return; }
    if (!built.els.length) { mount(canvas, h('p', { class: 'empty' }, 'No hay tareas que mostrar con estos filtros.')); return; }
    cy = window.cytoscape({ container: canvas, elements: built.els, style: style(), wheelSensitivity: 0.3, minZoom: 0.1, maxZoom: 3, boxSelectionEnabled: false });
    cy.scratch('_key', key);
    const vp = viewports[key];
    const grouped = opts.scope === 'global' && filters.group; // dagre no reserva sitio para la etiqueta del grupo: más separación
    cy.layout({ name: 'dagre', rankDir: 'LR', nodeSep: grouped ? 70 : 25, rankSep: grouped ? 90 : 70, edgeSep: 10, spacingFactor: grouped ? 1.25 : 1, fit: !vp, padding: 30, animate: false }).run();
    if (vp && vp.n === cy.nodes().length) { cy.zoom(vp.zoom); cy.pan(vp.pan); } else cy.fit(undefined, 30);
    cy.on('tap', 'node', (e) => {
      const d = e.target.data();
      if (d.kind === 'task') T.app.selectTask(d.id);
      else if (d.kind === 'ghost' || d.kind === 'blocker') T.app.selectTask(d.taskId);
    });
  }

  T.graphView = { render, buildElements, destroy, get cy() { return cy; } };
  T.views.globalMap = {
    title: () => 'Mapa global', destroy,
    render(el) {
      const body = h('div');
      mount(el, h('div', { class: 'view-header' }, h('h1', null, '🕸️ Mapa global'), h('span', { class: 'muted' }, 'Todas las listas; color = lista; las flechas cruzan listas')), body);
      render(body, { scope: 'global' });
    }
  };
})();
