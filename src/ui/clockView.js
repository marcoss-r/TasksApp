// Vista «Reloj»: cronómetro, temporizador (cuenta atrás) y pomodoro. Al parar se pregunta a qué tarea va el tiempo.
(function () {
  'use strict';
  const T = window.TaskMap;
  const { h, mount } = T.dom;

  const MODES = [['stopwatch', 'Cronómetro'], ['countdown', 'Temporizador'], ['focus', 'Pomodoro']];
  const PRESETS = [5, 10, 15, 25, 45, 60];

  function render(el) {
    const st = T.timer.state();
    mount(el, h('div', { class: 'view-header' }, h('h1', null, T.icon('timer'), 'Reloj')), st ? running(st) : idle());
  }

  // Hay algo en marcha: pantalla grande con pausa / parar / descartar
  function running(st) {
    const task = st.taskId && T.store.get(st.taskId);
    return h('div', { class: 'card clock' },
      h('div', { class: 'clock-mode' }, T.timer.MODE_LABELS[st.mode], st.pausedAt ? ' · en pausa' : '', st.ended ? ' · terminado' : ''),
      h('div', { id: 'timer-display', class: 'clock-display', 'aria-live': 'off' }, T.timer.display()),
      h('div', { class: 'muted clock-task' }, task ? task.title : st.mode === 'break' ? '' : 'Sin tarea: la elegirás al parar'),
      h('div', { class: 'clock-actions' },
        st.pausedAt ? h('button', { id: 'clock-resume', class: 'btn', onclick: T.timer.resume }, T.icon('play'), 'Reanudar')
          : h('button', { id: 'clock-pause', class: 'btn', onclick: T.timer.pause }, T.icon('pause'), 'Pausa'),
        st.mode === 'break' ? h('button', { class: 'btn', onclick: T.timer.discard }, T.icon('skip'), 'Saltar descanso')
          : h('button', { id: 'clock-stop', class: 'btn btn-primary', onclick: T.timer.stop }, T.icon('stop'), 'Parar'),
        h('button', { class: 'btn btn-ghost', onclick: T.timer.discard, title: 'Descarta sin registrar tiempo' }, T.icon('close'), 'Descartar')));
  }

  // Nada en marcha: elegir modo, tarea (opcional) y darle al play
  function idle() {
    const mode = T.prefs.get('clockMode', 'stopwatch');
    const p = T.store.getState().settings.timer;
    const minutes = Math.max(1, +T.prefs.get('countdownMin', 10) || 10);
    const sel = T.timer.taskSelect('clock-task', T.prefs.get('clockTask', '') || null, '(sin tarea: la elegiré al parar)');
    sel.addEventListener('change', () => T.prefs.set('clockTask', sel.value));
    const setMode = (m) => { T.prefs.set('clockMode', m); T.app.refresh(); };
    const setMin = (m) => { T.prefs.set('countdownMin', m); T.app.refresh(); };
    const play = () => {
      const id = sel.value || null;
      if (mode === 'stopwatch') T.timer.startStopwatch(id);
      else if (mode === 'countdown') T.timer.startCountdown(minutes, id);
      else T.timer.startTask(id);
    };
    const shown = mode === 'stopwatch' ? '00:00' : T.timer.fmt((mode === 'countdown' ? minutes : p.focusMin) * 60000);
    let extra = null;
    if (mode === 'countdown') {
      const input = h('input', { id: 'clock-minutes', class: 'input', type: 'number', min: '1', max: '600', value: minutes, style: { width: '90px' }, 'aria-label': 'Minutos',
        onchange: (e) => { const v = Math.round(+e.target.value); if (v >= 1) setMin(v); else e.target.value = minutes; } });
      extra = h('div', { class: 'clock-actions' }, h('label', { class: 'row small' }, 'Minutos:', input),
        PRESETS.map((m) => h('button', { class: 'btn btn-sm' + (m === minutes ? ' btn-primary' : ''), onclick: () => setMin(m) }, m + ' min')));
    } else if (mode === 'focus') {
      extra = h('p', { class: 'muted small' }, p.focusMin + ' min de foco · descanso ' + p.shortBreakMin + ' min (largo de ' + p.longBreakMin + ' min cada ' + p.longBreakEvery + ' pomodoros). ',
        h('a', { href: '#/settings' }, 'Cambiar en Ajustes'));
    }
    return h('div', { class: 'card clock' },
      h('div', { class: 'tabs clock-tabs', role: 'tablist' }, MODES.map(([m, label]) =>
        h('button', { class: 'tab' + (m === mode ? ' active' : ''), role: 'tab', 'aria-selected': String(m === mode), dataset: { mode: m }, onclick: () => setMode(m) }, label))),
      h('div', { class: 'clock-display muted' }, shown),
      extra,
      h('label', { class: 'field clock-field' }, h('span', null, 'Tarea'), sel),
      h('div', { class: 'clock-actions' },
        h('button', { id: 'clock-play', class: 'btn btn-primary btn-lg', onclick: play }, T.icon('play'), 'Empezar'),
        mode === 'focus' ? h('button', { class: 'btn', onclick: () => T.timer.startBreak(p.shortBreakMin) }, T.icon('coffee'), 'Descanso ' + p.shortBreakMin + ' min') : null));
  }

  T.views = T.views || {};
  T.views.clock = { render, title: () => 'Reloj' };
})();
