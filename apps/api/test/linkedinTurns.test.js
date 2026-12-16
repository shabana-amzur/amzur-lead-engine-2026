// LinkedIn every 2 hours with fewer Serper credits (user, 2026-12-14).
const test = require('node:test');
const assert = require('node:assert/strict');
const { linkedInTurn } = require('../src/lib/linkedinTurns');

const HOUR = 3600000;
const searches = [
  ...Array.from({ length: 22 }, (_, i) => ({ query: `often ${i}`, kind: 'linkedin' })),
  ...Array.from({ length: 17 }, (_, i) => ({ query: `daily ${i}`, kind: 'linkedin', dailyOnly: true })),
];
/** Run the checks at these hours; returns each check's searches. */
function simulate(hours) {
  const runs = [];
  return hours.map((hour) => {
    const now = hour * HOUR;
    const turn = linkedInTurn(searches, runs, { now });
    runs.push({ startedAt: new Date(now), sources: Object.fromEntries(turn.map((s) => [s.query, 0])) });
    return turn;
  });
}

test('every 2 hours: each search gets its turn and a day costs about 61 credits, not 280', () => {
  const checks = simulate(Array.from({ length: 12 * 5 }, (_, i) => i * 2));
  const lastDay = checks.slice(-24, -12).flat();
  assert.ok(lastDay.length <= 62, `${lastDay.length} searches`);
  for (const s of searches) {
    const times = lastDay.filter((t) => t.query === s.query).length;
    assert.ok(times >= (s.dailyOnly ? 0 : 1) && times <= 2, `${s.query}: ${times}`);
  }
  assert.ok(checks.every((turn) => turn.length <= 5));
  const twoDays = new Set(checks.slice(-24).flat().map((t) => t.query));
  assert.equal(twoDays.size, searches.length);
});

test('searches that all ran at once spread out: nearly every check has some', () => {
  const runs = [{ startedAt: new Date(0), sources: Object.fromEntries(searches.map((s) => [s.query, 1])) }];
  const counts = [];
  for (let hour = 12; hour < 24 * 5; hour += 2) {
    const turn = linkedInTurn(searches, runs, { now: hour * HOUR });
    runs.push({ startedAt: new Date(hour * HOUR), sources: Object.fromEntries(turn.map((s) => [s.query, 0])) });
    counts.push(turn.length);
  }
  const lastTwoDays = counts.slice(-24);
  assert.ok(lastTwoDays.filter((n) => n === 0).length <= 1, counts.join(' '));
});

test('a search that ran today asks for the last day; after a gap, the past week', () => {
  const now = 100 * HOUR;
  const ran = (hoursAgo) => linkedInTurn([searches[0]], [{ startedAt: new Date(now - hoursAgo * HOUR), sources: { 'often 0': 3 } }], { now })[0];
  assert.equal(ran(2), undefined);
  assert.equal(ran(12).recentDays, 1);
  assert.equal(ran(30).recentDays, 7);
  assert.equal(linkedInTurn([searches[0]], [], { now })[0].recentDays, 7);
});

test('after missed checks the longest-waiting searches go first', () => {
  const now = 100 * HOUR;
  const runs = [
    { startedAt: new Date(now - 13 * HOUR), sources: { 'often 0': 1 } },
    { startedAt: new Date(now - 40 * HOUR), sources: { 'often 1': 1 } },
  ];
  assert.deepEqual(linkedInTurn(searches.slice(0, 2), runs, { now, limit: 1 }).map((s) => s.query), ['often 1']);
});

test('a search set to 4 times a day runs 4 times a day, ahead of the others', () => {
  const all = [...searches, { query: 'netsuite consultant', kind: 'linkedin', timesADay: 4 }];
  const runs = [];
  const picked = [];
  for (let hour = 0; hour < 24 * 4; hour += 2) {
    const turn = linkedInTurn(all, runs, { now: hour * HOUR });
    runs.push({ startedAt: new Date(hour * HOUR), sources: Object.fromEntries(turn.map((s) => [s.query, 0])) });
    picked.push(turn);
  }
  const lastDay = picked.slice(-12).flat();
  assert.equal(lastDay.filter((s) => s.query === 'netsuite consultant').length, 4);
  assert.ok(picked.every((turn) => turn.length <= 5));
});
