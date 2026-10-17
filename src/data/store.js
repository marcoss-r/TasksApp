// Estado central en memoria + pub/sub + persistencia en IndexedDB.
(function () {
  'use strict';
  const T = window.TaskMap;
  const { model, migrations, db } = T;

  let state = { lists: [], tasks: [], settings: model.defaultSettings(), availability: model.defaultAvailability(), plans: [], updatedAt: null, revision: 0 };
  const subs = new Set();
  let byId = new Map();

  function reindex() { byId = new Map(); state.lists.forEach((l) => byId.set(l.id, l)); state.tasks.forEach((t) => byId.set(t.id, t)); }
  function emit(kind) { state.revision++; reindex(); subs.forEach((fn) => { try { fn(kind, state); } catch (e) { console.error(e); } }); }
  const strip = (o) => { const c = Object.assign({}, o); delete c.id; return c; };

  async function init() {
    const [lists, tasks, settingsRows, availRows, plans, updatedAt] = await Promise.all([
      db.getAll('lists'), db.getAll('tasks'), db.getAll('settings'), db.getAll('availability'), db.getAll('plans'), db.getMeta('updatedAt')]);
    const raw = { lists, tasks, plans, settings: settingsRows[0] ? strip(settingsRows[0]) : undefined, availability: availRows[0] ? strip(availRows[0]) : undefined };
    raw.schemaVersion = raw.settings ? migrations.versionOf(raw) : migrations.CURRENT;
    const migrated = migrations.migrate(raw);
    const needsSave = raw.settings && raw.schemaVersion < migrations.CURRENT;
    state = Object.assign(state, { lists: migrated.lists, tasks: migrated.tasks, plans: migrated.plans, settings: migrated.settings, availability: migrated.availability, updatedAt: updatedAt || null });
    if (needsSave) await db.replaceAll(snapshot(), { updatedAt: state.updatedAt });
    state.lists.sort((a, b) => a.order - b.order);
    emit('init');
  }

  // Persiste y notifica. changes: { put: {store: [..]}, del: {store: [..]} }
  function commit(changes, kind) {
    state.updatedAt = model.timestamp();
    changes.put = changes.put || {};
    changes.put.meta = [{ key: 'updatedAt', value: state.updatedAt }];
    db.apply(changes).catch((e) => { console.error(e); if (T.toast) T.toast.error('No se pudo guardar en el navegador: ' + e.message); });
    emit(kind || 'change');
  }

  // ---------- Listas ----------
  function addList(fields) {
    const order = state.lists.reduce((m, l) => Math.max(m, l.order + 1), 0);
    const list = model.createList(Object.assign({ order, color: model.LIST_COLORS[state.lists.length % model.LIST_COLORS.length] }, fields));
    state.lists.push(list);
    commit({ put: { lists: [list] } }, 'list');
    return list;
  }
  function updateList(id, patch) {
    const l = byId.get(id); if (!l) return null;
    Object.assign(l, patch, { updatedAt: model.timestamp() });
    if (patch.priority != null) l.priority = model.clampPriority(patch.priority, l.priority);
    commit({ put: { lists: [l] } }, 'list');
    return l;
  }
  function reorderLists(ids) {
    ids.forEach((id, i) => { const l = byId.get(id); if (l) l.order = i; });
    state.lists.sort((a, b) => a.order - b.order);
    commit({ put: { lists: state.lists.slice() } }, 'list');
  }
  // Borra la lista y sus tareas; devuelve lo necesario para deshacer.
  function deleteList(id) {
    const list = byId.get(id); if (!list) return null;
    const removed = state.tasks.filter((t) => t.listId === id);
    const ids = new Set(removed.map((t) => t.id));
    const touched = cleanDeps(ids);
    state.lists = state.lists.filter((l) => l.id !== id);
    state.tasks = state.tasks.filter((t) => !ids.has(t.id));
    commit({ put: { tasks: touched.map((x) => x.task) }, del: { lists: [id], tasks: [...ids] } }, 'list');
    return { list, tasks: removed, touched: touched.map((x) => ({ id: x.task.id, dependsOn: x.before })) };
  }
  function restore(undo) {
    if (undo.list) state.lists.push(undo.list);
    state.tasks.push(...undo.tasks);
    (undo.touched || []).forEach((x) => { const t = byId.get(x.id); if (t) t.dependsOn = x.before || x.dependsOn; });
    state.lists.sort((a, b) => a.order - b.order);
    const put = { tasks: undo.tasks.concat((undo.touched || []).map((x) => byId.get(x.id)).filter(Boolean)) };
    if (undo.list) put.lists = [undo.list];
    commit({ put }, 'restore');
  }
  // Quita las tareas eliminadas de los dependsOn de las demás
  function cleanDeps(ids) {
    const touched = [];
    state.tasks.forEach((t) => {
      if (!ids.has(t.id) && t.dependsOn.some((d) => ids.has(d))) {
        touched.push({ task: t, before: t.dependsOn.slice() });
        t.dependsOn = t.dependsOn.filter((d) => !ids.has(d));
      }
    });
    return touched;
  }

  // ---------- Tareas ----------
  function addTask(fields) {
    const task = model.createTask(fields);
    state.tasks.push(task);
    commit({ put: { tasks: [task] } }, 'task');
    return task;
  }
  function updateTask(id, patch, opts) {
    const t = byId.get(id); if (!t) return null;
    const wasFinished = model.isFinished(t);
    Object.assign(t, patch);
    if (patch.priority != null) t.priority = model.clampPriority(patch.priority, t.priority);
    const now = model.timestamp();
    t.updatedAt = now;
    if (!(opts && opts.silentTouch)) t.lastTouchedAt = now;
    if (!wasFinished && model.isFinished(t)) t.completedAt = now;
    if (wasFinished && !model.isFinished(t)) t.completedAt = null;
    commit({ put: { tasks: [t] } }, 'task');
    return t;
  }
  // Suma tiempo dedicado a spentMin y al registro diario. source: 'timer' (pomodoros) | 'manual'.
  // Con minutos negativos corrige a la baja, sin bajar de 0.
  function logTime(id, minutes, source) {
    const t = byId.get(id); if (!t || !minutes) return null;
    let m = Math.round(minutes);
    if (minutes > 0) m = Math.max(1, m);
    m = Math.max(-(t.spentMin || 0), m);
    if (!m) return null;
    return updateTask(id, { spentMin: (t.spentMin || 0) + m, timeLog: (t.timeLog || []).concat([{ date: T.time.todayISO(), minutes: m, at: model.timestamp(), source: source || 'timer' }]) });
  }
  function toggleDone(id) {
    const t = byId.get(id); if (!t) return null;
    return updateTask(id, { status: t.status === 'done' ? 'todo' : 'done' });
  }
  function deleteTask(id) {
    const task = byId.get(id); if (!task) return null;
    const touched = cleanDeps(new Set([id]));
    state.tasks = state.tasks.filter((t) => t.id !== id);
    commit({ put: { tasks: touched.map((x) => x.task) }, del: { tasks: [id] } }, 'task');
    return { tasks: [task], touched: touched.map((x) => ({ id: x.task.id, before: x.before })) };
  }

  // ---------- Dependencias ----------
  // Devuelve { ok: true } o { ok: false, cycle: [ids], message }
  function addDependency(taskId, depId) {
    const t = byId.get(taskId), d = byId.get(depId);
    if (!t || !d) return { ok: false, message: 'Tarea inexistente' };
    if (t.dependsOn.includes(depId)) return { ok: true };
    const cycle = T.graph.wouldCreateCycle(state.tasks, taskId, depId);
    if (cycle) {
      const names = cycle.map((id) => '«' + (byId.get(id) || { title: id }).title + '»');
      return { ok: false, cycle, message: 'No se puede crear la dependencia: formaría un ciclo. ' + names.join(' depende de ') + '.' };
    }
    updateTask(taskId, { dependsOn: t.dependsOn.concat([depId]) });
    return { ok: true };
  }
  function removeDependency(taskId, depId) {
    const t = byId.get(taskId); if (!t) return;
    updateTask(taskId, { dependsOn: t.dependsOn.filter((x) => x !== depId) });
  }

  // ---------- Ajustes, disponibilidad, planes ----------
  function updateSettings(patch) {
    const s = state.settings;
    for (const k in patch) {
      if (patch[k] && typeof patch[k] === 'object' && !Array.isArray(patch[k]) && s[k] && typeof s[k] === 'object') s[k] = Object.assign({}, s[k], patch[k]);
      else s[k] = patch[k];
    }
    commit({ put: { settings: [Object.assign({ id: 'settings' }, s)] } }, 'settings');
  }
  function setAvailability(av) {
    state.availability = av;
    commit({ put: { availability: [Object.assign({ id: 'availability' }, av)] } }, 'availability');
  }
  function savePlan(plan) {
    state.plans = state.plans.filter((p) => p.id !== plan.id).concat([plan]);
    commit({ put: { plans: [plan] } }, 'plan');
  }
  function deletePlan(id) {
    state.plans = state.plans.filter((p) => p.id !== id);
    commit({ del: { plans: [id] } }, 'plan');
  }

  // ---------- Volcado completo ----------
  function snapshot() {
    return {
      app: 'TaskMap', schemaVersion: migrations.CURRENT, updatedAt: state.updatedAt, exportedAt: model.timestamp(),
      lists: state.lists, tasks: state.tasks, settings: state.settings, availability: state.availability, plans: state.plans
    };
  }
  async function replaceAll(data) {
    const d = migrations.migrate(data);
    const updatedAt = d.updatedAt || model.timestamp();
    await db.replaceAll(d, { updatedAt });
    state = Object.assign(state, { lists: d.lists.sort((a, b) => a.order - b.order), tasks: d.tasks, plans: d.plans, settings: d.settings, availability: d.availability, updatedAt });
    emit('replace');
  }

  T.store = {
    init, subscribe: (fn) => { subs.add(fn); return () => subs.delete(fn); }, getState: () => state,
    get: (id) => byId.get(id), isEmpty: () => !state.lists.length && !state.tasks.length,
    tasksOf: (listId) => state.tasks.filter((t) => t.listId === listId),
    addList, updateList, reorderLists, deleteList, restore, addTask, updateTask, logTime, toggleDone, deleteTask, addDependency, removeDependency,
    updateSettings, setAvailability, savePlan, deletePlan, snapshot, replaceAll
  };
})();
