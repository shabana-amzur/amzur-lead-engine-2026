const test = require('node:test');
const assert = require('node:assert/strict');
const { exaSearch } = require('../src/lib/exaQuery');

test('a Google job-board query becomes plain English on the job-posting hosts (2026-12-13)', () => {
  const r = exaSearch('site:greenhouse.io OR site:lever.co OR site:jobs.ashbyhq.com (intitle:contract OR intitle:contractor OR "contract-to-hire" OR "contract to hire") ("Data Engineer" OR dbt OR "Power BI")');
  assert.equal(r.query, 'Contract job posting for a Data Engineer or dbt or Power BI');
  assert.deepEqual(r.includeDomains, ['job-boards.greenhouse.io', 'boards.greenhouse.io', 'jobs.lever.co', 'jobs.ashbyhq.com']);
  assert.equal(r.postsOnly, false);
  assert.equal(exaSearch('site:greenhouse.io OR site:lever.co ("VB6" OR "Oracle Forms")').query, 'Open job posting for a VB6 or Oracle Forms');
  assert.deepEqual(exaSearch('site:myworkdayjobs.com OR site:icims.com (intitle:contract) ("Java Developer")').includeDomains, ['myworkdayjobs.com', 'icims.com']);
});

test('a LinkedIn ask keeps its words, drops exclusions and keeps only post links', () => {
  const r = exaSearch('site:linkedin.com/posts Can anyone recommend a NetSuite partner? -hiring -"open to work"');
  assert.equal(r.query, 'Can anyone recommend a NetSuite partner?');
  assert.deepEqual(r.includeDomains, ['linkedin.com']);
  assert.equal(r.postsOnly, true);
});

test('a plain query is left as it is', () => {
  assert.deepEqual(exaSearch('ERP selection news'), { query: 'ERP selection news', includeDomains: null, postsOnly: false });
});
