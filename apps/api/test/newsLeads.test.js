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

test('a planning-only RFI that says it is not a solicitation is not an opening (Pennsylvania SERS, 2026-12-06)', async () => {
  const item = {
    title: 'Pension Admin System Modernization Data Assessment',
    text: 'Pennsylvania SERS is replacing its custom legacy pension-administration technology with a commercial PAS. This RFI gathers market input to shape a possible future procurement for legacy-data assessment and management before conversion and migration. It is for planning only, not a solicitation or contract award. RFI responses are due November 30, 2026.',
  };
  const verdict = vendorIntent.ruleVendorIntent(item);
  assert.equal(verdict.decision, 'exclude');
  assert.equal(verdict.status, 'notSolicitation');
  // Settled by the rule, without asking the model.
  assert.equal((await vendorIntent.classifyVendorIntent({ ...item, url: 'https://example.com/sers-rfi' })).status, 'notSolicitation');
  // An ordinary RFI is still an opening.
  assert.equal(vendorIntent.ruleVendorIntent({ title: 'Acme Foods issues RFI for a warehouse management system, responses due January 15' }).decision, 'include');
});
