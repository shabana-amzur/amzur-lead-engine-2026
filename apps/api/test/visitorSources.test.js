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
