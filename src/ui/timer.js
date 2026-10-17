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

  // Aviso antes de que empiece un evento (solo con la app abierta)
  let lastEventCheck = 0;
  function checkEventReminders() {
    const lead = settings().eventReminderMin;
    const now = Date.now();
    if (!lead || now - lastEventCheck < 20000) return;
    lastEventCheck = now;
    let done = [];
    try { done = JSON.parse(localStorage.getItem('taskmap_reminded') || '[]'); } catch (e) { done = []; }
    for (const ev of T.selectors.eventsBetween(now, now + lead * 60000)) {
      const r = T.model.eventRange(ev), key = ev.id + '@' + ev.eventStart;
      if (r.start <= now || done.includes(key) || !T.model.isActive(ev)) continue;
      done.push(key);
      const mins = Math.max(1, Math.round((r.start - now) / 60000));
      const msg = '«' + ev.title + '» empieza en ' + mins + ' min (' + time.msToHm(r.start) + ')';
      ensureAudio();
      notify('TaskMap · Próximo evento', msg);
      T.toast.show('📅 ' + msg, { timeout: 15000, action: { label: 'Ver', fn: () => T.app.selectTask(ev.id) } });
      beep();
    }
    try { localStorage.setItem('taskmap_reminded', JSON.stringify(done.slice(-200))); } catch (e) { /* sin almacenamiento */ }
  }

  function tick() {
    checkEventReminders();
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
      if (t) T.store.logTime(taskId, minutes, 'timer');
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
    const tasks = T.selectors.sortTasks(T.store.getState().tasks.filter((t) => T.model.isActive(t) && !T.model.isEvent(t) && !T.selectors.isBlocked(t))).slice(0, 100);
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

  // Sección «Tiempo» del detalle: estimado (editable), dedicado (pomodoros + a mano) y restante (lo que usa el planificador)
  function detailSection(task) {
    if (T.model.isEvent(task)) return null; // un evento no se cronometra: dura lo que dura
    const def = settings().planner.defaultEstimateMin;
    const est = task.estimateMin, spent = task.spentMin || 0;
    const rest = T.model.remainingMin(task, def);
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
          h('strong', { id: 'td-remaining' }, est == null ? '≈ ' + f(rest) : f(rest)))),
      h('p', { class: 'muted small', style: { margin: '.35rem 0' } },
        est == null ? 'Sin estimación: el planificador la trata como ' + f(def) + ' restantes. '
          : over ? 'Excedida en ' + f(spent - est) + ': el planificador ya no la programa hasta que reestimes. '
          : 'El planificador y la urgencia usan el tiempo restante. ',
        spent ? '(' + sessions + (sessions === 1 ? ' sesión' : ' sesiones') + ' de temporizador' + (manual ? ' · ' + f(manual) + ' añadidos a mano' : '') + ')' : ''),
      est ? h('div', { class: 'bar', role: 'progressbar', 'aria-label': 'Progreso respecto a la estimación', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100, style: { margin: '.4rem 0' } },
        h('span', { style: { width: pct + '%', background: over ? 'var(--warn)' : 'var(--ok)' } })) : null,
      h('div', { class: 'row', style: { marginTop: '.4rem' } },
        h('span', { class: 'small' }, 'Añadir tiempo:'), addInput, h('button', { class: 'btn btn-sm', onclick: submit }, 'Añadir'),
        [5, 15, 25].map((m) => h('button', { class: 'btn btn-sm', 'aria-label': 'Añadir ' + m + ' minutos', onclick: () => addTime(task, m) }, '+' + m))),
      h('div', { class: 'row', style: { marginTop: '.4rem' } }, running ? h('span', { class: 'chip chip-ok' }, '⏱ en curso ' + display() + ' (se suma al cerrar el bloque)')
        : h('button', { class: 'btn btn-sm btn-primary', disabled: T.model.isFinished(task), onclick: () => startTask(task.id) }, '▶ Empezar pomodoro')));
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

  T.views.taskDetail.topSections.push(detailSection);
  T.timer = { init, startTask, startBlock, startBreak, pause, resume, discard, stopEarly, renderCard, titlePrefix, state: () => state, _finish: () => finish() };
})();
