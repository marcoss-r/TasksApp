// Generador de planes (PLAN §6.3): greedy cronológico con cuotas por lista, dependencias, splittable y deadlines.
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const dep = (n) => (isNode ? require('./' + n + '.js') : root.TaskMap[n]);
  const time = dep('time'), availability = dep('availability'), model = dep('model');
  const MIN = 60000;

  const METHODS = {
    pomodoro: { label: 'Pomodoro', fixed: true, preset: { focusMin: 25, shortBreakMin: 5, longBreakMin: 15, longBreakEvery: 4 } },
    pomodoro52: { label: 'Pomodoro largo (52/17)', fixed: true, preset: { focusMin: 52, shortBreakMin: 17, longBreakMin: 17, longBreakEvery: 1 } },
    timeblocking: { label: 'Time-blocking', fixed: false, preset: { blockMaxMin: 90, breakRatio: 0.2 } },
    frog: { label: 'Eat the frog', fixed: false, preset: { blockMaxMin: 90, breakRatio: 0.2 } },
    flowtime: { label: 'Flowtime', fixed: false, preset: { blockMaxMin: 60, breakRatio: 0.2 } }
  };
  const DEFAULTS = { method: 'pomodoro', focusMin: 25, shortBreakMin: 5, longBreakMin: 15, longBreakEvery: 4, blockMaxMin: 90, breakRatio: 0.2, minBlockMin: 10, defaultEstimateMin: 25 };

  let nowRef = Date.now(); // «ahora» del cálculo en curso (los eventos pasados cuentan como terminados)
  const isFinished = (t) => model.isFinished(t, nowRef);
  const openBlockers = (t) => (t.blockers || []).some((b) => !b.resolved);
  const remainingOf = model.remainingMin; // estimado − dedicado

  // Resta intervalos ocupados a los huecos libres
  function subtract(slots, busy) {
    let out = slots.map((s) => Object.assign({}, s));
    for (const b of busy) {
      const next = [];
      for (const s of out) {
        if (b.end <= s.start || b.start >= s.end) { next.push(s); continue; }
        if (b.start > s.start) next.push(Object.assign({}, s, { end: b.start }));
        if (b.end < s.end) next.push(Object.assign({}, s, { start: b.end }));
      }
      out = next;
    }
    return out.sort((a, b) => a.start - b.start);
  }

  // Mínimo semanal de una lista: el mayor entre minutos y % del tiempo libre semanal
  function weeklyMinimum(list, weekFreeMinutes) {
    const q = list.quota || {};
    return Math.max(q.minMinutesPerWeek || 0, q.minPercentOfFree ? (q.minPercentOfFree / 100) * weekFreeMinutes : 0);
  }
  // Tope diario: el menor entre minutos/día y % del tiempo libre de ese día
  function dailyMaximum(list, dayFreeMinutes) {
    const q = list.quota || {};
    return Math.min(q.maxMinutesPerDay != null && q.maxMinutesPerDay !== '' ? +q.maxMinutesPerDay : Infinity,
      q.maxPercentOfFree ? (q.maxPercentOfFree / 100) * dayFreeMinutes : Infinity);
  }

  // Aviso de configuración: suma de mínimos frente al tiempo libre semanal
  function quotaWarnings(lists, weekFreeMinutes) {
    const w = [];
    const active = lists.filter((l) => !l.archived);
    const pct = active.reduce((s, l) => s + ((l.quota && l.quota.minPercentOfFree) || 0), 0);
    const total = active.reduce((s, l) => s + weeklyMinimum(l, weekFreeMinutes), 0);
    if (pct > 100) w.push('La suma de mínimos en % (' + pct + ' %) supera el 100 % del tiempo libre.');
    if (total > weekFreeMinutes) w.push('La suma de mínimos (' + time.formatDuration(total) + ') supera el tiempo libre semanal (' + time.formatDuration(weekFreeMinutes) + ').');
    return w;
  }

  function generatePlan(input) {
    nowRef = input.now != null ? input.now : Date.now();
    const cfg = Object.assign({}, DEFAULTS, input.settings);
    const method = METHODS[cfg.method] ? cfg.method : 'pomodoro';
    const fixedMode = METHODS[method].fixed;
    const scores = input.scores || new Map();
    const lists = input.lists || [];
    const listById = new Map(lists.map((l) => [l.id, l]));
    const fixed = (input.fixedBlocks || []).map((b) => Object.assign({}, b, { pinned: true }));
    const prioritize = new Set(input.prioritize || []);
    const allTasks = input.tasks || [];
    const byId = new Map(allTasks.map((t) => [t.id, t]));
    const minBlock = cfg.minBlockMin * MIN;
    const warnings = [];

    // Eventos: compromisos con hora fija. Ocupan su hueco (no se planifica nada encima) y «terminan» a su hora de fin.
    const events = allTasks.filter((t) => model.isEvent(t) && t.status !== 'cancelled' && model.eventRange(t));
    const eventBusy = events.map((e) => model.eventRange(e));
    const inputSlots = (input.slots || []).filter((s) => s.end > s.start);
    const hFrom = input.from != null ? input.from : inputSlots.length ? inputSlots[0].start : nowRef;
    const hTo = input.to != null ? input.to : inputSlots.length ? inputSlots[inputSlots.length - 1].end : nowRef;
    const baseSlots = subtract(inputSlots, eventBusy);
    const slots = subtract(baseSlots, fixed).filter((s) => s.end - s.start >= 5 * MIN);
    const freeTotal = slots.reduce((s, x) => s + (x.end - x.start) / MIN, 0);
    const dayFree = {};
    for (const s of baseSlots) dayFree[s.date] = (dayFree[s.date] || 0) + (s.end - s.start) / MIN;

    // Estado por tarea
    const remaining = new Map(), completion = new Map();
    const active = allTasks.filter((t) => !isFinished(t) && !model.isEvent(t));
    for (const e of events) if (!isFinished(e)) completion.set(e.id, model.eventRange(e).end); // lo que depende de un evento va después
    for (const t of active) remaining.set(t.id, remainingOf(t, cfg.defaultEstimateMin));
    for (const b of fixed) if (b.type === 'focus' && remaining.has(b.taskId)) {
      const r = Math.max(0, remaining.get(b.taskId) - (b.end - b.start) / MIN);
      remaining.set(b.taskId, r);
      if (r === 0) completion.set(b.taskId, Math.max(completion.get(b.taskId) || 0, b.end));
    }
    const executable = active.filter((t) => !openBlockers(t) && listById.has(t.listId));

    // Cuotas
    const weekFree = input.weekFreeMinutes != null ? input.weekFreeMinutes : freeTotal;
    const focusRatio = fixedMode ? cfg.focusMin / (cfg.focusMin + cfg.shortBreakMin) : 1 / (1 + cfg.breakRatio);
    const quota = new Map();
    for (const l of lists) {
      const weekly = weeklyMinimum(l, weekFree);
      const hasTasks = executable.some((t) => t.listId === l.id && remainingOf(t, cfg.defaultEstimateMin) > 0);
      const target = hasTasks && weekFree > 0 ? weekly * Math.min(1, freeTotal / weekFree) : 0; // sin tareas ejecutables cede su cuota
      const windows = availability.hasWindows(l.timeWindows) ? l.timeWindows : null;
      const winSlots = availability.clipToWindows(slots, windows);
      quota.set(l.id, { listId: l.id, target, weekly, assigned: 0, windows, winSlots, winTotal: winSlots.reduce((s, x) => s + (x.end - x.start), 0), perDay: {} });
    }
    for (const b of fixed) if (b.type === 'focus') {
      const t = byId.get(b.taskId), q = t && quota.get(t.listId);
      if (q) { q.assigned += (b.end - b.start) / MIN; q.perDay[b.date] = (q.perDay[b.date] || 0) + (b.end - b.start) / MIN; }
    }
    const targetSum = [...quota.values()].reduce((s, q) => s + q.target, 0);
    const capacity = freeTotal * focusRatio;
    if (targetSum > capacity && targetSum > 0) {
      const k = capacity / targetSum;
      quota.forEach((q) => { q.target *= k; });
      warnings.push('No hay tiempo suficiente para todos los mínimos de las listas: se reparten proporcionalmente.');
    }
    // Minutos de ventana transcurridos hasta t (para repartir la cuota a lo largo del horizonte)
    // Una lista está «en déficit» si va retrasada respecto a un reparto uniforme de su cuota
    // (con margen de medio bloque para no adelantarla siempre) o si ya no le queda ventana para cumplirla.
    const blockLen = fixedMode ? cfg.focusMin : cfg.blockMaxMin / 2;
    function inDeficit(q, t) {
      const need = q.target - q.assigned;
      if (!(q.target > 0) || need <= 1e-9) return false;
      if (!q.winTotal) return true;
      let el = 0;
      for (const s of q.winSlots) { if (s.start >= t) break; el += Math.min(t, s.end) - s.start; }
      if (q.target * (el / q.winTotal) - q.assigned >= Math.min(q.target, blockLen) / 2) return true;
      return ((q.winTotal - el) / MIN) * focusRatio < need;
    }
    const capLeft = (t, date) => {
      const l = listById.get(t.listId), q = quota.get(t.listId);
      return Math.floor(dailyMaximum(l, dayFree[date] || 0) - (q.perDay[date] || 0));
    };

    function focusCapacity(start, end, count) {
      if (!fixedMode) return (end - start) / MIN;
      let c = start, cap = 0, n = count;
      while (end - c >= minBlock) { const f = Math.min(cfg.focusMin * MIN, end - c); cap += f; c += f; n++; c += (n % cfg.longBreakEvery === 0 ? cfg.longBreakMin : cfg.shortBreakMin) * MIN; }
      return cap / MIN;
    }

    let current = null; // tarea en curso (no divisible → se termina en el mismo hueco)
    function pick(start, windowEnd, slot, count, firstOfDay) {
      if (current && remaining.get(current) > 0 && !byId.get(current).splittable) return byId.get(current);
      const cands = executable.filter((t) => {
        if (!(remaining.get(t.id) > 0)) return false;
        if (capLeft(t, slot.date) < 1) return false;
        for (const d of t.dependsOn || []) {
          const dt = byId.get(d);
          if (!dt || isFinished(dt)) continue;
          if (!(completion.has(d) && completion.get(d) <= start)) return false;
        }
        if (!t.splittable && remaining.get(t.id) > focusCapacity(start, slot.end, count) + 1e-9) return false;
        return true;
      });
      if (!cands.length) return null;
      const value = (t) => {
        const s = scores.get(t.id);
        let v = s ? s.effective : 0;
        if (s && s.pinned) v += 1000;
        if (prioritize.has(t.id)) v += 100;
        const q = quota.get(t.listId);
        if (q.windows && !availability.inWindows(q.windows, start)) v *= 0.5; // fuera de sus franjas preferidas
        if (t.id === current) v += 1e-6;
        return v;
      };
      let pool = cands.filter((t) => {
        const q = quota.get(t.listId);
        return inDeficit(q, windowEnd) && (!q.windows || availability.inWindows(q.windows, start));
      });
      if (!pool.length) pool = cands;
      if (method === 'frog' && firstOfDay) { const high = pool.filter((t) => t.energy === 'high'); if (high.length) pool = high; }
      return pool.reduce((best, t) => (value(t) > value(best) ? t : best));
    }

    const blocks = fixed.slice();
    let seq = 0;
    const run = Math.random().toString(36).slice(2, 7); // ids únicos aunque se conserven bloques fijados de planes anteriores
    const push = (b) => { b.id = 'blo_' + run + '_' + (++seq); blocks.push(b); };
    function assign(t, start, minutes, date) {
      const end = start + minutes * MIN;
      push({ start, end, type: 'focus', taskId: t.id, listId: t.listId, date });
      const r = Math.max(0, remaining.get(t.id) - minutes);
      remaining.set(t.id, r);
      const q = quota.get(t.listId);
      q.assigned += minutes; q.perDay[date] = (q.perDay[date] || 0) + minutes;
      if (r < 1e-9) { remaining.set(t.id, 0); completion.set(t.id, end); current = null; } else current = t.id;
      return end;
    }

    let lastDate = null, count = 0, dayStarted = false;
    for (const slot of slots) {
      if (slot.date !== lastDate) { lastDate = slot.date; count = 0; dayStarted = false; }
      let cursor = slot.start;
      current = current && byId.get(current) && byId.get(current).splittable ? current : null;
      while (slot.end - cursor >= minBlock) {
        if (fixedMode) {
          const focusEnd = Math.min(cursor + cfg.focusMin * MIN, slot.end);
          let sub = cursor;
          while (focusEnd - sub >= 5 * MIN) {
            const t = pick(sub, focusEnd, slot, count, !dayStarted);
            if (!t) break;
            const take = Math.min(remaining.get(t.id), (focusEnd - sub) / MIN, capLeft(t, slot.date));
            sub = assign(t, sub, take, slot.date);
            dayStarted = true;
          }
          if (sub === cursor) break;          // nada ejecutable en lo que queda de hueco
          if (focusEnd - sub >= 5 * MIN) break; // se acabaron las candidatas a mitad del bloque
          count++;
          const len = (count % cfg.longBreakEvery === 0 ? cfg.longBreakMin : cfg.shortBreakMin) * MIN;
          const bEnd = Math.min(focusEnd + len, slot.end);
          if (bEnd > focusEnd) push({ start: focusEnd, end: bEnd, type: 'break', taskId: null, listId: null, date: slot.date, long: count % cfg.longBreakEvery === 0 });
          cursor = bEnd;
        } else {
          const t = pick(cursor, Math.min(slot.end, cursor + cfg.blockMaxMin * MIN), slot, count, !dayStarted);
          if (!t) break;
          const limit = t.splittable ? cfg.blockMaxMin : Infinity;
          const take = Math.min(remaining.get(t.id), (slot.end - cursor) / MIN, capLeft(t, slot.date), limit);
          cursor = assign(t, cursor, take, slot.date);
          dayStarted = true;
          if (remaining.get(t.id) === 0 || t.splittable) current = null;
          const brk = Math.max(5, Math.round(take * cfg.breakRatio)) * MIN;
          const bEnd = Math.min(cursor + brk, slot.end);
          if (slot.end - cursor >= minBlock && bEnd > cursor) { push({ start: cursor, end: bEnd, type: 'break', taskId: null, listId: null, date: slot.date }); cursor = bEnd; }
          else break;
        }
      }
    }
    // Eventos del horizonte en la línea temporal, y aviso si se solapan
    const inHorizon = events.filter((e) => e.status !== 'done').map((e) => Object.assign({ e }, model.eventRange(e))).filter((r) => r.end > hFrom && r.start < hTo).sort((a, b) => a.start - b.start);
    inHorizon.forEach((r, i) => {
      push({ start: r.start, end: r.end, type: 'event', taskId: r.e.id, listId: r.e.listId, date: time.toISODate(new Date(r.start)) });
      const next = inHorizon[i + 1];
      if (next && next.start < r.end) warnings.push('Los eventos «' + r.e.title + '» y «' + next.e.title + '» se solapan.');
    });
    blocks.sort((a, b) => a.start - b.start);

    // No ha cabido
    const unscheduled = [];
    for (const t of active) {
      const r = remaining.get(t.id);
      if (openBlockers(t)) { unscheduled.push({ taskId: t.id, remainingMin: r, reason: 'blocked' }); continue; }
      if (r > 0) {
        const depsPending = (t.dependsOn || []).some((d) => byId.get(d) && !isFinished(byId.get(d)) && (!completion.has(d) || completion.get(d) > hTo));
        unscheduled.push({ taskId: t.id, remainingMin: Math.round(r), reason: depsPending ? 'deps' : 'nofit' });
      } else if (!completion.has(t.id) && remainingOf(t, cfg.defaultEstimateMin) === 0) unscheduled.push({ taskId: t.id, remainingMin: 0, reason: 'estimate' });
    }

    // Comprobación de deadlines (EDF): ¿termina antes de su fecha límite?
    const atRisk = [];
    const deadlines = model.effectiveDeadlines(allTasks, nowRef); // incluye «antes del evento que prepara»
    const dlOf = (t) => (deadlines.get(t.id) || {}).ms;
    for (const t of executable) {
      const info = deadlines.get(t.id);
      if (!info) continue;
      const dl = info.ms;
      const fin = completion.has(t.id) ? completion.get(t.id) : Infinity;
      if (fin > dl) {
        const lower = blocks.filter((b) => b.type === 'focus' && !b.pinned && b.start < dl && b.taskId !== t.id).map((b) => byId.get(b.taskId))
          .filter((o, i, arr) => o && arr.indexOf(o) === i && !(dlOf(o) != null && dlOf(o) <= dl))
          .sort((a, b) => ((scores.get(a.id) || {}).effective || 0) - ((scores.get(b.id) || {}).effective || 0)).slice(0, 3);
        atRisk.push(t.id);
        const when = time.toISODateTime(new Date(dl)).replace('T', ' ');
        warnings.push('«' + t.title + '» ' + (info.eventId ? 'no estará lista antes del evento «' + byId.get(info.eventId).title + '» (' + when + ')' : 'no termina antes de su deadline (' + when + ')') +
          (lower.length ? '. Propuesta: desplazar ' + lower.map((o) => '«' + o.title + '»').join(', ') + '.' : '.'));
      }
    }
    // Cuotas no cubiertas
    for (const q of quota.values()) {
      if (q.target > 0 && q.assigned + 1 < q.target) warnings.push('Lista «' + listById.get(q.listId).name + '»: ' + time.formatDuration(q.assigned) + ' de ' + time.formatDuration(q.target) + ' mínimos en este horizonte.');
    }
    return {
      method, blocks, unscheduled, warnings, atRisk,
      quotas: [...quota.values()].filter((q) => q.weekly > 0).map((q) => ({ listId: q.listId, targetMin: Math.round(q.target), assignedMin: Math.round(q.assigned) })),
      freeMinutes: Math.round(freeTotal)
    };
  }

  // «Siguiente tarea ahora»: mejor tarea ejecutable que quepa (o que se pueda avanzar) en `minutes`
  function suggestNow(tasks, scores, minutes, defaultEstimateMin) {
    nowRef = Date.now();
    const byId = new Map(tasks.map((t) => [t.id, t]));
    const ok = tasks.filter((t) => !isFinished(t) && !model.isEvent(t) && !openBlockers(t) && (t.dependsOn || []).every((d) => !byId.get(d) || isFinished(byId.get(d))));
    const rem = (t) => remainingOf(t, defaultEstimateMin == null ? DEFAULTS.defaultEstimateMin : defaultEstimateMin);
    const fits = ok.filter((t) => rem(t) > 0 && (rem(t) <= minutes || t.splittable));
    if (!fits.length) return null;
    const v = (t) => { const s = scores.get(t.id); return (s ? s.effective : 0) + (s && s.pinned ? 1000 : 0) + (rem(t) <= minutes ? 0.0001 : 0); };
    const best = fits.reduce((a, b) => (v(b) > v(a) ? b : a));
    return { task: best, minutes: Math.min(rem(best), minutes), completes: rem(best) <= minutes };
  }

  const api = { METHODS, DEFAULTS, generatePlan, suggestNow, weeklyMinimum, dailyMaximum, quotaWarnings, subtract };
  if (isNode) module.exports = api;
  else { root.TaskMap = root.TaskMap || {}; root.TaskMap.planner = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this);
