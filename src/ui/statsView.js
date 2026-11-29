// Estadísticas: tiempo por lista/semana y estimado vs. real.
(function () {
  'use strict';
  const T = window.TaskMap;
  const { h, mount } = T.dom;
  const { time } = T;

  function bars(rows, max) {
    return rows.map((r) => h('div', { class: 'row', style: { marginBottom: '.35rem', flexWrap: 'nowrap' } },
      h('span', { style: { width: '9rem', flex: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, r.label),
      h('div', { class: 'bar grow', role: 'img', 'aria-label': r.label + ': ' + time.formatDuration(r.value) }, h('span', { style: { width: (max ? 100 * r.value / max : 0) + '%', background: r.color || 'var(--accent)' } })),
      h('span', { class: 'num', style: { width: '6rem', flex: 'none' } }, time.formatDuration(r.value))));
  }

  function render(el) {
    const s = T.store.getState();
    const offset = T.prefs.get('statsWeek', 0);
    const weekStart = time.toISODate(new Date(time.addDaysMs(time.startOfWeek(Date.now()), 7 * offset)));
    const weekEnd = time.addDays(weekStart, 7);
    const perList = T.stats.timePerList(s.tasks, weekStart, weekEnd);
    const listRows = s.lists.map((l) => ({ label: l.name, value: perList.get(l.id) || 0, color: l.color })).filter((r) => r.value > 0).sort((a, b) => b.value - a.value);
    const total = listRows.reduce((a, r) => a + r.value, 0);
    const perDay = T.stats.timePerDay(s.tasks, weekStart);
    const ev = T.stats.estimateVsActual(s.tasks);
    const pct = (a, e) => (e ? Math.round(100 * a / e) + ' %' : '—');
    const go = (d) => { T.prefs.set('statsWeek', offset + d); T.app.refresh(); };
    mount(el,
      h('div', { class: 'view-header' }, h('h1', null, T.icon('bars'), 'Estadísticas')),
      h('div', { class: 'two-col' },
        h('div', { class: 'card' },
          h('div', { class: 'row' }, h('h2', { style: { margin: 0 } }, 'Tiempo por lista'), h('span', { class: 'grow' }),
            h('button', { class: 'btn btn-sm', 'aria-label': 'Semana anterior', onclick: () => go(-1) }, '‹'),
            h('span', { class: 'small' }, time.formatDateEs(weekStart) + ' – ' + time.formatDateEs(time.addDays(weekStart, 6))),
            h('button', { class: 'btn btn-sm', 'aria-label': 'Semana siguiente', onclick: () => go(1), disabled: offset >= 0 }, '›')),
          h('p', { class: 'muted small' }, 'Total dedicado (pomodoros + añadido a mano): ' + time.formatDuration(total)),
          listRows.length ? bars(listRows, listRows[0].value) : h('p', { class: 'empty' }, 'Sin tiempo registrado esta semana.'),
          h('h3', { style: { marginTop: '1rem' } }, 'Por día'),
          bars(perDay.days.map((d, i) => ({ label: time.formatDateEs(d), value: perDay.minutes[i] })), Math.max(...perDay.minutes))),
        h('div', { class: 'card' },
          h('h2', null, 'Estimado vs. real'),
          h('p', { class: 'muted small' }, 'Tareas completadas con estimación y tiempo registrado: ' + ev.total.count + '. Real / estimado global: ' + pct(ev.total.actual, ev.total.estimate) + '.'),
          ev.total.count ? h('table', { class: 'table' },
            h('thead', null, h('tr', null, h('th', null, 'Lista'), h('th', { class: 'num' }, 'Tareas'), h('th', { class: 'num' }, 'Estimado'), h('th', { class: 'num' }, 'Real'), h('th', { class: 'num' }, 'Real/Est.'))),
            h('tbody', null, [...ev.perList.entries()].map(([id, r]) => h('tr', null, h('td', null, (T.store.get(id) || { name: '?' }).name), h('td', { class: 'num' }, r.count),
              h('td', { class: 'num' }, time.formatDuration(r.estimate)), h('td', { class: 'num' }, time.formatDuration(r.actual)), h('td', { class: 'num' }, pct(r.actual, r.estimate)))))) : h('p', { class: 'empty' }, 'Aún no hay datos.'),
          ev.worst.length ? [h('h3', { style: { marginTop: '1rem' } }, 'Mayores desviaciones'),
            h('ul', null, ev.worst.map((w) => h('li', null, h('a', { href: 'javascript:void 0', onclick: () => T.app.selectTask(w.task.id) }, w.task.title),
              ' — ' + time.formatDuration(w.task.spentMin) + ' de ' + time.formatDuration(w.task.estimateMin) + ' (' + pct(w.task.spentMin, w.task.estimateMin) + ')')))] : null)));
  }

  T.views.stats = { render, title: () => 'Estadísticas' };
})();
