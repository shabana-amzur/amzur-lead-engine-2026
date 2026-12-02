// Search results that are never leads (seen in a Brave-only scan, 2026-12-02):
// job-board help pages and tender directory listings. Real job postings stay.
const test = require('node:test');
const assert = require('node:assert/strict');
const { isNotALeadPage } = require('../src/lib/searchProviders');

test('job-board help and marketing pages are dropped', () => {
  assert.equal(isNotALeadPage('https://support.greenhouse.io/hc/en-us/articles/33043749845403-Greenhouse-AI-features'), true);
  assert.equal(isNotALeadPage('https://www.greenhouse.com/blog/ai'), true);
  assert.equal(isNotALeadPage('https://help.lever.co/hc/en-us'), true);
  assert.equal(isNotALeadPage('https://www.ashbyhq.com/customers'), true);
});

test('real job postings are kept', () => {
  assert.equal(isNotALeadPage('https://job-boards.greenhouse.io/bloomerang/jobs/123'), false);
  assert.equal(isNotALeadPage('https://boards.greenhouse.io/acme/jobs/1'), false);
  assert.equal(isNotALeadPage('https://job-boards.eu.greenhouse.io/acme/jobs/1'), false);
  assert.equal(isNotALeadPage('https://jobs.lever.co/leap/abc'), false);
  assert.equal(isNotALeadPage('https://jobs.eu.lever.co/acme/abc'), false);
  assert.equal(isNotALeadPage('https://jobs.ashbyhq.com/terzo/abc'), false);
});

test('tender directory listing pages are dropped, other sites kept', () => {
  assert.equal(isNotALeadPage('https://www.globaltenders.com/rfp/cloud-tenders'), true);
  assert.equal(isNotALeadPage('https://tenderbulletins.co.za/tender-category/computer-programming/'), true);
  assert.equal(isNotALeadPage('https://www.acmehealth.com/news/rfp-erp'), false);
  assert.equal(isNotALeadPage('not a url'), false);
});
