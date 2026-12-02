// Fábricas y validación de entidades (lógica pura).
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const dep = (name) => (isNode ? require('./' + name + '.js') : root.TaskMap[name]);
  const time = dep('time');

  const SCHEMA_VERSION = 5;
  const STATUSES = ['todo', 'doing', 'done', 'cancelled'];
  const STATUS_LABELS = { todo: 'Pendiente', doing: 'En curso', done: 'Hecha', cancelled: 'Cancelada' };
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
  const isFinished = (t) => t.status === 'done' || t.status === 'cancelled';
  const isActive = (t) => !isFinished(t);
  // Tiempo restante = estimado − dedicado (nunca negativo); null si no hay estimación.
  const remainingMin = (t) => (t.estimateMin == null ? null : Math.max(0, t.estimateMin - (t.spentMin || 0)));

  function createList(f) {
    f = f || {};
    const now = timestamp();
    return {
      id: f.id || newId('lst'), name: (f.name || 'Nueva lista').trim(), color: f.color || LIST_COLORS[0], icon: f.icon || '',
      priority: clampPriority(f.priority), order: f.order || 0, archived: !!f.archived, createdAt: f.createdAt || now, updatedAt: f.updatedAt || now
    };
  }

  function createTask(f) {
    f = f || {};
    const now = timestamp();
    return {
      id: f.id || newId('tsk'), listId: f.listId, title: (f.title || '').trim() || 'Sin título', description: f.description || '',
      priority: clampPriority(f.priority),
      status: STATUSES.includes(f.status) ? f.status : 'todo', deadline: f.deadline || null,
      estimateMin: f.estimateMin == null || f.estimateMin === '' ? null : Math.max(0, Math.round(+f.estimateMin)),
      spentMin: f.spentMin || 0,
      dependsOn: (f.dependsOn || []).slice(), blockers: (f.blockers || []).map((b) => Object.assign({}, b)),
      checklist: (f.checklist || []).map((c) => Object.assign({}, c)), tags: (f.tags || []).slice(), recurrence: f.recurrence || null,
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
      timer: { focusMin: 25, shortBreakMin: 5, longBreakMin: 15, longBreakEvery: 4 },
      theme: 'system', nextCount: 10, notifications: true, sound: true, schemaVersion: SCHEMA_VERSION
    };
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
    // Los eventos de esquemas < 5 no tenían prioridad: la migración 4 → 5 los convierte en tareas normales.
    if (!(t.priority >= 1 && t.priority <= 10) && !(t.kind === 'event' && t.priority == null)) e.push(t.id + ': prioridad fuera de 1–10');
    if (!STATUSES.includes(t.status)) e.push(t.id + ': estado no válido');
    if (listIds && !listIds.has(t.listId)) e.push(t.id + ': lista inexistente');
    if (t.deadline && time.parseDeadline(t.deadline) == null) e.push(t.id + ': deadline no válido');
    // Pueden faltar (se completan como listas vacías al normalizar), pero si están deben ser listas
    if ((t.dependsOn != null && !Array.isArray(t.dependsOn)) || (t.blockers != null && !Array.isArray(t.blockers))) e.push(t.id + ': dependsOn/blockers deben ser listas');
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
    return e;
  }

  const api = {
    SCHEMA_VERSION, STATUSES, STATUS_LABELS, LIST_COLORS, newId, timestamp, clampPriority, isFinished, isActive, remainingMin,
    createList, createTask, createBlocker, createChecklistItem, defaultSettings, validateList, validateTask, validateData
  };
  if (isNode) module.exports = api;
  else { root.TaskMap = root.TaskMap || {}; root.TaskMap.model = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this);
