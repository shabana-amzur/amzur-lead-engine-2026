// No automatic scans at night (user, 2026-12-14).
const test = require('node:test');
const assert = require('node:assert/strict');
const { withinScanHours, parseHours } = require('../src/lib/scanHours');

const india = { hours: undefined, timeZone: 'Asia/Kolkata' };
const at = (time, options = india) => withinScanHours(new Date(`2026-12-15T${time}:00+05:30`), options);

test('automatic scans run from 10:00 am to 10:15 pm India time', () => {
  for (const time of ['10:00', '10:09', '15:30', '22:00', '22:15']) assert.equal(at(time), true, time);
  for (const time of ['00:00', '00:08', '05:00', '09:59', '22:16', '22:30', '23:50']) assert.equal(at(time), false, time);
});

test('the hours can be changed; unreadable ones fall back to the default', () => {
  assert.equal(at('09:30', { ...india, hours: '9:00-21:00' }), true);
  assert.equal(at('21:30', { ...india, hours: '9:00-21:00' }), false);
  for (const bad of ['', 'all day', '22:00-10:00', '10:75-22:00', '10:00-25:00']) assert.deepEqual(parseHours(bad), { from: 600, to: 1335 }, bad);
});
