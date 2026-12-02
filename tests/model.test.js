const test = require('node:test');
const assert = require('node:assert/strict');
const model = require('../src/core/model.js');
const migrations = require('../src/data/migrations.js');

test('fábricas con valores por defecto e IDs con prefijo', () => {
  const l = model.createList({ name: ' Ocio ', priority: 4 });
  assert.match(l.id, /^lst_[0-9a-f-]{36}$/);
  assert.equal(l.name, 'Ocio');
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
  assert.equal(model.remainingMin({ estimateMin: null, spentMin: 10 }), null, 'sin estimación no hay restante');
});

test('validateData detecta errores', () => {
  const l = model.createList({ name: 'A' });
  const ok = { lists: [l], tasks: [model.createTask({ listId: l.id, title: 'x' })] };
  assert.deepEqual(model.validateData(ok), []);
  assert.ok(model.validateData({}).length);
  const bad = { lists: [l], tasks: [Object.assign(model.createTask({ listId: 'lst_nope' }), { status: 'raro' })] };
  assert.equal(model.validateData(bad).length, 2);
});

test('migraciones: volcado sin versión → actual; versión futura → error', () => {
  const d = migrations.migrate({ lists: [{ id: 'lst_1', name: 'A', priority: 2 }], tasks: [{ id: 'tsk_1', listId: 'lst_1', title: 'T' }] });
  assert.equal(d.schemaVersion, migrations.CURRENT);
  assert.equal(d.tasks[0].status, 'todo');
  assert.deepEqual(d.tasks[0].timeLog, []);
  const v1 = migrations.migrate({ schemaVersion: 1, lists: [], tasks: [{ id: 'tsk_2', listId: 'l', title: 'x', status: 'todo', priority: 3, dependsOn: [], blockers: [] }] });
  assert.deepEqual(v1.tasks[0].timeLog, [], 'migración 1 → 2');
  assert.equal(d.settings.priority.beta, 0.7);
  assert.equal(d.settings.timer.focusMin, 25);
  assert.ok(!('availability' in d) && !('plans' in d));
  assert.throws(() => migrations.migrate({ schemaVersion: 999, lists: [], tasks: [] }), /más nueva/);
});

test('migración 4 → 5: fuera planificador, disponibilidad, cuotas y eventos', () => {
  const v4 = {
    schemaVersion: 4,
    lists: [{ id: 'lst_1', name: 'A', priority: 2, quota: { minMinutesPerWeek: 60 }, timeWindows: { mon: [] } }],
    tasks: [
      { id: 'tsk_1', listId: 'lst_1', title: 'Normal', priority: 3, status: 'todo', dependsOn: [], blockers: [], energy: 'high', splittable: false, kind: 'task' },
      { id: 'tsk_2', listId: 'lst_1', title: 'Dentista', priority: null, status: 'todo', dependsOn: [], blockers: [], kind: 'event', eventStart: '2026-12-01T10:00', eventEnd: '2026-12-01T11:00' }
    ],
    settings: { schemaVersion: 4, planner: { method: 'pomodoro', focusMin: 50, shortBreakMin: 10, longBreakMin: 20, longBreakEvery: 3 }, eventReminderMin: 15 },
    availability: { weekly: {}, overrides: {} }, plans: [{ id: 'p' }]
  };
  assert.deepEqual(model.validateData(v4), [], 'un volcado v4 con eventos es importable');
  const d = migrations.migrate(v4);
  assert.equal(d.schemaVersion, 5);
  assert.ok(!('quota' in d.lists[0]) && !('timeWindows' in d.lists[0]));
  assert.ok(!('energy' in d.tasks[0]) && !('splittable' in d.tasks[0]) && !('kind' in d.tasks[0]));
  assert.equal(d.tasks[1].deadline, '2026-12-01T10:00', 'el evento pasa a tarea con fecha límite');
  assert.equal(d.tasks[1].priority, 5);
  assert.deepEqual(d.settings.timer, { focusMin: 50, shortBreakMin: 10, longBreakMin: 20, longBreakEvery: 3 });
  assert.ok(!('planner' in d.settings) && !('eventReminderMin' in d.settings));
  assert.ok(!('availability' in d) && !('plans' in d));
  assert.deepEqual(model.validateData(d), []);
});

test('createTask/createList conservan una entidad completa y completan las mínimas (recarga de archivo editado fuera)', () => {
  const l = model.createList({ name: 'L', priority: 3, order: 2, color: '#123456' });
  assert.deepStrictEqual(model.createList(l), l);
  const t = model.createTask({ listId: l.id, title: 'T', priority: 2, status: 'done', deadline: '2026-12-24T10:00', estimateMin: 30, spentMin: 12,
    dependsOn: ['tsk_a'], checklist: [{ id: 'chk_1', text: 'x', done: true }], tags: ['ia'], pinned: true, myDay: '2026-12-02',
    timeLog: [{ date: '2026-12-02', minutes: 12, at: '2026-12-02T10:00:00.000+01:00', source: 'timer' }], completedAt: '2026-12-02T11:00:00.000+01:00' });
  assert.deepStrictEqual(model.createTask(t), t);
  const min = model.createTask({ id: 'tsk_min', listId: l.id, title: 'Mínima', priority: 4, status: 'todo' });
  assert.strictEqual(min.id, 'tsk_min');
  assert.deepStrictEqual([min.checklist, min.dependsOn, min.timeLog, min.spentMin], [[], [], [], 0]);
  const raw = { id: 'tsk_min', listId: l.id, title: 'Mínima', priority: 4, status: 'todo' };
  assert.deepStrictEqual(model.validateData({ lists: [l], tasks: [raw] }), []);
  assert.equal(model.validateData({ lists: [l], tasks: [Object.assign({}, raw, { dependsOn: 'tsk_x' })] }).length, 1);
});
