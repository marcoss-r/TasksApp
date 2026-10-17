const test = require('node:test');
const assert = require('node:assert/strict');
const { parseQuickAdd } = require('../src/core/quickadd.js');

const NOW = new Date(2026, 9, 17, 10, 0).getTime(); // sábado 17/10/2026

test('ejemplo del plan: título !2 @mañana ~45m', () => {
  assert.deepEqual(parseQuickAdd('Preparar presupuesto !2 @mañana ~45m', NOW),
    { title: 'Preparar presupuesto', priority: 2, deadline: '2026-10-18', estimateMin: 45, tags: [] });
});

test('fechas, horas, etiquetas y tokens no reconocidos', () => {
  assert.equal(parseQuickAdd('x @lunes', NOW).deadline, '2026-10-19');
  assert.equal(parseQuickAdd('x @sabado', NOW).deadline, '2026-10-17');
  assert.equal(parseQuickAdd('x @30/10 @18:00', NOW).deadline, '2026-10-30T18:00');
  assert.equal(parseQuickAdd('x @hoy@9:30', NOW).deadline, '2026-10-17T09:30');
  assert.equal(parseQuickAdd('x @2026-12-01', NOW).deadline, '2026-12-01');
  assert.equal(parseQuickAdd('x @+3', NOW).deadline, '2026-10-20');
  assert.equal(parseQuickAdd('x @05/01', NOW).deadline, '2027-01-05');
  assert.equal(parseQuickAdd('x ~1h30m', NOW).estimateMin, 90);
  const r = parseQuickAdd('Escribir a @ana !11 #casa', NOW);
  assert.equal(r.title, 'Escribir a @ana !11');
  assert.deepEqual(r.tags, ['casa']);
  assert.equal(r.priority, undefined);
});
