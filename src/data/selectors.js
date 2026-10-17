// Consultas derivadas del estado, cacheadas por revisión del store.
(function () {
  'use strict';
  const T = window.TaskMap;
  const { time, model } = T;
  let cache = { rev: -1 };

  // Caché por revisión del store; caduca a los 5 min porque urgencia y antigüedad dependen de la hora.
  function memo(key, fn) {
    const rev = T.store.getState().revision;
    if (cache.rev !== rev || Date.now() - cache.at > 300000) cache = { rev, at: Date.now() };
    if (!(key in cache)) cache[key] = fn();
    return cache[key];
  }

  // Contexto de urgencia: minutos libres según la disponibilidad
  function priorityContext(now) {
    const s = T.store.getState();
    const av = s.availability, cfg = s.settings.priority;
    now = now || Date.now();
    const freeCache = new Map();
    return {
      now, defaultEstimateMin: s.settings.planner.defaultEstimateMin,
      horizonMinutes: T.availability.freeMinutesBetween(av, now, now + cfg.horizonDays * time.DAY_MS),
      freeMinutesUntil: (ms, cap) => {
        if (!freeCache.has(ms)) freeCache.set(ms, T.availability.freeMinutesBetween(av, now, ms, cap));
        return freeCache.get(ms);
      }
    };
  }
  function computeWith(cfg) {
    const s = T.store.getState();
    return T.priority.computeScores(s.tasks, s.lists, cfg || s.settings.priority, priorityContext());
  }
  const scores = () => memo('scores', () => computeWith());

  const compareBasic = (a, b) => T.priority.compare(scores())(a, b);
  const sortTasks = (tasks) => tasks.slice().sort(T.priority.compare(scores()));

  function nextTasks(n) {
    return sortTasks(T.store.getState().tasks.filter((t) => model.isActive(t) && !(T.selectors.isBlocked && T.selectors.isBlocked(t)))).slice(0, n);
  }

  const titleOf = (id) => { const t = T.store.get(id); return t ? t.title : id; };
  function scoreBadge(task) {
    const s = scores().get(task.id);
    if (!s) return null;
    const lines = T.priority.explain(s, titleOf);
    return T.dom.h('span', { class: 'score', title: '¿Por qué está aquí?\n' + lines.join('\n'), 'aria-label': 'Puntuación ' + s.effective.toFixed(2) + '. ' + lines.join('. ') },
      (s.pinned ? '📌 ' : '') + (s.inheritedFrom ? '⇡' : '') + s.effective.toFixed(2));
  }

  function deadlineClass(task, now) {
    if (!task.deadline || model.isFinished(task)) return '';
    now = now || Date.now();
    const ms = time.parseDeadline(task.deadline);
    if (ms < now) return 'chip-danger';
    const days = time.daysBetween(now, ms);
    return days === 0 ? 'chip-warn' : days <= 3 ? 'chip-caution' : '';
  }

  const activeCount = (listId) => memo('count:' + listId, () => T.store.getState().tasks.filter((t) => t.listId === listId && model.isActive(t)).length);

  function myDayTasks() {
    const today = time.todayISO();
    const endToday = time.parseDeadline(today);
    return memo('myDay', () => sortTasks(T.store.getState().tasks.filter((t) =>
      (t.myDay === today && (model.isActive(t) || (t.completedAt || '').slice(0, 10) === today)) ||
      (model.isActive(t) && t.deadline && time.parseDeadline(t.deadline) <= endToday))));
  }

  function search(q) {
    const n = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const words = n(q).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return sortTasks(T.store.getState().tasks.filter((t) => {
      const hay = n(t.title + ' ' + t.description + ' ' + t.tags.join(' ') + ' ' + t.checklist.map((c) => c.text).join(' '));
      return words.every((w) => hay.includes(w));
    }));
  }

  const taskIndex = () => memo('index', () => new Map(T.store.getState().tasks.map((t) => [t.id, t])));
  const isBlocked = (task) => T.graph.isBlocked(task, taskIndex());
  const blockReasons = (task) => T.graph.blockReasons(task, taskIndex());
  const dependentsOf = (id) => memo('dependents', () => T.graph.dependentsMap(T.store.getState().tasks)).get(id) || [];
  // Bloqueos sin resolver cuya fecha de revisión ha llegado
  function blockersToReview() {
    const today = time.todayISO();
    return memo('review', () => {
      const out = [];
      T.store.getState().tasks.forEach((t) => {
        if (model.isActive(t)) t.blockers.forEach((b) => { if (!b.resolved && b.reviewDate && b.reviewDate <= today) out.push({ task: t, blocker: b }); });
      });
      return out;
    });
  }

  T.selectors = { taskIndex, isBlocked, blockReasons, dependentsOf, blockersToReview, memo, priorityContext, computeWith, scores, sortTasks, compareBasic, nextTasks, scoreBadge, titleOf, deadlineClass, activeCount, myDayTasks, search };
})();
