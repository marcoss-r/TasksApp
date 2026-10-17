// Fábricas y validación de entidades (lógica pura).
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const dep = (name) => (isNode ? require('./' + name + '.js') : root.TaskMap[name]);
  const time = dep('time');

  const SCHEMA_VERSION = 4;
  const STATUSES = ['todo', 'doing', 'done', 'cancelled'];
  const STATUS_LABELS = { todo: 'Pendiente', doing: 'En curso', done: 'Hecha', cancelled: 'Cancelada' };
  const ENERGIES = ['low', 'medium', 'high'];
  const ENERGY_LABELS = { low: 'Baja', medium: 'Media', high: 'Alta' };
  const LIST_COLORS = ['#4F7BF7', '#E8590C', '#2F9E44', '#AE3EC9', '#F59F00', '#1098AD', '#E64980', '#5C7CFA', '#74B816', '#868E96'];

  function newId(prefix) {
    const c = root.crypto;
    const uuid = c && c.randomUUID ? c.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
    return prefix + '_' + uuid;
  }
  // Marca de tiempo ISO 8601 con desfase local, p. ej. 2026-10-17T11:30:00.000+02:00
  function timestamp(ms) {
    const d = new Date(ms == null ? Date.now() : ms);
    const off = -d.getTimezoneOffset(), sign = off >= 0 ? '+' : '-', a = Math.abs(off);
    return time.toISODate(d) + 'T' + time.pad2(d.getHours()) + ':' + time.pad2(d.getMinutes()) + ':' + time.pad2(d.getSeconds()) +
      '.' + String(d.getMilliseconds()).padStart(3, '0') + sign + time.pad2(Math.floor(a / 60)) + ':' + time.pad2(a % 60);
  }
  const clampPriority = (p, def) => { const n = Math.round(Number(p)); return n >= 1 && n <= 10 ? n : def == null ? 5 : def; };
  // Evento: compromiso con fecha y hora fijas (kind 'event', eventStart/eventEnd 'YYYY-MM-DDTHH:MM')
  const isEvent = (t) => t.kind === 'event';
  function eventRange(t) {
    const s = time.parseISODate(t.eventStart);
    if (!s) return null;
    const start = s.getTime();
    const e = time.parseISODate(t.eventEnd);
    const end = e && e.getTime() > start ? e.getTime() : start + 3600000; // sin fin válido: 1 h
    return { start, end };
  }
  // Terminada = hecha o cancelada; un evento cuya hora de fin ya pasó también cuenta como terminado
  function isFinished(t, now) {
    if (t.status === 'done' || t.status === 'cancelled') return true;
    // `now` solo si es una marca de tiempo: así sirve como callback de filter() (que pasa el índice)
    if (isEvent(t)) { const r = eventRange(t); return !!r && r.end <= (typeof now === 'number' && now > 1e11 ? now : Date.now()); }
    return false;
  }
  const isActive = (t, now) => !isFinished(t, now);
  // Eventos (no cancelados ni hechos) que se solapan con el rango de `candidate` (que puede no estar aún en tasks).
  // Tocarse (fin = inicio) no es solaparse.
  function eventConflicts(tasks, candidate) {
    const r = eventRange(candidate);
    if (!r) return [];
    return tasks.filter((t) => isEvent(t) && t.id !== candidate.id && t.status !== 'cancelled' && t.status !== 'done')
      .filter((t) => { const o = eventRange(t); return o && o.start < r.end && r.start < o.end; });
  }
  // Fecha límite efectiva (ms): la propia o el inicio del evento más próximo que dependa (directa o indirectamente) de la tarea.
  // Devuelve Map id → { ms, eventId } para las tareas activas que tengan alguna.
  function effectiveDeadlines(tasks, now) {
    const byId = new Map(tasks.map((t) => [t.id, t]));
    const out = new Map();
    const offer = (id, ms, eventId) => { const cur = out.get(id); if (!cur || ms < cur.ms) out.set(id, { ms, eventId }); };
    for (const t of tasks) {
      if (isFinished(t, now)) continue;
      if (isEvent(t)) { const r = eventRange(t); if (r) offer(t.id, r.start, null); }
      else if (t.deadline) { const ms = time.parseDeadline(t.deadline); if (ms != null) offer(t.id, ms, null); }
    }
    for (const ev of tasks) {
      if (!isEvent(ev) || isFinished(ev, now)) continue;
      const r = eventRange(ev); if (!r) continue;
      const seen = new Set(), stack = (ev.dependsOn || []).slice();
      while (stack.length) {
        const id = stack.pop();
        if (seen.has(id)) continue;
        seen.add(id);
        const p = byId.get(id);
        if (!p || isFinished(p, now)) continue;
        offer(id, r.start, ev.id);
        stack.push(...(p.dependsOn || []));
      }
    }
    return out;
  }
  // Tiempo restante = estimado − dedicado (nunca negativo). Sin estimación se usa defaultEstimateMin.
  const remainingMin = (t, def) => Math.max(0, (t.estimateMin == null ? def || 0 : t.estimateMin) - (t.spentMin || 0));

  function emptyQuota() { return { minMinutesPerWeek: null, minPercentOfFree: null, maxMinutesPerDay: null, maxPercentOfFree: null }; }

  function createList(f) {
    f = f || {};
    const now = timestamp();
    return {
      id: f.id || newId('lst'), name: (f.name || 'Nueva lista').trim(), color: f.color || LIST_COLORS[0], icon: f.icon || '',
      priority: clampPriority(f.priority), order: f.order || 0, quota: Object.assign(emptyQuota(), f.quota || {}),
      timeWindows: f.timeWindows || null, archived: !!f.archived, createdAt: f.createdAt || now, updatedAt: f.updatedAt || now
    };
  }

  function createTask(f) {
    f = f || {};
    const now = timestamp();
    return {
      id: f.id || newId('tsk'), listId: f.listId, title: (f.title || '').trim() || 'Sin título', description: f.description || '',
      priority: f.kind === 'event' ? null : clampPriority(f.priority), // un evento es fijo: sin prioridad
      status: STATUSES.includes(f.status) ? f.status : 'todo', deadline: f.deadline || null,
      estimateMin: f.estimateMin == null || f.estimateMin === '' ? null : Math.max(0, Math.round(+f.estimateMin)),
      spentMin: f.spentMin || 0, splittable: f.splittable !== false, energy: ENERGIES.includes(f.energy) ? f.energy : 'medium',
      dependsOn: (f.dependsOn || []).slice(), blockers: (f.blockers || []).map((b) => Object.assign({}, b)),
      checklist: (f.checklist || []).map((c) => Object.assign({}, c)), tags: (f.tags || []).slice(), recurrence: f.recurrence || null,
      kind: f.kind === 'event' ? 'event' : 'task', eventStart: f.eventStart || null, eventEnd: f.eventEnd || null,
      pinned: !!f.pinned, myDay: f.myDay || null, timeLog: (f.timeLog || []).map((e) => Object.assign({}, e)),
      createdAt: f.createdAt || now, updatedAt: f.updatedAt || now, completedAt: f.completedAt || null, lastTouchedAt: f.lastTouchedAt || now
    };
  }

  function createBlocker(text, since, reviewDate) {
    return { id: newId('blk'), text: (text || '').trim(), since: since || time.todayISO(), reviewDate: reviewDate || null, resolved: false, resolvedAt: null };
  }
  function createChecklistItem(text) { return { id: newId('chk'), text: (text || '').trim(), done: false }; }

  function defaultSettings() {
    return {
      priority: { mode: 'multiplicative', alpha: 1, beta: 0.7, additiveTaskWeight: 0.6, k: 1.5, horizonDays: 7, lambda: 0.9, agingRate: 0.02, agingCap: 0.5 },
      planner: { method: 'pomodoro', focusMin: 25, shortBreakMin: 5, longBreakMin: 15, longBreakEvery: 4, blockMaxMin: 90, breakRatio: 0.2, minBlockMin: 10, defaultEstimateMin: 25, horizon: 'week' },
      theme: 'system', nextCount: 10, notifications: true, sound: true, eventReminderMin: 15, schemaVersion: SCHEMA_VERSION
    };
  }

  function defaultAvailability() {
    const evening = () => [{ start: '18:00', end: '21:00' }];
    return {
      weekly: { mon: evening(), tue: evening(), wed: evening(), thu: evening(), fri: evening(),
        sat: [{ start: '10:00', end: '13:00' }, { start: '17:00', end: '20:00' }], sun: [{ start: '10:00', end: '13:00' }] },
      overrides: {}
    };
  }

  const HM = /^\d{2}:\d{2}$/;
  function validateSlots(slots, where, errors) {
    if (!Array.isArray(slots)) { errors.push(where + ': debe ser una lista de franjas'); return; }
    slots.forEach((s, i) => {
      if (!s || !HM.test(s.start) || !HM.test(s.end)) errors.push(where + '[' + i + ']: formato HH:MM');
      else if (s.end <= s.start) errors.push(where + '[' + i + ']: el fin debe ser posterior al inicio');
    });
  }
  function validateList(l) {
    const e = [];
    if (!l || typeof l.id !== 'string') e.push('lista sin id');
    else {
      if (!l.name) e.push(l.id + ': sin nombre');
      if (!(l.priority >= 1 && l.priority <= 10)) e.push(l.id + ': prioridad fuera de 1–10');
    }
    return e;
  }
  function validateTask(t, listIds) {
    const e = [];
    if (!t || typeof t.id !== 'string') return ['tarea sin id'];
    if (!t.title) e.push(t.id + ': sin título');
    if (t.kind === 'event' ? t.priority != null : !(t.priority >= 1 && t.priority <= 10)) e.push(t.id + (t.kind === 'event' ? ': un evento no tiene prioridad' : ': prioridad fuera de 1–10'));
    if (!STATUSES.includes(t.status)) e.push(t.id + ': estado no válido');
    if (listIds && !listIds.has(t.listId)) e.push(t.id + ': lista inexistente');
    if (t.deadline && time.parseDeadline(t.deadline) == null) e.push(t.id + ': deadline no válido');
    if (t.kind === 'event' && !eventRange(t)) e.push(t.id + ': evento sin fecha de inicio válida');
    if (!Array.isArray(t.dependsOn) || !Array.isArray(t.blockers)) e.push(t.id + ': dependsOn/blockers deben ser listas');
    return e;
  }
  function validateAvailability(a) {
    const e = [];
    if (!a || typeof a.weekly !== 'object') return ['disponibilidad sin plantilla semanal'];
    for (const d of time.WEEKDAYS) if (a.weekly[d]) validateSlots(a.weekly[d], 'weekly.' + d, e);
    for (const k in a.overrides || {}) validateSlots(a.overrides[k], 'overrides.' + k, e);
    return e;
  }
  // Valida un volcado completo (export / archivo vinculado)
  function validateData(d) {
    if (!d || typeof d !== 'object') return ['no es un objeto JSON'];
    if (!Array.isArray(d.lists) || !Array.isArray(d.tasks)) return ['faltan "lists" o "tasks"'];
    const e = [];
    const listIds = new Set(d.lists.map((l) => l.id));
    d.lists.forEach((l) => e.push(...validateList(l)));
    d.tasks.forEach((t) => e.push(...validateTask(t, listIds)));
    if (d.availability) e.push(...validateAvailability(d.availability));
    return e;
  }

  const api = {
    SCHEMA_VERSION, STATUSES, STATUS_LABELS, ENERGIES, ENERGY_LABELS, LIST_COLORS, newId, timestamp, clampPriority, isFinished, isActive, isEvent, eventRange, eventConflicts, effectiveDeadlines, remainingMin,
    emptyQuota, createList, createTask, createBlocker, createChecklistItem, defaultSettings, defaultAvailability,
    validateList, validateTask, validateAvailability, validateData
  };
  if (isNode) module.exports = api;
  else { root.TaskMap = root.TaskMap || {}; root.TaskMap.model = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this);
