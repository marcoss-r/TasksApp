// Ajustes: secciones en pestañas (#/settings/<sección>).
(function () {
  'use strict';
  const T = window.TaskMap;
  const { h, mount, options } = T.dom;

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
        h('label', { class: 'row' }, h('input', { id: 'set-notif', type: 'checkbox', checked: s.notifications, onchange: (e) => T.store.updateSettings({ notifications: e.target.checked }) }), 'Notificaciones del sistema al terminar un bloque'),
        h('label', { class: 'row' }, h('input', { id: 'set-sound', type: 'checkbox', checked: s.sound, onchange: (e) => T.store.updateSettings({ sound: e.target.checked }) }), 'Sonido al terminar un bloque'),
        h('label', { class: 'field' }, h('span', null, 'Aviso antes de un evento (min; 0 = sin aviso)'),
          h('input', { id: 'set-ev-remind', class: 'input', type: 'number', min: 0, max: 1440, value: s.eventReminderMin,
            onchange: (e) => T.store.updateSettings({ eventReminderMin: Math.max(0, Math.round(+e.target.value || 0)) }) })),
        h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => T.demo.load() }, '🧪 Cargar datos de demostración'),
          h('span', { class: 'muted small' }, 'Sustituye las listas y tareas actuales.')),
        h('p', { class: 'muted small' }, 'Atajos: N nueva tarea · / buscar · G mapa global · P planificador · Esc cerrar panel.'),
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
