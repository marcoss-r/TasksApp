const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../src/core/planner.js');
const A = require('../src/core/availability.js');

const MIN = 60000;
const d = (day, h, m) => new Date(2026, 9, day, h, m || 0).getTime(); // octubre 2026; 19 = lunes
const mk = (id, f) => Object.assign({ id, listId: 'work', title: id, priority: 5, status: 'todo', estimateMin: 25, spentMin: 0, splittable: true, dependsOn: [], blockers: [], energy: 'medium' }, f);
const lists = (extra) => [Object.assign({ id: 'work', name: 'Trabajo', priority: 1, quota: {} }, extra && extra.work), Object.assign({ id: 'fun', name: 'Ocio', priority: 10, quota: {} }, extra && extra.fun)];
const scoresFrom = (obj) => new Map(Object.entries(obj).map(([k, v]) => [k, { effective: v }]));
const slot = (day, h1, h2) => ({ start: d(day, h1), end: d(day, h2), date: '2026-10-' + day });
const focus = (plan, id) => plan.blocks.filter((b) => b.type === 'focus' && (!id || b.taskId === id));
const mins = (bs) => bs.reduce((s, b) => s + (b.end - b.start) / MIN, 0);

test('pomodoro: 25/5 con descanso largo cada 4', () => {
  const plan = P.generatePlan({ slots: [slot(19, 18, 21)], tasks: [mk('a', { estimateMin: 200 })], lists: lists(), scores: scoresFrom({ a: 1 }), settings: {} });
  const b = plan.blocks;
  assert.deepEqual([b[0].type, (b[0].end - b[0].start) / MIN, b[1].type, (b[1].end - b[1].start) / MIN], ['focus', 25, 'break', 5]);
  assert.equal((b[7].end - b[7].start) / MIN, 15, 'descanso largo tras el 4.º');
  assert.ok(b[7].long);
  assert.equal(mins(focus(plan)), 25 * 6 - 5, '180 min = 4×(25+5) − 5 + 15 + 25 + 5 + 20 de foco');
  assert.equal(plan.unscheduled[0].reason, 'nofit');
});

test('planifica solo el tiempo restante (estimado − dedicado)', () => {
  const tasks = [mk('a', { estimateMin: 60, spentMin: 45 }), mk('over', { estimateMin: 30, spentMin: 40 })];
  const plan = P.generatePlan({ slots: [slot(19, 18, 21)], tasks, lists: lists(), scores: scoresFrom({ a: 1, over: 2 }), settings: {} });
  assert.equal(mins(focus(plan, 'a')), 15);
  assert.equal(mins(focus(plan, 'over')), 0);
  assert.equal(plan.unscheduled.find((u) => u.taskId === 'over').reason, 'estimate');
});

test('respeta dependencias aunque la dependiente puntúe más', () => {
  const tasks = [mk('pre', { estimateMin: 25 }), mk('top', { estimateMin: 25, dependsOn: ['pre'] }), mk('blk', { blockers: [{ id: 'b', text: 'x', resolved: false }] })];
  const plan = P.generatePlan({ slots: [slot(19, 18, 21)], tasks, lists: lists(), scores: scoresFrom({ pre: 0.1, top: 1, blk: 5 }), settings: {} });
  const f = focus(plan);
  assert.equal(f[0].taskId, 'pre');
  assert.equal(f[1].taskId, 'top');
  assert.ok(f[1].start >= f[0].end);
  assert.ok(!f.some((b) => b.taskId === 'blk'), 'las bloqueadas no se proponen');
  assert.equal(plan.unscheduled.find((u) => u.taskId === 'blk').reason, 'blocked');
});

test('cuotas mínimas: el ocio recibe su tiempo aunque el trabajo puntúe más', () => {
  const tasks = [mk('w', { estimateMin: 2000 }), mk('f', { listId: 'fun', estimateMin: 600 })];
  const slots = [19, 20, 21, 22, 23].map((day) => slot(day, 18, 21));
  const weekFree = 5 * 180;
  const without = P.generatePlan({ slots, tasks, lists: lists(), scores: scoresFrom({ w: 1, f: 0.05 }), settings: {}, weekFreeMinutes: weekFree });
  assert.equal(mins(focus(without, 'f')), 0);
  const plan = P.generatePlan({ slots, tasks, lists: lists({ fun: { quota: { minMinutesPerWeek: 60, minPercentOfFree: 20 } } }), scores: scoresFrom({ w: 1, f: 0.05 }), settings: {}, weekFreeMinutes: weekFree });
  const fun = mins(focus(plan, 'f'));
  assert.ok(fun >= 180, 'mínimo = max(60 min, 20 % de 900) = 180; asignados ' + fun);
  assert.ok(fun < 260, 'no mucho más que la cuota: ' + fun);
  const days = new Set(focus(plan, 'f').map((b) => b.date));
  assert.ok(days.size >= 3, 'la cuota se reparte en el horizonte, no solo el primer día');
  assert.equal(focus(plan)[0].taskId, 'w', 'la cuota no adelanta al ocio al primer bloque');
  assert.equal(plan.quotas.find((q) => q.listId === 'fun').targetMin, 180);
});

