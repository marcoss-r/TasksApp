// Temporizador de foco/descanso. Calcula el tiempo con Date.now() (Chrome ralentiza los timers en segundo plano).
// Al terminar: pitido (Web Audio), notificación del sistema y aviso destacado + título de la pestaña.
(function () {
  'use strict';
  const T = window.TaskMap;
  const { h, mount } = T.dom;
  const { time } = T;
  const KEY = 'taskmap_timer';
  // state: { mode: 'focus'|'break'|'flow', taskId, durationMs (null = cuenta hacia arriba), startedAt, pausedAt, pausedTotal, ended, count, nextTaskId }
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
    const p = settings().planner;
    if (p.method === 'flowtime' && !minutes) return start({ mode: 'flow', taskId, durationMs: null });
    start({ mode: 'focus', taskId, durationMs: (minutes || p.focusMin) * 60000 });
  }
  function startBlock(b) {
    const now = Date.now();
    const ms = b.end > now && b.start < now ? b.end - now : b.end - b.start; // si ya ha empezado, hasta su fin
    start({ mode: 'focus', taskId: b.taskId, durationMs: ms });
  }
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
    if (mini) mount(mini, state ? h('a', { href: '#/planner', class: 'file-status', title: 'Temporizador' }, (state.mode === 'break' ? '☕ ' : '⏱ ') + text + (state.pausedAt ? ' ⏸' : '')) : null);
    setTitle(state ? (state.ended ? '⏰ ¡Tiempo! · ' : (state.mode === 'break' ? '☕ ' : '⏱ ') + text + ' · ') : '');
    if (state && !state.ended && !state.pausedAt && remainingMs() === 0) finish();
  }
  function setTitle(prefix) { document.title = prefix + document.title.replace(/^(⏰ ¡Tiempo! · |[⏱☕] [\d:]+ · )/, ''); }
  const titlePrefix = () => (state ? (state.ended ? '⏰ ¡Tiempo! · ' : (state.mode === 'break' ? '☕ ' : '⏱ ') + display() + ' · ') : '');

  function finish() {
    state.ended = true; save();
    setTitle('⏰ ¡Tiempo! · ');
    beep();
    const isBreak = state.mode === 'break';
    const title = isBreak ? 'Fin del descanso' : '¡Bloque de foco terminado!';
    const body = isBreak ? 'Vuelve al trabajo cuando quieras.' : taskTitle();
    const sys = notify('TaskMap · ' + title, body);
    showAlarm(title + (body ? ' — ' + body : ''), sys);
    if (isBreak) breakEndDialog(); else focusEndDialog(elapsedMs());
  }

  function showAlarm(msg) {
    const box = document.getElementById('banners');
    if (!box) return;
    mount(box, h('div', { class: 'banner alarm', role: 'alert' }, '⏰ ' + msg, h('span', { class: 'grow' }), h('button', { class: 'btn btn-sm', onclick: clearAlarm }, 'Entendido')));
  }
  function clearAlarm() { const box = document.getElementById('banners'); if (box) mount(box); setTitle(''); }

  function overEstimateCheck(taskId) {
    const t = T.store.get(taskId);
    if (!t || t.estimateMin == null || t.spentMin <= t.estimateMin) return;
    T.modal.prompt('Has superado la estimación', '«' + t.title + '»: llevas ' + time.formatDuration(t.spentMin) + ' de ' + time.formatDuration(t.estimateMin) + ' estimados. Nueva estimación (min):', t.spentMin + 25, 'number')
      .then((v) => { if (v != null && v !== '' && +v >= 0) T.store.updateTask(taskId, { estimateMin: Math.round(+v) }); });
  }

  function nextBreakMinutes(count) {
    const p = settings().planner;
    return count % p.longBreakEvery === 0 ? p.longBreakMin : p.shortBreakMin;
  }

  // Al cerrar un bloque de foco: ¿Terminada? / Continuar en el siguiente / Registrar y parar
  function focusEndDialog(workedMs) {
    const taskId = state.taskId;
    const minutes = Math.max(1, Math.round(workedMs / 60000));
    const count = (state.count || 0) + 1;
    const brk = state.mode === 'flow' ? Math.max(5, Math.round(minutes * (settings().planner.breakRatio || 0.2))) : nextBreakMinutes(count);
    const t = T.store.get(taskId);
    T.modal.choice('Bloque terminado', h('div', null, h('p', null, (t ? '«' + t.title + '»' : 'Foco') + ': ' + time.formatDuration(minutes) + ' trabajados.'),
      h('p', { class: 'muted small' }, 'Se registrarán en el tiempo de la tarea. Descanso sugerido: ' + brk + ' min.')), [
      { label: 'Registrar y parar', value: 'stop' },
      { label: 'Continuar en el siguiente', value: 'continue' },
      { label: '✓ Terminada', primary: true, value: 'done' }
    ]).then((v) => {
      clearAlarm();
      if (!v) { discardIfEnded(); return; }
      if (t) T.store.logTime(taskId, minutes);
      if (v === 'done' && t) T.store.updateTask(taskId, { status: 'done' });
      state = Object.assign({}, state, { count });
      if (v === 'stop') discard();
      else startBreak(brk, v === 'continue' ? taskId : null);
      if (v !== 'done') overEstimateCheck(taskId);
    });
  }
  function discardIfEnded() { if (state && state.ended) discard(); }

  function breakEndDialog() {
    const nextId = state.nextTaskId;
    const t = nextId && T.store.get(nextId);
    T.modal.choice('Fin del descanso', t ? '¿Seguimos con «' + t.title + '»?' : '¿Empezar otro bloque de foco?', [
      { label: 'Parar', value: 'stop' }, { label: t ? '▶ Siguiente foco' : '▶ Foco sin tarea', primary: true, value: 'go' }
    ]).then((v) => {
      clearAlarm();
      if (v === 'go') startTask(nextId || null); else discard();
    });
  }

  // Parar antes de tiempo un foco (o un flowtime): abre el mismo cierre
  function stopEarly() {
    if (!state) return;
    if (state.mode === 'break') return discard();
    if (!state.pausedAt) state.pausedAt = Date.now();
    state.ended = true; save(); schedule();
    focusEndDialog(elapsedMs());
  }

  // ---------- Interfaz ----------
  function renderCard(el) {
    const tasks = T.selectors.sortTasks(T.store.getState().tasks.filter((t) => T.model.isActive(t) && !T.selectors.isBlocked(t))).slice(0, 100);
    if (!state) {
      const sel = h('select', { id: 'timer-task', class: 'input', style: { maxWidth: '320px' }, 'aria-label': 'Tarea para el temporizador' },
        h('option', { value: '' }, '(sin tarea)'), tasks.map((t) => h('option', { value: t.id }, t.title)));
      const p = settings().planner;
      return mount(el, h('div', { class: 'card timer', style: { marginBottom: '1rem' } },
        h('strong', null, '⏱ Temporizador'), sel,
        h('button', { id: 'timer-start', class: 'btn btn-primary', onclick: () => startTask(sel.value || null) }, p.method === 'flowtime' ? '▶ Empezar (flowtime)' : '▶ Foco ' + p.focusMin + ' min'),
        h('button', { class: 'btn', onclick: () => startBreak(p.shortBreakMin) }, '☕ Descanso ' + p.shortBreakMin + ' min')));
    }
    const label = state.mode === 'break' ? '☕ Descanso' : state.mode === 'flow' ? '🌊 Flowtime' : '🎯 Foco';
    mount(el, h('div', { class: 'card timer', style: { marginBottom: '1rem' } },
      h('span', { id: 'timer-display', class: 'timer-display', 'aria-live': 'off' }, display()),
      h('div', { class: 'grow' }, h('div', null, h('strong', null, label), state.pausedAt ? ' (en pausa)' : ''), taskTitle() ? h('div', { class: 'muted' }, taskTitle()) : null),
      state.pausedAt ? h('button', { class: 'btn', onclick: resume }, '▶ Reanudar') : h('button', { class: 'btn', onclick: pause }, '⏸ Pausa'),
      state.mode === 'break' ? h('button', { class: 'btn', onclick: discard }, '⏭ Saltar descanso')
        : h('button', { class: 'btn btn-primary', onclick: stopEarly }, state.mode === 'flow' ? '⏹ Parar y descansar' : '⏹ Terminar bloque'),
      h('button', { class: 'btn btn-ghost', onclick: discard, title: 'Descarta sin registrar tiempo' }, '✕ Descartar')));
  }

  // Sección «Tiempo» en el detalle de tarea
  function detailSection(task) {
    const pct = task.estimateMin ? Math.min(100, Math.round(100 * task.spentMin / task.estimateMin)) : 0;
    const over = task.estimateMin != null && task.spentMin > task.estimateMin;
    const running = state && state.taskId === task.id;
    return T.views.taskDetail.section('Tiempo',
      h('div', { class: 'row' }, h('span', null, time.formatDuration(task.spentMin) + ' registrados' + (task.estimateMin != null ? ' de ' + time.formatDuration(task.estimateMin) : '')),
        over ? h('span', { class: 'chip chip-warn' }, 'supera la estimación') : null),
      task.estimateMin ? h('div', { class: 'bar', role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100, style: { margin: '.4rem 0' } },
        h('span', { style: { width: pct + '%', background: over ? 'var(--warn)' : 'var(--ok)' } })) : null,
      h('div', { class: 'row' }, running ? h('span', { class: 'chip chip-ok' }, '⏱ en curso ' + display())
        : h('button', { class: 'btn btn-sm btn-primary', disabled: T.model.isFinished(task), onclick: () => startTask(task.id) }, '▶ Empezar foco')));
  }

  function init() {
    state = load();
    if (state && !state.ended && state.durationMs != null && !state.pausedAt && remainingMs() === 0) {
      // terminó con la pestaña cerrada
      state.ended = true; save();
      showAlarm('El bloque terminó mientras TaskMap estaba cerrado.');
      setTimeout(() => (state.mode === 'break' ? breakEndDialog() : focusEndDialog(state.durationMs)), 300);
    } else if (state && state.ended) discard();
    interval = setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    schedule(); tick();
  }

  T.views.taskDetail.sections.push(detailSection);
  T.timer = { init, startTask, startBlock, startBreak, pause, resume, discard, stopEarly, renderCard, titlePrefix, state: () => state, _finish: () => finish() };
})();
