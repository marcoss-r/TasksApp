// Laboratorio de prioridades (PLAN §4.6): ajustar la fórmula con vista previa en vivo antes de guardar.
(function () {
  'use strict';
  const T = window.TaskMap;
  const { h, mount, options } = T.dom;
  const P = T.priority;
  let draft = null;

  const SLIDERS = [
    ['alpha', 'α · peso de la tarea', 0, 3, 0.05, ['multiplicative']],
    ['beta', 'β · peso de la lista', 0, 3, 0.05, ['multiplicative']],
    ['additiveTaskWeight', 'Peso de la tarea (aditivo)', 0, 1, 0.05, ['additive']],
    ['k', 'k · urgencia por deadline', 0, 5, 0.1],
    ['horizonDays', 'H · horizonte de urgencia (días)', 1, 30, 1],
    ['lambda', 'λ · herencia por dependencias', 0, 1, 0.05],
    ['agingRate', 'Antigüedad · por día', 0, 0.1, 0.005],
    ['agingCap', 'Antigüedad · tope', 0, 2, 0.05]
  ];

  function casesTable(cfg) {
    const rows = P.CASES.map((c) => ({ c, s: P.baseScore(c.task, c.list, cfg) }));
    const order = rows.slice().sort((a, b) => b.s - a.s).map((r) => r.c.id).join(' > ');
    return h('div', null,
      h('table', { class: 'table' }, h('thead', null, h('tr', null, h('th', null, 'Caso'), h('th', null, 'Descripción'), h('th', { class: 'num' }, 'Base'))),
        h('tbody', null, rows.map((r) => h('tr', null, h('td', null, r.c.id), h('td', null, r.c.label), h('td', { class: 'num' }, r.s.toFixed(3)))))),
      h('p', { class: 'small' }, 'Orden resultante: ', h('strong', null, order)));
  }

  function ranking(cfg) {
    const s = T.store.getState();
    const tasks = s.tasks.filter(T.model.isActive);
    if (!tasks.length) return h('p', { class: 'muted' }, 'Sin tareas pendientes para previsualizar.');
    const now = T.selectors.scores();
    const next = T.selectors.computeWith(cfg);
    const before = tasks.slice().sort(P.compare(now)).map((t) => t.id);
    const after = tasks.slice().sort(P.compare(next)).slice(0, 25);
    return h('table', { class: 'table' },
      h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, 'Tarea'), h('th', null, 'Lista'), h('th', { class: 'num' }, 'Puntuación'), h('th', { class: 'num' }, 'Cambio'))),
      h('tbody', null, after.map((t, i) => {
        const l = T.store.get(t.listId) || { color: '#999', name: '?', priority: '?' };
        const delta = before.indexOf(t.id) - i;
        const sc = next.get(t.id);
        return h('tr', { title: '¿Por qué está aquí?\n' + P.explain(sc, T.selectors.titleOf).join('\n') },
          h('td', null, i + 1), h('td', null, t.title, T.selectors.isBlocked(t) ? [' ', T.icon('blocked')] : null),
          h('td', null, h('span', { class: 'swatch', style: { background: l.color, display: 'inline-block', marginRight: '.3rem' } }), l.name + ' (P' + l.priority + ')'),
          h('td', { class: 'num' }, sc.effective.toFixed(3)),
          h('td', { class: 'num ' + (delta > 0 ? 'chip-ok' : delta < 0 ? 'chip-warn' : '') }, delta > 0 ? '↑' + delta : delta < 0 ? '↓' + -delta : '='));
      })));
  }

  function render(el) {
    const saved = T.store.getState().settings.priority;
    if (!draft) draft = Object.assign({}, P.DEFAULTS, saved);
    const preview = h('div');
    const cases = h('div');
    const dirty = h('span', { class: 'muted small' });
    function update() {
      mount(cases, casesTable(draft));
      mount(preview, ranking(draft));
      const changed = JSON.stringify(Object.assign({}, P.DEFAULTS, saved)) !== JSON.stringify(draft);
      dirty.textContent = changed ? 'Cambios sin guardar' : 'Sin cambios';
    }
    const sliders = SLIDERS.filter((s) => !s[5] || s[5].includes(draft.mode)).map(([key, label, min, max, step]) => {
      const out = h('output', { class: 'num' }, String(draft[key]));
      return h('label', { class: 'slider-row' }, h('span', null, label),
        h('input', { id: 'lab-' + key, type: 'range', min, max, step, value: draft[key], 'aria-label': label,
          oninput: (e) => { draft[key] = +e.target.value; out.textContent = e.target.value; update(); } }), out);
    });
    mount(el,
      h('h2', null, 'Laboratorio de prioridades'),
      h('p', { class: 'muted' }, 'score = base × urgencia × antigüedad; efectivo = max(score, λ · máx. de las tareas que dependen de ella). Los cambios se previsualizan en vivo y no se aplican hasta guardar.'),
      h('div', { class: 'two-col' },
        h('div', { class: 'card stack' },
          h('label', { class: 'field' }, h('span', null, 'Modelo de combinación'), h('select', { id: 'lab-mode', class: 'input',
            onchange: (e) => { draft.mode = e.target.value; render(el); } }, options(Object.entries(P.MODES), draft.mode))),
          sliders,
          h('div', { class: 'row' },
            h('button', { id: 'lab-save', class: 'btn btn-primary', onclick: () => { T.store.updateSettings({ priority: Object.assign({}, draft) }); T.toast.show('Fórmula guardada'); } }, 'Guardar'),
            h('button', { class: 'btn', onclick: () => { draft = Object.assign({}, P.DEFAULTS, saved); render(el); } }, 'Descartar cambios'),
            h('button', { class: 'btn', onclick: () => { draft = Object.assign({}, P.DEFAULTS); render(el); } }, 'Valores por defecto'),
            dirty)),
        h('div', { class: 'card' }, h('h3', null, 'Casos de calibración A–D (§4.3)'), cases)),
      h('div', { class: 'card', style: { marginTop: '1rem' } }, h('h3', null, 'Vista previa: tu ranking real'), h('p', { class: 'muted small' }, 'Pasa el ratón por una fila para ver el desglose. «Cambio» compara con la fórmula guardada.'), preview));
    update();
  }

  T.views.settings.SECTIONS.push(['lab', 'Laboratorio de prioridades', (el) => { draft = null; render(el); }]);
  T.priorityLab = { render };
})();
