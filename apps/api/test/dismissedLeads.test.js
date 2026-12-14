// Deleted Not relevant leads stay skipped by later scans (user, 2026-12-11).
const test = require('node:test');
const assert = require('node:assert/strict');
const { dismissedRows, dismissedKeys, companyKey } = require('../src/lib/dismissedLeads');

test('a deleted lead is remembered by company and by posting link, under prefixed keys', () => {
  const rows = dismissedRows(
    { companyName: 'PlayStation Global, Inc.', signals: { tavilyUrl: 'https://job-boards.greenhouse.io/sie/jobs/1', workflow: { notRelevantReason: 'Direct hire' } } },
    new Date('2026-12-11T00:00:00Z')
  );
  assert.deepEqual(rows.map((r) => r.key), ['dismissed:playstationglobal', 'dismissed-url:https://job-boards.greenhouse.io/sie/jobs/1']);
  assert.match(rows[0].outcome, /Direct hire; deleted 2026-12-11/);
});

test('the scan gets the company keys and links back', async () => {
  const prisma = { signalCheck: { findMany: async () => [{ key: 'dismissed:acme' }, { key: 'dismissed-url:https://x.test/jobs/1' }] } };
  const { companies, urls } = await dismissedKeys(prisma);
  assert.deepEqual([...companies], ['acme']);
  assert.deepEqual([...urls], ['https://x.test/jobs/1']);
  assert.equal(companyKey('Acme Corp.'), 'acme');
});

test('company keys match the ones the scan and the duplicate check use', () => {
  const same = require('../scripts/dedupe-leads').companyKey;
  for (const name of ['CaseGuard, Inc.', 'Relativity Space', 'ITF Therapeutics', 'Foo Technologies LLC', 'A & B Co.']) assert.equal(companyKey(name), same(name));
});

test('a list that cannot be read does not stop the scan', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const { companies, urls } = await dismissedKeys({ signalCheck: { findMany: async () => { throw new Error('database away'); } } });
  assert.equal(companies.size + urls.size, 0);
  assert.equal(logged.mock.callCount(), 1);
});
