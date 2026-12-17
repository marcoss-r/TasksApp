const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../src/core/priority.js');

const close = (a, b, eps) => assert.ok(Math.abs(a - b) < (eps || 0.006), a + ' ≈ ' + b);
const score = (mode, c, extra) => P.baseScore(c.task, c.list, Object.assign({ mode }, extra));
const byId = Object.fromEntries(P.CASES.map((c) => [c.id, c]));

test('pesos: P1 = 1.0, P5 = 0.6, P10 = 0.1, nunca 0', () => {
  close(P.weight(1), 1); close(P.weight(5), 0.6); close(P.weight(10), 0.1);
});

test('casos A–D: multiplicativo con exponentes (α=1, β=0.7) → D ≈ A > B > C', () => {
  const s = Object.fromEntries(P.CASES.map((c) => [c.id, score('multiplicative', c)]));
  close(s.A, 0.62, 0.01); close(s.B, 0.50); close(s.C, 0.09, 0.01); close(s.D, 0.62, 0.01);
  assert.ok(s.A > s.B && s.B > s.C && s.D > s.B);
  assert.ok(Math.abs(s.A - s.D) < 0.02, 'D ≈ A');
});

test('casos A–D: multiplicativo puro empata A y B; aditivo → A > D > B > C; lexicográfico → B > C > D > A', () => {
  const pure = Object.fromEntries(P.CASES.map((c) => [c.id, score('multiplicative', c, { alpha: 1, beta: 1 })]));
  close(pure.A, 0.5); close(pure.B, 0.5); close(pure.C, 0.08); close(pure.D, 0.56);
  const add = Object.fromEntries(P.CASES.map((c) => [c.id, score('additive', c)]));
  close(add.A, 0.80); close(add.B, 0.70); close(add.C, 0.38); close(add.D, 0.76);
  assert.ok(add.A > add.D && add.D > add.B && add.B > add.C);
  const lex = Object.fromEntries(P.CASES.map((c) => [c.id, score('lexicographic', c)]));
  assert.ok(lex.B > lex.C && lex.C > lex.D && lex.D > lex.A);
  // β = 0 ignora la lista
  close(score('multiplicative', byId.A, { beta: 0 }), 1);
});

const NOW = new Date(2026, 9, 19, 9, 0).getTime(); // lunes
const lists = [{ id: 'L1', priority: 1 }, { id: 'L6', priority: 6 }];
const mk = (id, f) => Object.assign({ id, listId: 'L1', priority: 5, status: 'todo', dependsOn: [], lastTouchedAt: new Date(NOW).toISOString() }, f);

test('urgencia: vencida = 1 + k + 0.5; lejana = 1; crece al acercarse la fecha y resta el trabajo pendiente', () => {
  const ctx = { now: NOW };
  close(P.urgency(mk('a', { deadline: '2026-10-18' }), {}, ctx).factor, 3);
  close(P.urgency(mk('a', { deadline: '2026-12-30' }), {}, ctx).factor, 1);
  // Fecha límite dentro de 3,5 días (H = 7 días) → U = 1 + 1.5·(1 − 3.5/7) = 1.75
  close(P.urgency(mk('a', { deadline: '2026-10-22T21:00' }), {}, ctx).factor, 1.75);
  // Con 12 h restantes de trabajo (estimado 16 h − 4 h dedicadas) el margen baja a 3 días → U = 1 + 1.5·(1 − 3/7)
  close(P.urgency(mk('a', { deadline: '2026-10-22T21:00', estimateMin: 960, spentMin: 240 }), {}, ctx).factor, 1 + 1.5 * (1 - 3 / 7));
  // Cuenta lo restante, no el estimado total: igual estimado con más tiempo dedicado → menos urgencia
  const dl = '2026-10-22T21:00';
  assert.ok(P.urgency(mk('a', { deadline: dl, estimateMin: 960, spentMin: 0 }), {}, ctx).factor > P.urgency(mk('a', { deadline: dl, estimateMin: 960, spentMin: 900 }), {}, ctx).factor);
  // Estimación superada → cuenta como 0 min restantes (igual que sin estimación), nunca negativo
  close(P.urgency(mk('a', { deadline: dl, estimateMin: 60, spentMin: 300 }), {}, ctx).factor, 1.75);
  close(P.urgency(mk('a', { deadline: dl, estimateMin: 60, spentMin: 60 }), {}, ctx).factor, 1.75);
});

test('antigüedad: +0.02/día con tope 0.5', () => {
  close(P.aging(mk('a', { lastTouchedAt: new Date(NOW - 10 * 86400000).toISOString() }), {}, NOW).factor, 1.2);
  close(P.aging(mk('a', { lastTouchedAt: new Date(NOW - 90 * 86400000).toISOString() }), {}, NOW).factor, 1.5);
});

test('herencia por dependencias (λ = 0.9) y fijadas primero', () => {
  const tasks = [
    mk('important', { priority: 1, dependsOn: ['prereq'] }),
    mk('prereq', { priority: 8 }),
    mk('other', { priority: 3 }),
    mk('pinned', { priority: 10, listId: 'L6', pinned: true }),
    mk('done', { priority: 1, status: 'done' })
  ];
  const s = P.computeScores(tasks, lists, {}, { now: NOW });
  assert.ok(!s.has('done'), 'las completadas no puntúan');
  close(s.get('prereq').effective, 0.9 * s.get('important').effective, 1e-9);
  assert.equal(s.get('prereq').inheritedFrom, 'important');
  const order = tasks.filter((t) => s.has(t.id)).sort(P.compare(s)).map((t) => t.id);
  assert.deepEqual(order, ['pinned', 'important', 'prereq', 'other']);
  assert.ok(P.explain(s.get('prereq'), () => 'X').some((l) => l.includes('Heredada')));
});

test('ciclos no cuelgan el cálculo', () => {
  const tasks = [mk('a', { dependsOn: ['b'] }), mk('b', { dependsOn: ['a'] })];
  assert.equal(P.computeScores(tasks, lists, {}, { now: NOW }).size, 2);
});
