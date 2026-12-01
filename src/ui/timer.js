// Temporizador de foco/descanso. Calcula el tiempo con Date.now() (Chrome ralentiza los timers en segundo plano).
// Al terminar: pitido (Web Audio), notificación del sistema y aviso destacado + título de la pestaña.
(function () {
  'use strict';
  const T = window.TaskMap;
  const { h, mount } = T.dom;
  const { time } = T;
  const KEY = 'taskmap_timer';
  // state: { mode: 'focus'|'break'|'stopwatch'|'countdown', taskId, durationMs, startedAt, pausedAt, pausedTotal, ended, count, nextTaskId }
  const MODE_LABELS = { focus: 'Pomodoro', break: 'Descanso', stopwatch: 'Cronómetro', countdown: 'Temporizador' };
  let state = null, interval = null, endTimeout = null, audio = null;

  function save() { try { if (state) localStorage.setItem(KEY, JSON.stringify(state)); else localStorage.removeItem(KEY); } catch (e) { /* sin almacenamiento */ } }
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }

  const elapsedMs = () => (state ? (state.pausedAt || Date.now()) - state.startedAt - (state.pausedTotal || 0) : 0);
  const remainingMs = () => (state && state.durationMs != null ? Math.max(0, state.durationMs - elapsedMs()) : null);
  function fmt(ms) { const s = Math.round(ms / 1000), m = Math.floor(s / 60); return (m >= 60 ? Math.floor(m / 60) + ':' + time.pad2(m % 60) : time.pad2(m)) + ':' + time.pad2(s % 60); }
  const display = () => (state ? fmt(state.durationMs != null ? remainingMs() : elapsedMs()) : '');
  const settings = () => T.store.getState().settings;
  const taskTitle = () => { const t = state && state.taskId && T.store.get(state.taskId); return t ? t.title : ''; };

  // ---------- Sonido y notificación ----------
  function ensureAudio() { // se crea con un gesto del usuario para poder sonar luego en segundo plano
    try { if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch (e) { audio = null; }
  }
  function beep() {
    if (!settings().sound || !audio) return;
    try {
      audio.resume();
      [0, 0.35, 0.7].forEach((t0) => {
        const o = audio.createOscillator(), g = audio.createGain();
        o.frequency.value = 880; o.type = 'sine';
        g.gain.setValueAtTime(0.0001, audio.currentTime + t0);
        g.gain.exponentialRampToValueAtTime(0.3, audio.currentTime + t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + t0 + 0.28);
        o.connect(g).connect(audio.destination); o.start(audio.currentTime + t0); o.stop(audio.currentTime + t0 + 0.3);
      });
    } catch (e) { /* sin audio */ }
  }
  function requestNotify() {
    if (settings().notifications && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
  }
  function notify(title, body) {
    let shown = false;
    if (settings().notifications && 'Notification' in window && Notification.permission === 'granted') {
      try { const n = new Notification(title, { body, tag: 'taskmap-timer', requireInteraction: true }); n.onclick = () => { window.focus(); n.close(); }; shown = true; } catch (e) { shown = false; }
    }
    return shown;
  }

  // ---------- Ciclo ----------
  function start(next) {
    ensureAudio(); requestNotify();
    state = Object.assign({ startedAt: Date.now(), pausedAt: null, pausedTotal: 0, ended: false, count: state ? state.count || 0 : 0 }, next);
    save(); schedule(); tick(); T.app.refresh();
  }
  function startTask(taskId, minutes) {
    start({ mode: 'focus', taskId, durationMs: (minutes || settings().timer.focusMin) * 60000 });
  }
  // Cronómetro: cuenta hacia arriba sin límite
  function startStopwatch(taskId) { start({ mode: 'stopwatch', taskId: taskId || null, durationMs: null }); }
  // Temporizador normal: cuenta atrás de los minutos indicados
  function startCountdown(minutes, taskId) { start({ mode: 'countdown', taskId: taskId || null, durationMs: minutes * 60000 }); }
  function startBreak(minutes, nextTaskId) {
    start({ mode: 'break', taskId: null, durationMs: minutes * 60000, nextTaskId: nextTaskId || null });
  }
  function pause() { if (!state || state.pausedAt) return; state.pausedAt = Date.now(); save(); schedule(); tick(); T.app.refresh(); }
  function resume() { if (!state || !state.pausedAt) return; state.pausedTotal += Date.now() - state.pausedAt; state.pausedAt = null; save(); schedule(); tick(); T.app.refresh(); }
  function discard() { state = null; save(); clearAlarm(); schedule(); tick(); T.app.refresh(); }

  function schedule() {
    clearTimeout(endTimeout);
    const r = remainingMs();
    if (state && !state.pausedAt && r != null && !state.ended) endTimeout = setTimeout(tick, r + 50);
  }

  function tick() {
    const mini = document.getElementById('timer-mini');
    const disp = document.getElementById('timer-display');
    const text = display();
    if (disp) disp.textContent = text;
    if (mini) mount(mini, state ? h('a', { href: '#/clock', class: 'file-status', title: 'Reloj (' + MODE_LABELS[state.mode] + ')' }, T.icon(state.mode === 'break' ? 'coffee' : 'timer'), text, state.pausedAt ? T.icon('pause') : null) : null);
    setTitle(titlePrefix());
    if (state && !state.ended && !state.pausedAt && remainingMs() === 0) finish();
  }
  // Prefijo de la pestaña (solo texto): «¡Tiempo! · », «24:59 · » o «Descanso 04:59 · »
  function setTitle(prefix) { document.title = prefix + document.title.replace(/^(¡Tiempo! · |(Descanso )?[\d:]+ · )/, ''); }
  const titlePrefix = () => (state ? (state.ended ? '¡Tiempo! · ' : (state.mode === 'break' ? 'Descanso ' : '') + display() + ' · ') : '');

  function finish() {
    state.ended = true; save();
    setTitle('¡Tiempo! · ');
    beep();
    const isBreak = state.mode === 'break';
    const title = isBreak ? 'Fin del descanso' : state.mode === 'countdown' ? '¡Tiempo!' : '¡Pomodoro terminado!';
    const body = isBreak ? 'Vuelve al trabajo cuando quieras.' : taskTitle();
    const sys = notify('TaskMap · ' + title, body);
    showAlarm(title + (body ? ' — ' + body : ''), sys);
    endDialog();
  }
  // Abre el cierre que toca según el modo
  function endDialog() {
    if (state.mode === 'break') breakEndDialog();
    else if (state.mode === 'focus') focusEndDialog(elapsedMs());
    else assignDialog(elapsedMs());
  }

  // Selector de tarea (pendientes, agrupadas por lista)
  function taskSelect(id, selected, emptyLabel) {
    const st = T.store.getState();
    const active = T.selectors.sortTasks(st.tasks.filter(T.model.isActive));
    const lists = st.lists.filter((l) => active.some((t) => t.listId === l.id));
    if (selected && !active.some((t) => t.id === selected)) { const t = T.store.get(selected); if (t) active.push(t); }
    return h('select', { id, class: 'input', 'aria-label': 'Tarea' },
      h('option', { value: '' }, emptyLabel || '(sin tarea)'),
      lists.map((l) => h('optgroup', { label: l.name }, active.filter((t) => t.listId === l.id).map((t) => h('option', { value: t.id, selected: t.id === selected }, t.title)))),
      active.filter((t) => !lists.some((l) => l.id === t.listId)).map((t) => h('option', { value: t.id, selected: t.id === selected }, t.title)));
  }
  // Cuerpo común de los cierres: tiempo empleado + a qué tarea se apunta (ambos editables)
  function assignBody(intro, minutes, taskId, note) {
    const sel = taskSelect('timer-assign-task', taskId, '(no registrar en ninguna tarea)');
    const min = h('input', { id: 'timer-assign-min', class: 'input', type: 'number', min: '1', value: minutes, style: { width: '90px' }, 'aria-label': 'Minutos empleados' });
    const body = h('div', null, h('p', null, intro),
      h('label', { class: 'field' }, h('span', null, '¿A qué tarea le apunto el tiempo?'), sel),
      h('label', { class: 'field' }, h('span', null, 'Minutos'), min),
      note ? h('p', { class: 'muted small' }, note) : null);
    return { body, taskId: () => sel.value || null, minutes: () => Math.max(0, Math.round(+min.value || 0)) };
  }

  // Al parar el cronómetro o el temporizador: ¿a qué tarea va el tiempo?
  function assignDialog(workedMs) {
    const minutes = Math.max(1, Math.round(workedMs / 60000));
    const label = MODE_LABELS[state.mode];
    const f = assignBody(label + ': ' + fmt(workedMs) + ' empleados.', minutes, state.taskId);
    T.modal.choice('¿A qué tarea va este tiempo?', f.body, [
      { label: 'Descartar', value: 'discard' },
      { label: 'Registrar y terminar tarea', value: 'done' },
      { label: 'Registrar', primary: true, value: 'log' }
    ]).then((v) => {
      clearAlarm();
      const id = f.taskId(), m = f.minutes();
      if ((v === 'log' || v === 'done') && id && m) {
        T.store.logTime(id, m, 'timer');
        const t = T.store.get(id);
        T.toast.show('Registrados ' + time.formatDuration(m) + ' en «' + t.title + '»');
        if (v === 'done') T.store.updateTask(id, { status: 'done' }); else overEstimateCheck(id);
      } else if (v === 'log' || v === 'done') T.toast.show('Tiempo descartado: no se eligió tarea');
      discard();
    });
  }

  function showAlarm(msg) {
    const box = document.getElementById('banners');
    if (!box) return;
    mount(box, h('div', { class: 'banner alarm', role: 'alert' }, T.icon('clock'), msg, h('span', { class: 'grow' }), h('button', { class: 'btn btn-sm', onclick: clearAlarm }, 'Entendido')));
  }
  function clearAlarm() { const box = document.getElementById('banners'); if (box) mount(box); setTitle(''); }

  function overEstimateCheck(taskId) {
    const t = T.store.get(taskId);
    if (!t || t.estimateMin == null || t.spentMin <= t.estimateMin) return;
    T.modal.prompt('Has superado la estimación', '«' + t.title + '»: llevas ' + time.formatDuration(t.spentMin) + ' de ' + time.formatDuration(t.estimateMin) + ' estimados. Nueva estimación (min):', t.spentMin + 25, 'number')
      .then((v) => { if (v != null && v !== '' && +v >= 0) T.store.updateTask(taskId, { estimateMin: Math.round(+v) }); });
  }

  function nextBreakMinutes(count) {
    const p = settings().timer;
    return count % p.longBreakEvery === 0 ? p.longBreakMin : p.shortBreakMin;
  }

  // Al cerrar un pomodoro: ¿Terminada? / Continuar en el siguiente / Registrar y parar
  function focusEndDialog(workedMs) {
    const taskId = state.taskId;
    const minutes = Math.max(1, Math.round(workedMs / 60000));
    const count = (state.count || 0) + 1;
    const brk = nextBreakMinutes(count);
    const f = assignBody('Foco: ' + time.formatDuration(minutes) + ' trabajados.', minutes, taskId, 'Descanso sugerido: ' + brk + ' min.');
    T.modal.choice('Pomodoro terminado', f.body, [
      { label: 'Registrar y parar', value: 'stop' },
      { label: 'Continuar en el siguiente', value: 'continue' },
      { label: 'Terminada', primary: true, value: 'done' }
    ]).then((v) => {
      clearAlarm();
      if (!v) { discardIfEnded(); return; }
      const id = f.taskId(), m = f.minutes(), t = id && T.store.get(id);
      if (t && m) T.store.logTime(id, m, 'timer');
      if (v === 'done' && t) T.store.updateTask(id, { status: 'done' });
      state = Object.assign({}, state, { count });
      if (v === 'stop') discard();
      else startBreak(brk, v === 'continue' ? id : null);
      if (v !== 'done' && t) overEstimateCheck(id);
    });
  }
  function discardIfEnded() { if (state && state.ended) discard(); }

  function breakEndDialog() {
    const nextId = state.nextTaskId;
    const t = nextId && T.store.get(nextId);
    T.modal.choice('Fin del descanso', t ? '¿Seguimos con «' + t.title + '»?' : '¿Empezar otro pomodoro?', [
      { label: 'Parar', value: 'stop' }, { label: t ? 'Siguiente foco' : 'Foco sin tarea', primary: true, value: 'go' }
    ]).then((v) => {
      clearAlarm();
      if (v === 'go') startTask(nextId || null); else discard();
    });
  }

  // Parar (antes de tiempo, o el cronómetro): abre el cierre que toca y pregunta a qué tarea va el tiempo
  function stopEarly() {
    if (!state || state.ended) return;
    if (state.mode === 'break') return discard();
    if (!state.pausedAt) state.pausedAt = Date.now();
    state.ended = true; save(); schedule(); tick();
    endDialog();
  }

  // ---------- Interfaz ----------
  function renderCard(el) {
    const tasks = T.selectors.sortTasks(T.store.getState().tasks.filter((t) => T.model.isActive(t) && !T.selectors.isBlocked(t))).slice(0, 100);
    if (!state) {
      const sel = h('select', { id: 'timer-task', class: 'input', style: { maxWidth: '320px' }, 'aria-label': 'Tarea para el temporizador' },
        h('option', { value: '' }, '(sin tarea)'), tasks.map((t) => h('option', { value: t.id }, t.title)));
      const p = settings().timer;
      return mount(el, h('div', { class: 'card timer', style: { marginBottom: '1rem' } },
        h('strong', null, T.icon('timer'), 'Temporizador'), sel,
        h('button', { id: 'timer-start', class: 'btn btn-primary', onclick: () => startTask(sel.value || null) }, T.icon('play'), 'Foco ' + p.focusMin + ' min'),
        h('button', { class: 'btn', onclick: () => startBreak(p.shortBreakMin) }, T.icon('coffee'), 'Descanso ' + p.shortBreakMin + ' min')));
    }
    const label = [T.icon(state.mode === 'break' ? 'coffee' : state.mode === 'focus' ? 'target' : 'timer'), MODE_LABELS[state.mode]];
    mount(el, h('div', { class: 'card timer', style: { marginBottom: '1rem' } },
      h('span', { id: 'timer-display', class: 'timer-display', 'aria-live': 'off' }, display()),
      h('div', { class: 'grow' }, h('div', null, h('strong', null, label), state.pausedAt ? ' (en pausa)' : ''), taskTitle() ? h('div', { class: 'muted' }, taskTitle()) : null),
      state.pausedAt ? h('button', { class: 'btn', onclick: resume }, T.icon('play'), 'Reanudar') : h('button', { class: 'btn', onclick: pause }, T.icon('pause'), 'Pausa'),
      state.mode === 'break' ? h('button', { class: 'btn', onclick: discard }, T.icon('skip'), 'Saltar descanso')
        : h('button', { class: 'btn btn-primary', onclick: stopEarly }, T.icon('stop'), state.mode === 'focus' ? 'Terminar pomodoro' : 'Parar'),
      h('button', { class: 'btn btn-ghost', onclick: discard, title: 'Descarta sin registrar tiempo' }, T.icon('close'), 'Descartar')));
  }

  // Sección «Tiempo» en el detalle de tarea
  // Añade (o resta, con «-10») tiempo dedicado a mano, con deshacer
  function addTime(task, minutes) {
    if (!minutes) return;
    const before = { spentMin: task.spentMin, timeLog: (task.timeLog || []).slice() };
    if (!T.store.logTime(task.id, minutes, 'manual')) return;
    T.toast.show((minutes > 0 ? 'Añadidos ' : 'Restados ') + time.formatDuration(Math.abs(minutes)) + ' a «' + task.title + '»',
      { action: { label: 'Deshacer', fn: () => T.store.updateTask(task.id, before, { silentTouch: true }) } });
    if (minutes > 0) overEstimateCheck(task.id);
  }
  const compact = (m) => (m == null ? '' : m < 60 ? m + 'm' : Math.floor(m / 60) + 'h' + (m % 60 ? m % 60 + 'm' : ''));
  function parseSigned(text) {
    const m = /^\s*([+-]?)\s*(.+)$/.exec(text || '');
    if (!m) return null;
    const v = time.parseDuration(m[2]);
    return v == null ? null : (m[1] === '-' ? -v : v);
  }

  // Sección «Tiempo» del detalle: estimado (editable), dedicado (pomodoros + a mano) y restante
  function detailSection(task) {
    const est = task.estimateMin, spent = task.spentMin || 0;
    const rest = T.model.remainingMin(task);
    const over = est != null && spent > est;
    const pct = est ? Math.min(100, Math.round(100 * spent / est)) : 0;
    const running = state && state.taskId === task.id;
    const logs = task.timeLog || [];
    const manual = logs.filter((e) => e.source === 'manual').reduce((s, e) => s + e.minutes, 0);
    const sessions = logs.filter((e) => e.source !== 'manual').length;
    const f = time.formatDuration;

    const estInput = h('input', { id: 'td-estimate', class: 'input', value: compact(est), placeholder: 'p. ej. 45, 1h30m', 'aria-label': 'Tiempo estimado',
      onchange: (e) => {
        const v = e.target.value.trim();
        if (!v) return T.store.updateTask(task.id, { estimateMin: null });
        const m = time.parseDuration(v);
        if (m == null) { T.toast.error('Formato de tiempo no válido: usa 45, 45m, 1h o 1h30m'); e.target.value = compact(est); return; }
        T.store.updateTask(task.id, { estimateMin: m });
      } });
    const addInput = h('input', { id: 'td-add-time', class: 'input', placeholder: 'p. ej. 20, 1h, -10', style: { width: '130px' }, 'aria-label': 'Añadir tiempo dedicado (minutos; negativo para corregir)' });
    const submit = () => {
      const m = parseSigned(addInput.value);
      if (m == null) { T.toast.error('Indica un tiempo: 20, 1h, 1h30m o -10 para restar'); return; }
      addTime(task, m);
    };
    addInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });

    return T.views.taskDetail.section('Tiempo',
      h('div', { class: 'time-stats' },
        h('div', { class: 'time-stat' }, h('span', null, 'Estimado'), estInput),
        h('div', { class: 'time-stat' }, h('span', null, 'Dedicado'), h('strong', { id: 'td-spent' }, f(spent))),
        h('div', { class: 'time-stat' + (over ? ' over' : '') }, h('span', null, 'Restante'),
          h('strong', { id: 'td-remaining' }, rest == null ? '—' : f(rest)))),
      h('p', { class: 'muted small', style: { margin: '.35rem 0' } },
        est == null ? 'Sin estimación. '
          : over ? 'Excedida en ' + f(spent - est) + '. '
          : '',
        spent ? '(' + sessions + (sessions === 1 ? ' sesión' : ' sesiones') + ' de temporizador' + (manual ? ' · ' + f(manual) + ' añadidos a mano' : '') + ')' : ''),
      est ? h('div', { class: 'bar', role: 'progressbar', 'aria-label': 'Progreso respecto a la estimación', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100, style: { margin: '.4rem 0' } },
        h('span', { style: { width: pct + '%', background: over ? 'var(--warn)' : 'var(--ok)' } })) : null,
      h('div', { class: 'row', style: { marginTop: '.4rem' } },
        h('span', { class: 'small' }, 'Añadir tiempo:'), addInput, h('button', { class: 'btn btn-sm', onclick: submit }, 'Añadir'),
        [5, 15, 25].map((m) => h('button', { class: 'btn btn-sm', 'aria-label': 'Añadir ' + m + ' minutos', onclick: () => addTime(task, m) }, '+' + m))),
      h('div', { class: 'row', style: { marginTop: '.4rem' } }, running ? h('span', { class: 'chip chip-ok' }, T.icon('timer'), 'en curso ' + display() + ' (se suma al cerrar el pomodoro)')
        : h('button', { class: 'btn btn-sm btn-primary', disabled: T.model.isFinished(task), onclick: () => startTask(task.id) }, T.icon('play'), 'Empezar pomodoro')));
  }

  function init() {
    state = load();
    if (state && !state.ended && state.durationMs != null && !state.pausedAt && remainingMs() === 0) {
      // terminó con la pestaña cerrada
      state.ended = true; save();
      showAlarm('El pomodoro terminó mientras TaskMap estaba cerrado.');
      setTimeout(endDialog, 300);
    } else if (state && state.ended) setTimeout(endDialog, 300); // se cerró la app sin contestar: se vuelve a preguntar
    interval = setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    schedule(); tick();
  }

  T.views.taskDetail.topSections.push(detailSection);
  T.timer = { init, startTask, startStopwatch, startCountdown, startBreak, pause, resume, discard, stopEarly, stop: stopEarly, renderCard, taskSelect,
    titlePrefix, display, fmt, MODE_LABELS, state: () => state, _finish: () => finish() };
})();
