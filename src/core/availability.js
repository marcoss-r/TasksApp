// Cálculo de huecos libres a partir de la plantilla semanal + excepciones por fecha (lógica pura).
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const time = isNode ? require('./time.js') : root.TaskMap.time;
  const MIN = 60000;

  // Franjas 'HH:MM' de un día: la excepción (aunque esté vacía) sustituye a la plantilla.
  function slotsForDate(av, iso) {
    if (!av) return [];
    if (av.overrides && Object.prototype.hasOwnProperty.call(av.overrides, iso)) return av.overrides[iso] || [];
    return (av.weekly && av.weekly[time.weekdayKey(iso)]) || [];
  }

  function at(iso, hm) { const d = time.parseISODate(iso); const m = time.hmToMin(hm); d.setHours(Math.floor(m / 60), m % 60, 0, 0); return d.getTime(); }

  function merge(slots) {
    slots.sort((a, b) => a.start - b.start);
    const out = [];
    for (const s of slots) {
      const last = out[out.length - 1];
      if (last && s.start <= last.end) last.end = Math.max(last.end, s.end);
      else out.push({ start: s.start, end: s.end, date: s.date });
    }
    return out;
  }

  // Intervalos libres [{start, end, date}] (ms) entre fromMs y toMs, fusionados y recortados.
  function freeSlots(av, fromMs, toMs) {
    const out = [];
    if (!(toMs > fromMs)) return out;
    for (let day = time.startOfDay(fromMs); day < toMs; day = time.addDaysMs(day, 1)) {
      const iso = time.toISODate(new Date(day));
      const daySlots = [];
      for (const s of slotsForDate(av, iso)) {
        if (time.hmToMin(s.start) == null || time.hmToMin(s.end) == null) continue;
        let start = at(iso, s.start), end = s.end === '24:00' || s.end === '00:00' ? time.addDaysMs(day, 1) : at(iso, s.end);
        start = Math.max(start, fromMs); end = Math.min(end, toMs);
        if (end > start) daySlots.push({ start, end, date: iso });
      }
      out.push(...merge(daySlots));
    }
    return out;
  }

  // Minutos libres en [fromMs, toMs]. capMinutes permite parar antes (optimización de la urgencia).
  function freeMinutesBetween(av, fromMs, toMs, capMinutes) {
    let sum = 0;
    if (!(toMs > fromMs)) return 0;
    for (let day = time.startOfDay(fromMs); day < toMs; day = time.addDaysMs(day, 1)) {
      const next = Math.min(time.addDaysMs(day, 1), toMs);
      for (const s of freeSlots(av, Math.max(day, fromMs), next)) sum += (s.end - s.start) / MIN;
      if (capMinutes != null && sum >= capMinutes) return sum;
    }
    return sum;
  }

  function templateWeeklyMinutes(av) {
    let sum = 0;
    for (const d of time.WEEKDAYS) for (const s of (av && av.weekly && av.weekly[d]) || []) {
      const a = time.hmToMin(s.start), b = s.end === '24:00' ? 1440 : time.hmToMin(s.end);
      if (a != null && b != null && b > a) sum += b - a;
    }
    return sum;
  }

  // ¿Cae el instante ms dentro de unas franjas semanales (timeWindows de una lista)? Sin franjas → siempre.
  function inWindows(windows, ms) {
    if (!windows) return true;
    const iso = time.toISODate(new Date(ms));
    const m = Math.round((ms - time.startOfDay(ms)) / MIN);
    return (windows[time.weekdayKey(iso)] || []).some((s) => m >= time.hmToMin(s.start) && m < (s.end === '24:00' ? 1440 : time.hmToMin(s.end)));
  }
  // Intersección de huecos con franjas semanales
  function clipToWindows(slots, windows) {
    if (!windows) return slots.map((s) => Object.assign({}, s));
    const out = [];
    for (const s of slots) for (const w of freeSlots({ weekly: windows }, s.start, s.end)) out.push(Object.assign({}, w, { date: s.date }));
    return out;
  }
  const hasWindows = (windows) => !!windows && time.WEEKDAYS.some((d) => (windows[d] || []).length);

  const api = { slotsForDate, freeSlots, freeMinutesBetween, templateWeeklyMinutes, inWindows, clipToWindows, hasWindows };
  if (isNode) module.exports = api;
  else { root.TaskMap = root.TaskMap || {}; root.TaskMap.availability = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this);
