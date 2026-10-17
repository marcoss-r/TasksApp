const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/core/stats.js');

const tasks = [
  { id: 'a', listId: 'w', status: 'done', estimateMin: 60, spentMin: 90, timeLog: [{ date: '2026-10-19', minutes: 50 }, { date: '2026-10-20', minutes: 40 }] },
  { id: 'b', listId: 'f', status: 'done', estimateMin: 30, spentMin: 30, timeLog: [{ date: '2026-10-25', minutes: 30 }, { date: '2026-10-26', minutes: 99 }] },
  { id: 'c', listId: 'w', status: 'todo', estimateMin: 100, spentMin: 10, timeLog: [{ date: '2026-10-18', minutes: 10 }] }
];

test('tiempo por lista y por día en una semana', () => {
  const m = S.timePerList(tasks, '2026-10-19', '2026-10-26');
  assert.equal(m.get('w'), 90);
  assert.equal(m.get('f'), 30);
  const d = S.timePerDay(tasks, '2026-10-19');
  assert.deepEqual(d.minutes, [50, 40, 0, 0, 0, 0, 30]);
});

test('estimado vs. real solo con tareas terminadas', () => {
  const r = S.estimateVsActual(tasks);
  assert.deepEqual(r.total, { count: 2, estimate: 90, actual: 120 });
  assert.deepEqual(r.perList.get('w'), { count: 1, estimate: 60, actual: 90 });
  assert.equal(r.worst[0].task.id, 'a');
});
