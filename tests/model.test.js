const test = require('node:test');
const assert = require('node:assert/strict');
const model = require('../src/core/model.js');
const migrations = require('../src/data/migrations.js');

test('fábricas con valores por defecto e IDs con prefijo', () => {
  const l = model.createList({ name: ' Ocio ', priority: 4 });
  assert.match(l.id, /^lst_[0-9a-f-]{36}$/);
  assert.equal(l.name, 'Ocio');
  assert.equal(l.quota.minPercentOfFree, null);
  const t = model.createTask({ listId: l.id, title: 'Leer', priority: 42 });
  assert.match(t.id, /^tsk_/);
  assert.equal(t.priority, 5, 'prioridad fuera de rango → 5');
  assert.deepEqual(t.dependsOn, []);
  assert.match(model.createBlocker('Esperar').id, /^blk_/);
  assert.match(model.timestamp(), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}[+-]\d{2}:\d{2}$/);
});

test('tiempo restante = estimado − dedicado, nunca negativo', () => {
  assert.equal(model.remainingMin({ estimateMin: 60, spentMin: 45 }), 15);
  assert.equal(model.remainingMin({ estimateMin: 60, spentMin: 80 }), 0);
  assert.equal(model.remainingMin({ estimateMin: null, spentMin: 10 }, 25), 15, 'sin estimación usa el valor por defecto');
});

test('validateData detecta errores', () => {
  const l = model.createList({ name: 'A' });
  const ok = { lists: [l], tasks: [model.createTask({ listId: l.id, title: 'x' })], availability: model.defaultAvailability() };
  assert.deepEqual(model.validateData(ok), []);
  assert.ok(model.validateData({}).length);
  const bad = { lists: [l], tasks: [Object.assign(model.createTask({ listId: 'lst_nope' }), { status: 'raro' })] };
  assert.equal(model.validateData(bad).length, 2);
  const badAv = { weekly: { mon: [{ start: '21:00', end: '18:00' }] } };
  assert.equal(model.validateAvailability(badAv).length, 1);
});

test('migraciones: volcado sin versión → actual; versión futura → error', () => {
  const d = migrations.migrate({ lists: [{ id: 'lst_1', name: 'A', priority: 2 }], tasks: [{ id: 'tsk_1', listId: 'lst_1', title: 'T' }] });
  assert.equal(d.schemaVersion, migrations.CURRENT);
  assert.equal(d.tasks[0].status, 'todo');
  assert.deepEqual(d.tasks[0].timeLog, []);
  const v1 = migrations.migrate({ schemaVersion: 1, lists: [], tasks: [{ id: 'tsk_2', listId: 'l', title: 'x', status: 'todo', priority: 3, dependsOn: [], blockers: [] }] });
  assert.deepEqual(v1.tasks[0].timeLog, [], 'migración 1 → 2');
  assert.equal(d.settings.priority.beta, 0.7);
  assert.ok(d.availability.weekly.mon);
  assert.throws(() => migrations.migrate({ schemaVersion: 999, lists: [], tasks: [] }), /más nueva/);
});
