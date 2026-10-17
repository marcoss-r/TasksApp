// Estadísticas simples (lógica pura): tiempo por lista y semana, estimado vs. real.
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const time = isNode ? require('./time.js') : root.TaskMap.time;

  // Minutos registrados (timeLog) por lista entre [fromISO, toISO)
  function timePerList(tasks, fromISO, toISO) {
    const out = new Map();
    for (const t of tasks) for (const e of t.timeLog || []) {
      if (e.date >= fromISO && e.date < toISO) out.set(t.listId, (out.get(t.listId) || 0) + (e.minutes || 0));
    }
    return out;
  }
  // Minutos por día de la semana que empieza en weekStartISO (7 valores)
  function timePerDay(tasks, weekStartISO) {
    const days = Array.from({ length: 7 }, (_, i) => time.addDays(weekStartISO, i));
    const out = days.map(() => 0);
    for (const t of tasks) for (const e of t.timeLog || []) { const i = days.indexOf(e.date); if (i >= 0) out[i] += e.minutes || 0; }
    return { days, minutes: out };
  }
  // Tareas terminadas con estimación y tiempo registrado: totales y desviación por lista
  function estimateVsActual(tasks) {
    const done = tasks.filter((t) => t.status === 'done' && t.estimateMin > 0 && t.spentMin > 0);
    const perList = new Map();
    for (const t of done) {
      const r = perList.get(t.listId) || { count: 0, estimate: 0, actual: 0 };
      r.count++; r.estimate += t.estimateMin; r.actual += t.spentMin;
      perList.set(t.listId, r);
    }
    const total = done.reduce((s, t) => ({ count: s.count + 1, estimate: s.estimate + t.estimateMin, actual: s.actual + t.spentMin }), { count: 0, estimate: 0, actual: 0 });
    const worst = done.map((t) => ({ task: t, ratio: t.spentMin / t.estimateMin })).sort((a, b) => Math.abs(Math.log(b.ratio)) - Math.abs(Math.log(a.ratio))).slice(0, 5);
    return { perList, total, worst };
  }

  const api = { timePerList, timePerDay, estimateVsActual };
  if (isNode) module.exports = api;
  else { root.TaskMap = root.TaskMap || {}; root.TaskMap.stats = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this);
