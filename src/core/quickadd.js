// Alta rápida: «título !2 @mañana ~45m #etiqueta» → campos de tarea (lógica pura).
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const time = isNode ? require('./time.js') : root.TaskMap.time;

  const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const DAYS = { lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6, domingo: 0 };

  // Devuelve 'YYYY-MM-DD' o null. Un día de la semana es su próxima aparición (hoy incluido).
  function parseDateWord(word, now) {
    const w = norm(word);
    const today = new Date(now); today.setHours(0, 0, 0, 0);
    const plus = (n) => { const d = new Date(today); d.setDate(d.getDate() + n); return time.toISODate(d); };
    if (w === 'hoy') return plus(0);
    if (w === 'manana') return plus(1);
    if (w === 'pasado' || w === 'pasadomanana') return plus(2);
    if (w in DAYS) return plus((DAYS[w] - today.getDay() + 7) % 7);
    let m;
    if ((m = /^\+(\d+)d?$/.exec(w))) return plus(+m[1]);
    if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(w))) return time.parseISODate(w) ? w : null;
    if ((m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/.exec(w))) {
      let y = m[3] ? +m[3] : today.getFullYear();
      if (y < 100) y += 2000;
      const d = new Date(y, +m[2] - 1, +m[1]);
      if (d.getMonth() !== +m[2] - 1) return null;
      if (!m[3] && d < today) d.setFullYear(y + 1); // 05/01 en diciembre → año siguiente
      return time.toISODate(d);
    }
    return null;
  }

  function parseQuickAdd(text, now) {
    now = now == null ? Date.now() : now;
    const out = { title: '', tags: [] };
    const rest = [];
    let date = null, hm = null;
    for (const tok of String(text || '').trim().split(/\s+/)) {
      let m;
      if ((m = /^!(10|[1-9])$/.exec(tok))) out.priority = +m[1];
      else if ((m = /^~(.+)$/.exec(tok)) && time.parseDuration(m[1]) != null) out.estimateMin = time.parseDuration(m[1]);
      else if ((m = /^#([\p{L}\p{N}_-]+)$/u.exec(tok))) out.tags.push(m[1]);
      else if ((m = /^@(\d{1,2}:\d{2})$/.exec(tok))) hm = m[1].padStart(5, '0');
      else if ((m = /^@(.+?)(?:@?(\d{1,2}:\d{2}))?$/.exec(tok)) && parseDateWord(m[1], now)) { date = parseDateWord(m[1], now); if (m[2]) hm = m[2].padStart(5, '0'); }
      else if (tok) rest.push(tok);
    }
    if (hm && !date) date = time.todayISO(now);
    if (date) out.deadline = hm ? date + 'T' + hm : date;
    out.title = rest.join(' ');
    return out;
  }

  const api = { parseQuickAdd, parseDateWord };
  if (isNode) module.exports = api;
  else { root.TaskMap = root.TaskMap || {}; root.TaskMap.quickadd = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this);
