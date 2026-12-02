// Website visitors' "Came from" names (2026-12-02): Google Ads tagged
// utm_source=adwords, ChatGPT links, and email link scanners.
const test = require('node:test');
const assert = require('node:assert/strict');
const { sourceLabel, normalizeSource } = require('../src/lib/inbound');

test('Paid ads read as the ad network', () => {
  assert.equal(sourceLabel({ source: 'adwords', medium: 'paid' }), 'Google Ads');
  assert.equal(sourceLabel({ source: 'LinkedIn', medium: 'paid' }), 'LinkedIn Ads');
});

test('ChatGPT links are an AI assistant; email scanners are email', () => {
  assert.deepEqual(normalizeSource({ source: 'chatgpt.com', medium: 'referral' }), { source: 'ChatGPT', medium: 'ai' });
  assert.equal(normalizeSource({ source: 'link.edgepilot.com', medium: 'referral' }).medium, 'email');
  assert.equal(sourceLabel({ source: 'link.edgepilot.com', medium: 'referral' }), 'Link in an email');
  assert.equal(sourceLabel({ source: 'Google', medium: 'organic' }), 'Google search');
});

// Google Ads keyword (utm_term, filled from {keyword} in the ads' tracking template).
test('ad keyword is read from utm_term', () => {
  const { classifySource } = require('../src/lib/inbound');
  const ad = classifySource({ referrer: 'https://www.google.com/', pageUrl: 'https://amzur.com/netsuite/?utm_source=google&utm_medium=cpc&utm_campaign=netsuite&utm_term=netsuite+implementation+partner&gclid=abc' });
  assert.equal(ad.source, 'Google');
  assert.equal(ad.medium, 'paid');
  assert.equal(ad.term, 'netsuite implementation partner');
  // Only the keyword in the suffix, with auto-tagging: still a Google ad.
  const termOnly = classifySource({ referrer: '', pageUrl: 'https://amzur.com/?utm_term=ai%20development%20company&gclid=x' });
  assert.equal(termOnly.medium, 'paid');
  assert.equal(termOnly.term, 'ai development company');
  // Sent separately by the tracker.
  assert.equal(classifySource({ referrer: '', utm: { source: 'google', medium: 'cpc', term: 'erp consultants' }, pageUrl: 'https://amzur.com/' }).term, 'erp consultants');
  // Unfilled placeholder, and no keyword at all.
  assert.equal(classifySource({ referrer: '', pageUrl: 'https://amzur.com/?utm_source=google&utm_medium=cpc&utm_term={keyword}' }).term, null);
  assert.equal(classifySource({ referrer: 'https://www.google.com/', pageUrl: 'https://amzur.com/' }).term, null);
});
