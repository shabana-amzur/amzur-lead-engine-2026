// Job adverts found by RFP / news / web searches are not RFPs (lib/jobAdvert.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { jobAdvertReason } = require('../src/lib/jobAdvert');

test('Job sites and careers pages are job adverts', () => {
  assert.ok(jobAdvertReason('https://gamjobs.com/jobs/head-of-department-fine-art'));
  assert.ok(jobAdvertReason('https://www.indeed.com/viewjob?jk=1'));
  assert.ok(jobAdvertReason('https://acme.com/careers/erp-analyst'));
  assert.ok(jobAdvertReason('https://acme.com/job-openings/netsuite-admin'));
});

test('RFP pages, news and announcements are not', () => {
  assert.equal(jobAdvertReason('https://city.gov/procurement/rfp-erp-2026'), null);
  assert.equal(jobAdvertReason('https://news.google.com/rss/articles/abc'), null);
  assert.equal(jobAdvertReason('https://acme.com/news/acme-seeks-erp-partner'), null);
  assert.equal(jobAdvertReason('https://example.org/position-papers/erp'), null);
  assert.equal(jobAdvertReason('not a url'), null);
});
