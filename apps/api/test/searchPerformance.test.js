// Searches page: per-search runs, results and leads (lib/searchPerformance.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { searchPerformance } = require('../src/lib/searchPerformance');

const catalog = [
  { id: 'a', query: 'site:greenhouse.io "NetSuite Administrator"', kind: 'jobs', lob: 'ERP', intent: 'Hiring for NetSuite', paid: true },
  { id: 'b', query: 'site:linkedin.com/posts "can anyone recommend" ERP', kind: 'linkedin', lob: 'ERP', intent: 'Asked for ERP partner', paid: true },
];
const lead = (source, workflow = {}) => ({ source, discoveredAt: new Date('2026-12-02'), lob: 'ERP', companyName: 'Acme', signals: { workflow } });

test('Runs, results and leads are counted per search; event leads by group', () => {
  const rows = searchPerformance({
    catalog,
    scanRuns: [
      { startedAt: new Date('2026-12-01'), sources: { [catalog[0].query]: 10, [catalog[1].query]: 0, __mode: 'full' } },
      { startedAt: new Date('2026-12-02'), sources: { [catalog[0].query]: 8, [catalog[1].query]: 3, 'a query no search has': 4 } },
    ],
    leads: [
      lead(`${catalog[0].query} (serper)`, { verified: true }),
      lead(`${catalog[0].query} (tavily)`, { status: 'not_relevant', notRelevantReason: 'IT company' }),
      lead('Funding news + careers page (citybiz)'),
      lead('Something else entirely'),
    ],
  });
  const row = (id) => rows.find((r) => r.id === id);
  assert.deepEqual([row('a').runs, row('a').results, row('a').leads, row('a').verified, row('a').notRelevant], [2, 18, 2, 1, 1]);
  assert.deepEqual(row('a').notRelevantReasons, { 'IT company': 1 });
  assert.deepEqual([row('b').runs, row('b').results, row('b').emptyRuns, row('b').leads], [2, 3, 1, 0]);
  assert.equal(rows.length, catalog.length + 5); // searches + funding, leader, acquisition, Apify LinkedIn, Amzur-job-search groups
  assert.equal(row('event-funding').leads, 1);
});
