// LinkedIn every 2 hours, in the daytime only, with fewer Serper credits (user, 2026-12-14).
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

// The checks of `days` working days: about every 2 hours from 10 am, 7 a day.
const workingDays = (days) => Array.from({ length: days * 7 }, (_, i) => 24 * Math.floor(i / 7) + 10 + (i % 7) * (11 / 6));

test('7 daytime checks: every check searches, each search gets its turn, about 61 credits a day', () => {
  const checks = simulate(workingDays(10));
  for (let day = 3; day < 10; day++) {
    const searched = checks.slice(day * 7, day * 7 + 7);
    const all = searched.flat();
    assert.ok(all.length >= 55 && all.length <= 63, `day ${day}: ${all.length} searches`);
    assert.ok(searched.every((turn) => turn.length > 0 && turn.length <= 9), searched.map((t) => t.length).join(' '));
  }
  const lastWeek = checks.slice(-49).flat();
  for (const s of searches) {
    const perDay = lastWeek.filter((t) => t.query === s.query).length / 7;
    assert.ok(s.dailyOnly ? perDay >= 0.85 && perDay <= 1.15 : perDay >= 1.7 && perDay <= 2.1, `${s.query}: ${perDay}`);
  }
});

test('after the night no search asks for less time than has passed since it last ran', () => {
  const last = new Map();
  for (const [i, turn] of simulate(workingDays(8)).entries()) {
    const hour = workingDays(8)[i];
    for (const s of turn) {
      if (last.has(s.query)) assert.ok(s.recentDays * 24 >= hour - last.get(s.query), `${s.query} at ${hour}`);
      last.set(s.query, hour);
    }
  }
});

test('a search that ran today asks for the last day; after a night off 2 days; after a gap, the past week', () => {
  const now = 100 * HOUR;
  const ran = (hoursAgo) => linkedInTurn([searches[0]], [{ startedAt: new Date(now - hoursAgo * HOUR), sources: { 'often 0': 3 } }], { now })[0];
  assert.equal(ran(2), undefined);
  assert.equal(ran(12).recentDays, 1);
  assert.equal(ran(22).recentDays, 2);
  assert.equal(ran(30).recentDays, 2);
  assert.equal(ran(47).recentDays, 7);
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
