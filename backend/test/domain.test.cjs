const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');

const { commissionOf, dayRange, localParts, toMinutes, weekdayOf } = require(path.resolve(__dirname, '../dist/common.js'));

test('commissionOf membulatkan ke rupiah terdekat', () => {
  assert.equal(commissionOf(35000, 40), 14000);
  assert.equal(commissionOf(20000, 10), 2000);
  assert.equal(commissionOf(33333, 40), 13333);
  assert.equal(commissionOf(50000, 0), 0);
});

test('localParts memakai waktu toko, bukan zona perangkat', () => {
  // 2026-12-10 18:00 UTC = 2026-12-11 01:00 WIB (UTC+7)
  const p = localParts(new Date('2026-12-10T18:00:00Z'), 420);
  assert.equal(p.date, '2026-12-11');
  assert.equal(p.minutes, 60);
  assert.equal(p.weekday, 5); // Jumat
});

test('weekdayOf dan toMinutes', () => {
  assert.equal(weekdayOf('2026-12-13'), 0); // Minggu
  assert.equal(weekdayOf('2026-12-14'), 1); // Senin
  assert.equal(toMinutes('10:30'), 630);
  assert.equal(toMinutes('00:00'), 0);
});

test('dayRange: satu hari penuh di waktu toko, dan menolak tanggal ngawur', () => {
  const r = dayRange('2026-12-11', 420);
  assert.equal(r.start.toISOString(), '2026-12-10T17:00:00.000Z');
  assert.equal(r.end.getTime() - r.start.getTime(), 86400000);
  assert.throws(() => dayRange('11-12-2026', 420));
  assert.throws(() => dayRange('2026-13-45', 420));
});
