// Motor de prioridad efectiva (PLAN §4). Lógica pura.
// score = base × U_deadline × A_antigüedad ; efectivo = max(score, λ · max(efectivo de las tareas que dependen de ella))
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const time = isNode ? require('./time.js') : root.TaskMap.time;
  const model = isNode ? require('./model.js') : root.TaskMap.model;

  const MODES = { multiplicative: 'Multiplicativo con exponentes', additive: 'Aditivo ponderado', lexicographic: 'Lexicográfico (lista y luego tarea)' };
  const DEFAULTS = { mode: 'multiplicative', alpha: 1, beta: 0.7, additiveTaskWeight: 0.6, k: 1.5, horizonDays: 7, lambda: 0.9, agingRate: 0.02, agingCap: 0.5 };
  // Casos de calibración del PLAN §4.3 (prioridad de tarea, prioridad de lista)
  const CASES = [
    { id: 'A', label: 'Tarea P1 · lista P6', task: 1, list: 6 },
    { id: 'B', label: 'Tarea P6 · lista P1', task: 6, list: 1 },
    { id: 'C', label: 'Tarea P10 · lista P3 (trabajo)', task: 10, list: 3 },
    { id: 'D', label: 'Tarea P3 · lista P4 (ocio)', task: 3, list: 4 }
  ];
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  const weight = (p) => (11 - clamp(Math.round(p), 1, 10)) / 10; // P1 = 1.0 … P10 = 0.1

  function baseScore(taskPriority, listPriority, cfg) {
    cfg = Object.assign({}, DEFAULTS, cfg);
    const wt = weight(taskPriority), wl = weight(listPriority);
    if (cfg.mode === 'additive') return cfg.additiveTaskWeight * wt + (1 - cfg.additiveTaskWeight) * wl;
    if (cfg.mode === 'lexicographic') return wl + wt / 10; // la lista domina; la tarea desempata
    return Math.pow(wt, cfg.alpha) * Math.pow(wl, cfg.beta);
  }

  const remainingMin = model.remainingMin;

  // ctx: { now, freeMinutesUntil(ms, cap), horizonMinutes, defaultEstimateMin }
  function urgency(task, cfg, ctx) {
    cfg = Object.assign({}, DEFAULTS, cfg);
    // Fecha límite efectiva: la propia o el inicio del evento que prepara (ctx.deadlines, ver model.effectiveDeadlines)
    const dl = ctx.deadlines && ctx.deadlines.has(task.id) ? ctx.deadlines.get(task.id).ms : time.parseDeadline(task.deadline);
    if (dl == null) return { factor: 1, overdue: false, margin: null };
    const now = ctx.now;
    if (dl < now) return { factor: 1 + cfg.k + 0.5, overdue: true, margin: 0 };
    let H = ctx.horizonMinutes, free;
    const est = remainingMin(task, ctx.defaultEstimateMin);
    if (H > 0 && ctx.freeMinutesUntil) free = ctx.freeMinutesUntil(dl, H + est);
    else { H = cfg.horizonDays * 1440; free = (dl - now) / 60000; } // sin disponibilidad: horas de calendario
    const margin = free - est;
    return { factor: 1 + cfg.k * clamp(1 - margin / H, 0, 1), overdue: false, margin };
  }

  function aging(task, cfg, now) {
    cfg = Object.assign({}, DEFAULTS, cfg);
    const ref = Date.parse(task.lastTouchedAt || task.createdAt || '');
    const days = isNaN(ref) ? 0 : Math.max(0, time.daysBetween(ref, now));
    return { factor: 1 + Math.min(cfg.agingRate * days, cfg.agingCap), days };
  }


  // Devuelve Map id → { base, urgency, overdue, aging, own, effective, inheritedFrom, pinned }
  function computeScores(tasks, lists, cfg, ctx) {
    cfg = Object.assign({}, DEFAULTS, cfg);
    ctx = Object.assign({ now: Date.now() }, ctx);
    if (!ctx.deadlines) ctx.deadlines = model.effectiveDeadlines(tasks, ctx.now);
    const listById = new Map(lists.map((l) => [l.id, l]));
    const active = tasks.filter((t) => model.isActive(t, ctx.now) && !model.isEvent(t)); // los eventos no tienen prioridad
    const activeIds = new Set(active.map((t) => t.id));
    const out = new Map();
    const dependents = new Map();
    for (const t of active) {
      const l = listById.get(t.listId);
      const base = baseScore(t.priority, l ? l.priority : 10, cfg);
      const u = urgency(t, cfg, ctx), a = aging(t, cfg, ctx.now);
      const own = base * u.factor * a.factor;
      out.set(t.id, { base, urgency: u.factor, overdue: u.overdue, margin: u.margin, aging: a.factor, agingDays: a.days, own, effective: own, inheritedFrom: null, pinned: !!t.pinned, viaEvent: (ctx.deadlines.get(t.id) || {}).eventId || null });
      for (const d of t.dependsOn || []) if (activeIds.has(d)) { if (!dependents.has(d)) dependents.set(d, []); dependents.get(d).push(t.id); }
    }
    // Herencia: memo + protección ante ciclos (graph.js los rechaza al crearlos)
    const state = new Map(); // 1 = visitando, 2 = hecho
    function eff(id) {
      const e = out.get(id);
      if (state.get(id) === 2 || state.get(id) === 1) return e.effective;
      state.set(id, 1);
      for (const depId of dependents.get(id) || []) {
        const v = cfg.lambda * eff(depId);
        if (v > e.effective) { e.effective = v; e.inheritedFrom = depId; }
      }
      state.set(id, 2);
      return e.effective;
    }
    for (const id of out.keys()) eff(id);
    return out;
  }

  // Orden: fijadas primero; luego puntuación efectiva; desempate por prioridad y fecha de creación
  function compare(scores) {
    return (a, b) => {
      const sa = scores.get(a.id), sb = scores.get(b.id);
      if (!sa || !sb) return sa ? -1 : sb ? 1 : 0;
      if (sa.pinned !== sb.pinned) return sa.pinned ? -1 : 1;
      if (Math.abs(sb.effective - sa.effective) > 1e-9) return sb.effective - sa.effective;
      if (a.priority !== b.priority) return a.priority - b.priority;
      return (a.createdAt || '') < (b.createdAt || '') ? -1 : 1;
    };
  }

  // Desglose legible («¿por qué está aquí?»)
  function explain(s, titleOf) {
    if (!s) return [];
    const f = (x) => x.toFixed(3);
    const lines = [];
    if (s.pinned) lines.push('📌 Fijada manualmente arriba del todo');
    lines.push('Base (tarea × lista): ' + f(s.base));
    lines.push('Urgencia por deadline: ×' + s.urgency.toFixed(2) + (s.overdue ? ' (vencida)' : s.margin != null ? ' (margen ' + Math.round(s.margin / 60) + ' h libres)' : ' (sin deadline)'));
    if (s.viaEvent) lines.push('Debe estar lista antes del evento «' + (titleOf ? titleOf(s.viaEvent) : s.viaEvent) + '»');
    lines.push('Antigüedad: ×' + s.aging.toFixed(2) + ' (' + s.agingDays + ' días sin tocar)');
    lines.push('Puntuación propia: ' + f(s.own));
    if (s.inheritedFrom) lines.push('Heredada de «' + (titleOf ? titleOf(s.inheritedFrom) : s.inheritedFrom) + '» (λ): ' + f(s.effective));
    lines.push('Puntuación efectiva: ' + f(s.effective));
    return lines;
  }

  const api = { MODES, DEFAULTS, CASES, weight, baseScore, urgency, aging, remainingMin, computeScores, compare, explain };
  if (isNode) module.exports = api;
  else { root.TaskMap = root.TaskMap || {}; root.TaskMap.priority = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this);
