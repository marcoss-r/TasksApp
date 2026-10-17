const test = require('node:test');
const assert = require('node:assert/strict');
const model = require('../src/core/model.js');
const P = require('../src/core/priority.js');
const planner = require('../src/core/planner.js');
const graph = require('../src/core/graph.js');

const MIN = 60000;
const d = (day, h, m) => new Date(2026, 9, day, h, m || 0).getTime(); // octubre 2026; 19 = lunes
const NOW = d(19, 9);
const mk = (id, f) => Object.assign(model.createTask({ listId: 'work', title: id, estimateMin: 25 }), { id }, f);
const ev = (id, start, end, f) => mk(id, Object.assign({ kind: 'event', eventStart: start, eventEnd: end, estimateMin: null, priority: null }, f));
const lists = [{ id: 'work', name: 'Trabajo', priority: 2, quota: {} }];
const slot = (day, h1, h2) => ({ start: d(day, h1), end: d(day, h2), date: '2026-10-' + day });
const focus = (plan, id) => plan.blocks.filter((b) => b.type === 'focus' && (!id || b.taskId === id));

test('rango y estado de un evento: termina a su hora de fin', () => {
  const e = ev('e', '2026-10-19T10:00', '2026-10-19T11:30');
  assert.deepEqual(model.eventRange(e), { start: d(19, 10), end: d(19, 11, 30) });
  assert.equal(model.eventRange(ev('x', '2026-10-19T10:00', null)).end, d(19, 11), 'sin fin: 1 h');
  assert.equal(model.isFinished(e, d(19, 11)), false);
  assert.equal(model.isFinished(e, d(19, 12)), true, 'pasado = terminado');
  assert.deepEqual(model.validateTask(ev('bad', 'mañana', null)).length, 1);
});

test('los eventos no tienen prioridad, no puntúan y no pueden solaparse', () => {
  assert.equal(model.createTask({ listId: 'w', kind: 'event', eventStart: '2026-10-19T10:00', priority: 2 }).priority, null);
  assert.deepEqual(model.validateTask(ev('ok', '2026-10-19T10:00', null)), []);
  assert.equal(model.validateTask(Object.assign(ev('p', '2026-10-19T10:00', null), { priority: 3 })).length, 1);
  const tasks = [ev('meet', '2026-10-19T10:00', '2026-10-19T11:00', { dependsOn: ['prep'] }), mk('prep', {})];
  const s = P.computeScores(tasks, lists, {}, { now: NOW });
  assert.equal(s.has('meet'), false, 'un evento no tiene puntuación');
  assert.equal(s.get('prep').inheritedFrom, null, 'la preparación no hereda prioridad del evento…');
  assert.ok(s.get('prep').urgency > 1, '…sube por urgencia: debe estar lista antes del inicio');
  const all = tasks.concat([ev('done', '2026-10-19T10:15', '2026-10-19T10:30', { status: 'done' })]);
  assert.deepEqual(model.eventConflicts(all, { id: null, kind: 'event', eventStart: '2026-10-19T10:30', eventEnd: '2026-10-19T12:00' }).map((t) => t.id), ['meet']);
  assert.deepEqual(model.eventConflicts(all, { id: null, kind: 'event', eventStart: '2026-10-19T11:00', eventEnd: '2026-10-19T12:00' }), [], 'tocarse no es solaparse');
  assert.deepEqual(model.eventConflicts(all, tasks[0]), [], 'no choca consigo mismo');
  const m = require('../src/data/migrations.js').migrate({ schemaVersion: 3, lists: [], tasks: [Object.assign(ev('old', '2026-10-19T10:00', null), { priority: 4 })] });
  assert.equal(m.tasks[0].priority, null, 'migración 3 → 4');
});

test('fecha límite efectiva: las tareas de preparación heredan el inicio del evento (también indirectas)', () => {
  const tasks = [ev('meet', '2026-10-21T10:00', '2026-10-21T11:00', { dependsOn: ['slides'] }), mk('slides', { dependsOn: ['data'] }),
    mk('data', { deadline: '2026-10-25' }), mk('early', { deadline: '2026-10-20' }), mk('meet2prep', {})];
  const dl = model.effectiveDeadlines(tasks, NOW);
  assert.deepEqual(dl.get('slides'), { ms: d(21, 10), eventId: 'meet' });
  assert.deepEqual(dl.get('data'), { ms: d(21, 10), eventId: 'meet' }, 'el evento es antes que su propio deadline');
  assert.equal(dl.get('early').eventId, null);
  assert.equal(dl.has('meet2prep'), false);
  const s = P.computeScores(tasks, lists, {}, { now: NOW });
  assert.equal(s.get('slides').viaEvent, 'meet');
  assert.ok(s.get('slides').urgency > 1, 'la preparación se vuelve urgente');
  assert.ok(P.explain(s.get('slides'), (id) => id).some((l) => l.includes('antes del evento «meet»')));
});

test('planificador: no programa encima de un evento y avisa si la preparación no llega', () => {
  const tasks = [ev('meet', '2026-10-19T18:30', '2026-10-19T19:30', { dependsOn: ['prep'] }), mk('prep', { estimateMin: 60 })];
  const plan = planner.generatePlan({ slots: [slot(19, 18, 21)], tasks, lists, scores: new Map([['prep', { effective: 1 }]]), settings: { method: 'timeblocking' }, now: NOW });
  const evBlock = plan.blocks.find((b) => b.type === 'event');
  assert.ok(evBlock && evBlock.start === d(19, 18, 30) && evBlock.end === d(19, 19, 30), 'el evento aparece en la línea temporal');
  assert.ok(focus(plan).every((b) => b.end <= d(19, 18, 30) || b.start >= d(19, 19, 30)), 'nada encima del evento');
  assert.ok(plan.warnings.some((w) => w.includes('no estará lista antes del evento «meet»')), plan.warnings.join(' | '));
  assert.ok(!plan.unscheduled.some((u) => u.taskId === 'meet'), 'un evento no se planifica como tarea');
});

test('planificador: lo que depende de un evento va después de que termine; eventos solapados avisan', () => {
  const tasks = [ev('meet', '2026-10-19T18:00', '2026-10-19T19:00'), ev('call', '2026-10-19T18:30', '2026-10-19T18:45'), mk('minutes', { dependsOn: ['meet'], estimateMin: 25 })];
  const plan = planner.generatePlan({ slots: [slot(19, 18, 21)], tasks, lists, scores: new Map([['minutes', { effective: 1 }]]), settings: {}, now: NOW });
  const f = focus(plan, 'minutes');
  assert.ok(f.length && f[0].start >= d(19, 19), 'después del evento');
  assert.ok(plan.warnings.some((w) => /se solapan/.test(w)));
  assert.equal(graph.isFinished(ev('old', '2020-01-01T10:00', '2020-01-01T11:00')), true, 'graph: evento pasado = terminado');
  const future = [ev('far', '2099-01-01T10:00', '2099-01-01T11:00'), mk('after', { dependsOn: ['far'] })];
  assert.equal(planner.suggestNow(future, new Map(), 60), null, 'ni eventos ni tareas que esperan a un evento futuro');
});
