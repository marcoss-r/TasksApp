const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../src/core/availability.js');

const av = {
  weekly: { mon: [{ start: '18:00', end: '21:00' }, { start: '20:00', end: '22:00' }], sat: [{ start: '10:00', end: '13:00' }] },
  overrides: { '2026-10-26': [], '2026-10-27': [{ start: '09:00', end: '10:30' }] }
};
const d = (y, m, day, h, min) => new Date(y, m - 1, day, h || 0, min || 0).getTime();

test('freeSlots: plantilla, fusión de solapes y recorte', () => {
  const slots = A.freeSlots(av, d(2026, 10, 19), d(2026, 10, 26));
  assert.equal(slots.length, 2); // lunes (fusionado 18–22) y sábado
  assert.equal(slots[0].start, d(2026, 10, 19, 18));
  assert.equal(slots[0].end, d(2026, 10, 19, 22));
  assert.equal(slots[1].date, '2026-10-24');
  const clipped = A.freeSlots(av, d(2026, 10, 19, 19, 30), d(2026, 10, 19, 23));
  assert.equal((clipped[0].end - clipped[0].start) / 60000, 150);
});

test('excepciones: día vacío y franjas propias', () => {
  assert.equal(A.freeSlots(av, d(2026, 10, 26), d(2026, 10, 27)).length, 0);
  assert.equal(A.freeMinutesBetween(av, d(2026, 10, 27), d(2026, 10, 28)), 90);
  assert.equal(A.freeMinutesBetween(av, d(2026, 10, 19), d(2026, 10, 26)), 240 + 180);
  assert.equal(A.freeMinutesBetween(av, d(2026, 10, 19), d(2026, 11, 30), 100) >= 100, true);
  assert.equal(A.templateWeeklyMinutes(av), 300 + 180);
});

test('timeWindows: inWindows y clipToWindows', () => {
  const w = { sat: [{ start: '12:00', end: '20:00' }] };
  assert.equal(A.inWindows(w, d(2026, 10, 24, 12, 30)), true);
  assert.equal(A.inWindows(w, d(2026, 10, 24, 11)), false);
  assert.equal(A.inWindows(null, d(2026, 10, 24, 11)), true);
  const c = A.clipToWindows(A.freeSlots(av, d(2026, 10, 19), d(2026, 10, 26)), w);
  assert.equal(c.length, 1);
  assert.equal((c[0].end - c[0].start) / 60000, 60);
  assert.equal(A.hasWindows({ mon: [] }), false);
});
