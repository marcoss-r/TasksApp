// Ajustes: secciones en pestañas (#/settings/<sección>).
(function () {
  'use strict';
  const T = window.TaskMap;
  const { h, mount, options } = T.dom;

  const POMODORO = [
    ['focusMin', 'Pomodoro: foco (min)', 1, 180], ['shortBreakMin', 'Descanso corto (min)', 1, 60],
    ['longBreakMin', 'Descanso largo (min)', 1, 120], ['longBreakEvery', 'Descanso largo cada (pomodoros)', 1, 12]
  ];

  function general(el) {
    const s = T.store.getState().settings;
    mount(el,
      h('h2', null, 'General'),
      h('div', { class: 'card stack', style: { maxWidth: '520px' } },
        h('label', { class: 'field' }, h('span', null, 'Tema'),
          h('select', { id: 'set-theme', class: 'input', onchange: (e) => T.store.updateSettings({ theme: e.target.value }) },
            options([['system', 'Según el sistema'], ['light', 'Claro'], ['dark', 'Oscuro']], s.theme))),
        h('label', { class: 'field' }, h('span', null, 'Nº de tareas en «Siguiente»'),
          h('input', { id: 'set-next', class: 'input', type: 'number', min: 1, max: 100, value: s.nextCount,
            onchange: (e) => T.store.updateSettings({ nextCount: Math.max(1, +e.target.value || 10) }) })),
        h('label', { class: 'row' }, h('input', { id: 'set-notif', type: 'checkbox', checked: s.notifications, onchange: (e) => T.store.updateSettings({ notifications: e.target.checked }) }), 'Notificaciones del sistema al terminar un pomodoro'),
        h('label', { class: 'row' }, h('input', { id: 'set-sound', type: 'checkbox', checked: s.sound, onchange: (e) => T.store.updateSettings({ sound: e.target.checked }) }), 'Sonido al terminar un pomodoro'),
        h('div', { class: 'field-grid' }, POMODORO.map(([key, label, min, max]) =>
          h('label', { class: 'field' }, h('span', null, label),
            h('input', { id: 'set-' + key, class: 'input', type: 'number', min, max, value: s.timer[key],
              onchange: (e) => { const v = Math.round(+e.target.value); if (v >= min && v <= max) T.store.updateSettings({ timer: { [key]: v } }); else e.target.value = s.timer[key]; } })))),
        h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => T.demo.load() }, T.icon('flask'), 'Cargar datos de demostración'),
          h('span', { class: 'muted small' }, 'Sustituye las listas y tareas actuales.')),
        h('p', { class: 'muted small' }, 'Teclas rápidas (una sola tecla, sin Ctrl, cuando no estás escribiendo en un campo): N nueva tarea · / buscar · G mapa global · Esc cerrar panel.'),
        h('p', { class: 'muted small' }, 'Diagnóstico de compatibilidad: ', h('a', { href: 'diagnostico.html' }, 'diagnostico.html'))));
  }

  // Otras fases añaden secciones aquí: [clave, etiqueta, render(el)]
  const SECTIONS = [
    ['general', 'General', general],
    ['backup', 'Copias de seguridad', (el) => T.backup.renderSettings(el)]
  ];

  function render(el, params) {
    const key = SECTIONS.some((s) => s[0] === params.section) ? params.section : 'general';
    const body = h('div');
    mount(el,
      h('div', { class: 'view-header' }, h('h1', null, 'Ajustes')),
      h('div', { class: 'tabs', role: 'tablist' }, SECTIONS.map(([k, label]) =>
        h('a', { class: 'tab' + (k === key ? ' active' : ''), role: 'tab', 'aria-selected': String(k === key), href: '#/settings/' + k }, label))),
      body);
    SECTIONS.find((s) => s[0] === key)[2](body);
  }

  T.views.settings = { render, SECTIONS, title: () => 'Ajustes' };
})();
