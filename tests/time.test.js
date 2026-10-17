const test = require('node:test');
const assert = require('node:assert/strict');
const time = require('../src/core/time.js');

test('fechas ISO locales', () => {
  assert.equal(time.toISODate(new Date(2026, 9, 5)), '2026-10-05');
  assert.equal(time.addDays('2026-10-31', 1), '2026-11-01');
  assert.equal(time.weekdayKey('2026-10-19'), 'mon');
  const dl = new Date(time.parseDeadline('2026-10-30'));
  assert.equal(dl.getHours(), 23);
  assert.equal(new Date(time.parseDeadline('2026-10-30T18:00')).getHours(), 18);
});

test('duraciones', () => {
  assert.equal(time.parseDuration('45m'), 45);
  assert.equal(time.parseDuration('1h30m'), 90);
  assert.equal(time.parseDuration('1.5h'), 90);
  assert.equal(time.parseDuration('2h'), 120);
  assert.equal(time.parseDuration('90'), 90);
  assert.equal(time.parseDuration('abc'), null);
  assert.equal(time.formatDuration(192), '3 h 12 min');
  assert.equal(time.hmToMin('18:30'), 1110);
  assert.equal(time.minToHm(1110), '18:30');
});