test('cuotas: lista sin tareas ejecutables cede su cuota; aviso si los mínimos no caben', () => {
  const tasks = [mk('w', { estimateMin: 1000 })];
  const plan = P.generatePlan({ slots: [slot(19, 18, 21)], tasks, lists: lists({ fun: { quota: { minMinutesPerWeek: 600 } } }), scores: scoresFrom({ w: 1 }), settings: {}, weekFreeMinutes: 180 });
  assert.ok(mins(focus(plan, 'w')) > 140);
  const tasks2 = [mk('w', { estimateMin: 1000 }), mk('f', { listId: 'fun', estimateMin: 1000 })];
  const plan2 = P.generatePlan({ slots: [slot(19, 18, 21)], tasks: tasks2, lists: lists({ work: { quota: { minMinutesPerWeek: 300 } }, fun: { quota: { minMinutesPerWeek: 300 } } }), scores: scoresFrom({ w: 1, f: 0.1 }), settings: {}, weekFreeMinutes: 180 });
  assert.ok(plan2.warnings.some((w) => /proporcionalmente/.test(w)));
  assert.ok(Math.abs(mins(focus(plan2, 'w')) - mins(focus(plan2, 'f'))) <= 25, 'reparto proporcional');
  assert.equal(P.quotaWarnings(lists({ work: { quota: { minPercentOfFree: 70 } }, fun: { quota: { minPercentOfFree: 40 } } }), 600).length, 2);
});

test('tope diario por lista (minutos y %, se aplica el menor)', () => {
  const tasks = [mk('w', { estimateMin: 1000 }), mk('f', { listId: 'fun', estimateMin: 1000 })];
  const plan = P.generatePlan({ slots: [slot(19, 18, 21)], tasks, lists: lists({ work: { quota: { maxMinutesPerDay: 90, maxPercentOfFree: 40 } } }), scores: scoresFrom({ w: 1, f: 0.1 }), settings: {} });
  assert.ok(mins(focus(plan, 'w')) <= 72, 'min(90, 40 % de 180 = 72): ' + mins(focus(plan, 'w')));
  assert.ok(mins(focus(plan, 'f')) > 0);
});

test('deadlines: aviso con propuesta de qué desplazar', () => {
  const tasks = [mk('low', { estimateMin: 150 }), mk('urgent', { estimateMin: 60, deadline: '2026-10-19T19:00' })];
  const plan = P.generatePlan({ slots: [slot(19, 18, 21)], tasks, lists: lists(), scores: scoresFrom({ low: 2, urgent: 1 }), settings: {} });
  const w = plan.warnings.find((x) => x.includes('urgent'));
  assert.ok(w && w.includes('desplazar «low»'), w);
  assert.deepEqual(plan.atRisk, ['urgent']);
  const fixedPlan = P.generatePlan({ slots: [slot(19, 18, 21)], tasks, lists: lists(), scores: scoresFrom({ low: 2, urgent: 1 }), settings: { method: 'timeblocking' }, prioritize: ['urgent'] });
  assert.equal(focus(fixedPlan)[0].taskId, 'urgent');
});

test('no divisible: solo se programa en un hueco donde cabe entera', () => {
  const tasks = [mk('big', { estimateMin: 50, splittable: false })];
  const plan = P.generatePlan({ slots: [{ start: d(19, 18), end: d(19, 18, 45), date: '2026-10-19' }, slot(20, 18, 20)], tasks, lists: lists(), scores: scoresFrom({ big: 1 }), settings: {} });
  const f = focus(plan, 'big');
  assert.ok(f.every((b) => b.date === '2026-10-20'));
  assert.equal(mins(f), 50);
});

test('time-blocking y eat the frog', () => {
  const tasks = [mk('a', { estimateMin: 40 }), mk('frog', { estimateMin: 30, energy: 'high' })];
  const tb = P.generatePlan({ slots: [slot(19, 18, 21)], tasks, lists: lists(), scores: scoresFrom({ a: 1, frog: 0.5 }), settings: { method: 'timeblocking' } });
  assert.deepEqual(tb.blocks.slice(0, 2).map((b) => [b.type, (b.end - b.start) / MIN]), [['focus', 40], ['break', 8]]);
  const frog = P.generatePlan({ slots: [slot(19, 18, 21)], tasks, lists: lists(), scores: scoresFrom({ a: 1, frog: 0.5 }), settings: { method: 'frog' } });
  assert.equal(focus(frog)[0].taskId, 'frog');
});

test('bloques fijados se conservan al replanificar', () => {
  const tasks = [mk('a', { estimateMin: 50 }), mk('b', { estimateMin: 25 })];
  const fixed = [{ start: d(19, 18), end: d(19, 18, 25), type: 'focus', taskId: 'b', listId: 'work', date: '2026-10-19' }];
  const plan = P.generatePlan({ slots: [slot(19, 18, 21)], tasks, lists: lists(), scores: scoresFrom({ a: 1, b: 2 }), settings: {}, fixedBlocks: fixed });
  assert.equal(plan.blocks[0].taskId, 'b');
  assert.ok(plan.blocks[0].pinned);
  assert.equal(mins(focus(plan, 'b')), 25, 'b no se vuelve a programar');
  assert.equal(mins(focus(plan, 'a')), 50);
  assert.ok(focus(plan, 'a')[0].start >= d(19, 18, 25));
});

test('integración con availability.freeSlots y «Siguiente tarea ahora»', () => {
  const av = { weekly: { mon: [{ start: '18:00', end: '19:00' }] }, overrides: {} };
  const slots = A.freeSlots(av, d(19, 0), d(20, 0));
  const plan = P.generatePlan({ slots, tasks: [mk('a', { estimateMin: 30 })], lists: lists(), scores: scoresFrom({ a: 1 }), settings: {} });
  assert.equal(mins(focus(plan)), 30);
  const tasks = [mk('long', { estimateMin: 90, splittable: false }), mk('short', { estimateMin: 20 }), mk('dep', { dependsOn: ['short'] })];
  const s = P.suggestNow(tasks, scoresFrom({ long: 3, short: 1, dep: 5 }), 30);
  assert.equal(s.task.id, 'short');
  assert.equal(s.completes, true);
});
