// Versionado del esquema. migrate(datos) lleva cualquier volcado (IndexedDB o JSON importado) a la versión actual.
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const model = isNode ? require('../core/model.js') : root.TaskMap.model;
  const CURRENT = model.SCHEMA_VERSION;

  // STEPS[n] transforma datos de la versión n a la n+1.
  const STEPS = {
    // 0 → 1: volcados sin versión. Rellena campos que falten con los valores por defecto.
    0: (d) => {
      d.lists = (d.lists || []).map((l) => model.createList(l));
      d.tasks = (d.tasks || []).map((t) => model.createTask(t));
      return d;
    },
    // 1 → 2: registro de tiempo por sesión (estadísticas por semana)
    1: (d) => {
      d.tasks = (d.tasks || []).map((t) => Object.assign({ timeLog: [] }, t));
      return d;
    },
    // 2 → 3: eventos (tareas con fecha y hora fijas)
    2: (d) => {
      d.tasks = (d.tasks || []).map((t) => Object.assign({ kind: 'task', eventStart: null, eventEnd: null }, t));
      return d;
    },
    // 3 → 4: los eventos no tienen prioridad
    3: (d) => {
      d.tasks = (d.tasks || []).map((t) => (t.kind === 'event' ? Object.assign({}, t, { priority: null }) : t));
      return d;
    }
  };

  function versionOf(d) {
    return d.schemaVersion != null ? d.schemaVersion : d.settings && d.settings.schemaVersion != null ? d.settings.schemaVersion : 0;
  }

  function migrate(input) {
    let d = JSON.parse(JSON.stringify(input || {}));
    let v = versionOf(d);
    if (v > CURRENT) throw new Error('Los datos son de una versión más nueva de TaskMap (esquema ' + v + ' > ' + CURRENT + ').');
    while (v < CURRENT) {
      if (!STEPS[v]) throw new Error('No hay migración desde el esquema ' + v);
      d = STEPS[v](d);
      v++;
    }
    const defaults = model.defaultSettings();
    const s = d.settings || {};
    d.settings = Object.assign({}, defaults, s, {
      priority: Object.assign({}, defaults.priority, s.priority),
      planner: Object.assign({}, defaults.planner, s.planner),
      schemaVersion: CURRENT
    });
    d.availability = d.availability && d.availability.weekly ? d.availability : model.defaultAvailability();
    d.availability.overrides = d.availability.overrides || {};
    d.lists = d.lists || [];
    d.tasks = d.tasks || [];
    d.plans = d.plans || [];
    d.schemaVersion = CURRENT;
    return d;
  }

  const api = { CURRENT, STEPS, migrate, versionOf };
  if (isNode) module.exports = api;
  else { root.TaskMap = root.TaskMap || {}; root.TaskMap.migrations = api; }
})(typeof globalThis !== 'undefined' ? globalThis : this);
