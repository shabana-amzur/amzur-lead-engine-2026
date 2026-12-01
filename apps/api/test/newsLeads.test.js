// News / web-page leads (Google News): real headlines the team removed on
// 2026-12-02 as not real opportunities.
const test = require('node:test');
const assert = require('node:assert/strict');
const vendorIntent = require('../src/lib/vendorIntent');
const { publicSectorReason } = require('../src/lib/publicSector');
const { classifyGeography } = require('../src/lib/geography');

test('Finished migrations are already done, not open needs', () => {
  assert.ok(vendorIntent.headlineShowsVendorChosen('ANZ migrates 1.7 petabytes of data to AWS'));
  assert.ok(vendorIntent.headlineShowsVendorChosen("ASL migrates energy IoT platform handling 40 million daily readings to Pulsant's private cloud"));
});

test('A company selling its own assets is not a buyer', () => {
  const verdict = vendorIntent.ruleVendorIntent({ title: 'Storj Labs Invites Buyer Interest in Valdi.ai, Object Mount and Storj Object Storage' });
  assert.equal(verdict.decision, 'exclude');
});

test('State bodies are public sector; Indian states are India', () => {
  assert.ok(publicSectorReason({ name: 'Azerbaijan Railways' }));
  assert.ok(publicSectorReason({ name: 'Pension Fund CMR' }));
  assert.ok(publicSectorReason({ name: 'Governor Shapiro' }));
  assert.equal(classifyGeography({ text: 'Uttarakhand invites bids for 50,000-vehicle DOOH network' }).region, 'India');
});

test('A genuine company RFP is still an open requirement', () => {
  const verdict = vendorIntent.ruleVendorIntent({ title: 'Acme Foods issues RFP for ERP implementation, proposals due January 15' });
  assert.notEqual(verdict.decision, 'exclude');
});
