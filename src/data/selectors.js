// Consultas derivadas del estado, cacheadas por revisión del store.
(function () {
  'use strict';
  const T = window.TaskMap;
  const { time, model } = T;
  let cache = { rev: -1 };

  function memo(key, fn) {
    const rev = T.store.getState().revision;
    if (cache.rev !== rev) cache = { rev };
    if (!(key in cache)) cache[key] = fn();
    return cache[key];
  }

  function compareBasic(a, b) {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (a.priority !== b.priority) return a.priority - b.priority;
    const da = time.parseDeadline(a.deadline) || Infinity, db = time.parseDeadline(b.deadline) || Infinity;
    if (da !== db) return da - db;
    return a.createdAt < b.createdAt ? -1 : 1;
  }
  const sortTasks = (tasks) => tasks.slice().sort(compareBasic);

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

  T.selectors = { memo, sortTasks, compareBasic, deadlineClass, activeCount, myDayTasks, search };
})();
