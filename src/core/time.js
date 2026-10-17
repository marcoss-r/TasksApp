// Utilidades de fecha y duración (lógica pura, sin DOM). Fechas ISO en zona local.
(function (root) {
  'use strict';
  const DAY_MS = 86400000;
  const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const WEEKDAY_LABELS = { mon: 'Lunes', tue: 'Martes', wed: 'Miércoles', thu: 'Jueves', fri: 'Viernes', sat: 'Sábado', sun: 'Domingo' };
  const SHORT_DAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const SHORT_MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  const pad2 = (n) => String(n).padStart(2, '0');
  const toDate = (d) => (d instanceof Date ? d : typeof d === 'string' ? parseISODate(d) : new Date(d));

  function toISODate(d) {
    d = toDate(d);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function toISODateTime(d) {
    d = toDate(d);
    return toISODate(d) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function todayISO(now) { return toISODate(now == null ? new Date() : new Date(now)); }

  function parseISODate(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(s || '');
    if (!m) return null;
    return new Date(+m[1], +m[2] - 1, +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0);
  }
  const hasTime = (s) => typeof s === 'string' && /T\d{2}:\d{2}/.test(s);

  // Deadline → ms. Sin hora = final del día.
  function parseDeadline(s) {
    if (!s) return null;
    const d = parseISODate(s);
    if (!d) return null;
    if (!hasTime(s)) d.setHours(23, 59, 59, 999);
    return d.getTime();
  }

  function startOfDay(ms) { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); }
  function addDaysMs(ms, n) { const d = new Date(ms); d.setDate(d.getDate() + n); return d.getTime(); }
  function addDays(iso, n) { const d = parseISODate(iso); d.setDate(d.getDate() + n); return toISODate(d); }
  function startOfWeek(ms) { const d = new Date(startOfDay(ms)); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return d.getTime(); }
  function weekdayKey(d) { return WEEKDAYS[(toDate(d).getDay() + 6) % 7]; }
  function daysBetween(aMs, bMs) { return Math.floor((startOfDay(bMs) - startOfDay(aMs)) / DAY_MS); }

  function hmToMin(hm) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(hm || '');
    return m ? +m[1] * 60 + +m[2] : null;
  }
  function minToHm(min) { min = Math.round(min); return pad2(Math.floor(min / 60)) + ':' + pad2(min % 60); }
  function msToHm(ms) { const d = new Date(ms); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }

  function formatDuration(min) {
    min = Math.round(min || 0);
    if (min < 60) return min + ' min';
    const h = Math.floor(min / 60), m = min % 60;
    return m ? h + ' h ' + m + ' min' : h + ' h';
  }

  // '45m' | '45' | '1h' | '1h30m' | '1.5h' | '1:30' → minutos
  function parseDuration(s) {
    if (s == null) return null;
    s = String(s).trim().toLowerCase().replace(',', '.');
    let m;
    if ((m = /^(\d+):(\d{2})$/.exec(s))) return +m[1] * 60 + +m[2];
    if ((m = /^(\d+(?:\.\d+)?)$/.exec(s))) return Math.round(+m[1]);
    if ((m = /^(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+)\s*(?:m|min))?$/.exec(s)) && (m[1] || m[2]))
      return Math.round((m[1] ? +m[1] * 60 : 0) + (m[2] ? +m[2] : 0));
    return null;
  }

  function formatDateEs(iso) {
    const d = parseISODate(iso);
    if (!d) return '';
    let out = SHORT_DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + SHORT_MONTHS[d.getMonth()];
    if (d.getFullYear() !== new Date().getFullYear()) out += ' ' + d.getFullYear();
    if (hasTime(iso)) out += ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    return out;
  }
  function relativeDayLabel(iso, now) {
    const d = parseISODate(iso);
    if (!d) return '';
    const diff = daysBetween(now == null ? Date.now() : now, d.getTime());
    const t = hasTime(iso) ? ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) : '';
    if (diff === 0) return 'Hoy' + t;
    if (diff === 1) return 'Mañana' + t;
    if (diff === -1) return 'Ayer' + t;
    return formatDateEs(iso);
  }

  const api = {
    DAY_MS, WEEKDAYS, WEEKDAY_LABELS, pad2, toISODate, toISODateTime, todayISO, parseISODate, hasTime, parseDeadline,
    startOfDay, addDays, addDaysMs, startOfWeek, weekdayKey, daysBetween, hmToMin, minToHm, msToHm,
    formatDuration, parseDuration, formatDateEs, relativeDayLabel
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.TaskMap = root.TaskMap || {}; root.TaskMap.time = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this);
