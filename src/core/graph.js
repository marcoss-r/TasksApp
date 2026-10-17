// Grafo de dependencias (DAG): ciclos, orden topológico, estado bloqueado y ruta crítica. Lógica pura.
// Arista: prerequisito → dependiente (task.dependsOn contiene los prerequisitos).
(function (root) {
  'use strict';
  // Igual que model.isFinished: un evento cuya hora de fin ya pasó cuenta como terminado
  function isFinished(t) {
    if (t.status === 'done' || t.status === 'cancelled') return true;
    if (t.kind === 'event' && t.eventStart) {
      const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(t.eventEnd || t.eventStart);
      if (!m) return false;
      const end = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime() + (t.eventEnd ? 0 : 3600000);
      return end <= Date.now();
    }
    return false;
  }
  const index = (tasks) => (tasks instanceof Map ? tasks : new Map(tasks.map((t) => [t.id, t])));

  // ¿Añadir «taskId depende de depId» crea un ciclo? Devuelve el ciclo [taskId, depId, …, taskId] o null.
  function wouldCreateCycle(tasks, taskId, depId) {
    if (taskId === depId) return [taskId, taskId];
    const byId = index(tasks);
    // Buscar un camino depId → … → taskId siguiendo dependsOn
    const prev = new Map([[depId, null]]);
    const queue = [depId];
    while (queue.length) {
      const id = queue.shift();
      if (id === taskId) {
        const path = [];
        for (let x = id; x != null; x = prev.get(x)) path.unshift(x);
        return [taskId].concat(path); // taskId depende de depId, que depende de … taskId
      }
      const t = byId.get(id);
      for (const d of (t && t.dependsOn) || []) if (!prev.has(d)) { prev.set(d, id); queue.push(d); }
    }
    return null;
  }

  // Kahn: { order: ids con prerequisitos primero, cyclic: ids que forman parte de ciclos }
  function topoSort(tasks) {
    const byId = index(tasks);
    const indeg = new Map(), out = new Map();
    for (const id of byId.keys()) { indeg.set(id, 0); out.set(id, []); }
    for (const t of byId.values()) for (const d of t.dependsOn || []) if (byId.has(d)) { indeg.set(t.id, indeg.get(t.id) + 1); out.get(d).push(t.id); }
    const queue = [...byId.keys()].filter((id) => indeg.get(id) === 0);
    const order = [];
    while (queue.length) {
      const id = queue.shift();
      order.push(id);
      for (const n of out.get(id)) { indeg.set(n, indeg.get(n) - 1); if (indeg.get(n) === 0) queue.push(n); }
    }
    const placed = new Set(order);
    return { order, cyclic: [...byId.keys()].filter((id) => !placed.has(id)) };
  }

  function dependentsMap(tasks) {
    const m = new Map();
    for (const t of index(tasks).values()) for (const d of t.dependsOn || []) { if (!m.has(d)) m.set(d, []); m.get(d).push(t.id); }
    return m;
  }

  // Dependencias pendientes (prerequisitos sin terminar) y bloqueos externos sin resolver
  function pendingDeps(task, tasks) {
    const byId = index(tasks);
    return (task.dependsOn || []).map((id) => byId.get(id)).filter((d) => d && !isFinished(d));
  }
  const openBlockers = (task) => (task.blockers || []).filter((b) => !b.resolved);
  const isBlocked = (task, tasks) => openBlockers(task).length > 0 || pendingDeps(task, tasks).length > 0;
  function blockReasons(task, tasks) {
    return pendingDeps(task, tasks).map((d) => 'Depende de: ' + d.title).concat(openBlockers(task).map((b) => 'Bloqueo: ' + b.text));
  }

  // Ruta crítica: cadena más larga (en minutos estimados pendientes) entre tareas activas.
  // estimate(t) → minutos. Devuelve { ids, minutes, edges: [[prereq, dependiente]] }
  function criticalPath(tasks, estimate) {
    const active = new Map([...index(tasks).values()].filter((t) => !isFinished(t)).map((t) => [t.id, t]));
    const est = estimate || ((t) => Math.max(0, (t.estimateMin || 0) - (t.spentMin || 0)));
    const { order } = topoSort(active);
    const dist = new Map(), prev = new Map();
    for (const id of order) {
      const t = active.get(id);
      let best = 0, bestPrev = null;
      for (const d of t.dependsOn || []) if (dist.has(d) && dist.get(d) > best) { best = dist.get(d); bestPrev = d; }
      dist.set(id, best + est(t)); prev.set(id, bestPrev);
    }
    let end = null;
    for (const [id, v] of dist) if (end == null || v > dist.get(end)) end = id;
    if (end == null || dist.get(end) === 0) return { ids: [], minutes: 0, edges: [] };
    const ids = [];
    for (let x = end; x != null; x = prev.get(x)) ids.unshift(x);
    const edges = ids.slice(1).map((id, i) => [ids[i], id]);
    return { ids, minutes: dist.get(end), edges };
  }

  // Ciclos existentes (p. ej. en datos importados): lista de ids implicados
  const cyclicIds = (tasks) => topoSort(tasks).cyclic;

  const api = { isFinished, wouldCreateCycle, topoSort, dependentsMap, pendingDeps, openBlockers, isBlocked, blockReasons, criticalPath, cyclicIds };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.TaskMap = root.TaskMap || {}; root.TaskMap.graph = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this);
