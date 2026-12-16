// LinkedIn checked every 2 hours: main searches 4 times a day, narrower ones
// twice (user, 2026-12-16, "go with 130 credits").
const test = require('node:test');
const assert = require('node:assert/strict');
const { linkedInTurn, perScan } = require('../src/lib/linkedinTurns');

const HOUR = 3600000;
const searches = [
  ...Array.from({ length: 22 }, (_, i) => ({ query: `main ${i}`, kind: 'linkedin' })),
  ...Array.from({ length: 24 }, (_, i) => ({ query: `narrow ${i}`, kind: 'linkedin', twiceADay: true })),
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

test('main searches run 4 times a day, narrower ones twice: about 136 credits a day', () => {
  const checks = simulate(Array.from({ length: 12 * 5 }, (_, i) => i * 2));
  const lastDay = checks.slice(-12).flat();
  for (const s of searches) assert.equal(lastDay.filter((t) => t.query === s.query).length, s.twiceADay ? 2 : 4, s.query);
  assert.equal(lastDay.length, 136);
  assert.ok(checks.every((turn) => turn.length <= perScan(searches)));
});

test('searches that all ran at once spread out: no check is left empty', () => {
  const runs = [{ startedAt: new Date(0), sources: Object.fromEntries(searches.map((s) => [s.query, 1])) }];
  const counts = [];
  for (let hour = 6; hour < 24 * 5; hour += 2) {
    const turn = linkedInTurn(searches, runs, { now: hour * HOUR });
    runs.push({ startedAt: new Date(hour * HOUR), sources: Object.fromEntries(turn.map((s) => [s.query, 0])) });
    counts.push(turn.length);
  }
  assert.ok(counts.slice(-12).every((n) => n > 0), counts.join(' '));
});

test('a search that ran today asks for the last day; after a gap, the past week', () => {
  const now = 100 * HOUR;
  const ran = (hoursAgo, search = searches[0]) =>
    linkedInTurn([search], [{ startedAt: new Date(now - hoursAgo * HOUR), sources: { [search.query]: 3 } }], { now })[0];
  assert.equal(ran(2), undefined);
  assert.equal(ran(6).recentDays, 1);
  assert.equal(ran(6, searches[30]), undefined);
  assert.equal(ran(12, searches[30]).recentDays, 1);
  assert.equal(ran(30).recentDays, 7);
  assert.equal(linkedInTurn([searches[0]], [], { now })[0].recentDays, 7);
});

test('after missed checks the longest-waiting searches go first', () => {
  const now = 100 * HOUR;
  const runs = [
    { startedAt: new Date(now - 7 * HOUR), sources: { 'main 0': 1 } },
    { startedAt: new Date(now - 40 * HOUR), sources: { 'main 1': 1 } },
  ];
  assert.deepEqual(linkedInTurn(searches.slice(0, 2), runs, { now, limit: 1 }).map((s) => s.query), ['main 1']);
});
