// Work location and delivery options (lib/workLocation.js, 2026-12-07): kept
// only where the source backs it; the delivery options follow by rule.
const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanWorkLocation, deliveryOptions } = require('../src/lib/workLocation');
const { checkEligibility } = require('../src/lib/eligibilityAgent');

const SOURCE = 'Forward Deployed Engineer. Location: Remote - US. You must reside in the United States. We work East Coast hours.';

test('a mode backed by a quote from the source is kept', () => {
  const wl = cleanWorkLocation({ mode: 'remote_in_country', place: 'United States', wording: ['time_zone_overlap'], quote: 'You must reside in the United States.' }, SOURCE);
  assert.equal(wl.mode, 'remote_in_country');
  assert.equal(wl.place, 'United States');
  assert.deepEqual(wl.delivery.options, ['Onshore']);
});

test('nothing is invented: no quote, or a quote not in the source, is "not stated"', () => {
  assert.equal(cleanWorkLocation({ mode: 'remote_anywhere', wording: ['offshore'], quote: null }, SOURCE).mode, 'not_stated');
  const made = cleanWorkLocation({ mode: 'remote_anywhere', wording: ['offshore'], quote: 'Offshore teams welcome' }, SOURCE);
  assert.equal(made.mode, 'not_stated');
  assert.deepEqual(made.wording, []);
  assert.equal(made.quote, null);
  assert.deepEqual(made.delivery.options, []);
  assert.match(made.delivery.basis, /Undetermined – further qualification required/);
  // Unknown values are dropped.
  assert.equal(cleanWorkLocation({ mode: 'mars', quote: 'Location: Remote - US' }, SOURCE).mode, 'not_stated');
});

test('"Remote" alone is not "from anywhere" (Camunda, 2026-12-07)', () => {
  const source = 'Forward Deployed Engineer. Location: Remote. Work from anywhere in the world.';
  assert.equal(cleanWorkLocation({ mode: 'remote_anywhere', quote: 'Location: Remote' }, 'Forward Deployed Engineer. Location: Remote.').mode, 'not_stated');
  assert.equal(cleanWorkLocation({ mode: 'remote_anywhere', quote: 'Work from anywhere in the world.' }, source).mode, 'remote_anywhere');
});

test('IT Staffing is offered as an alternative only in the USA', () => {
  assert.match(deliveryOptions({ mode: 'on_site', place: 'Austin, TX', region: 'USA' }).basis, /or IT Staffing/);
  assert.doesNotMatch(deliveryOptions({ mode: 'hybrid', place: 'Berlin', region: 'Europe' }).basis, /IT Staffing/);
});

test('delivery options follow the work location (amzur.com/engagement-models: onshore, nearshore, offshore)', () => {
  assert.deepEqual(deliveryOptions({ mode: 'on_site', place: 'Austin, TX' }).options, ['Onshore']);
  assert.deepEqual(deliveryOptions({ mode: 'hybrid' }).options, ['Onshore']);
  assert.deepEqual(deliveryOptions({ mode: 'remote_in_country', place: 'USA' }).options, ['Onshore']);
  assert.deepEqual(deliveryOptions({ mode: 'remote_anywhere' }).options, ['Onshore', 'Nearshore', 'Offshore']);
  assert.deepEqual(deliveryOptions({ mode: 'remote_anywhere', wording: ['time_zone_overlap'] }).options, ['Nearshore', 'Offshore']);
  // The source's own words win.
  assert.deepEqual(deliveryOptions({ mode: 'on_site', wording: ['offshore'] }).options, ['Offshore']);
  assert.deepEqual(deliveryOptions({ mode: 'not_stated', wording: ['nearshore', 'dedicated_team'] }).options, ['Nearshore']);
  // "Remote" alone is not offshore: not stated.
  assert.deepEqual(deliveryOptions({ mode: 'not_stated' }).options, []);
});

test('the eligibility agent stores the work location it can back with the source', async () => {
  const lead = { companyName: 'Acme Software', lob: 'Extended', signals: { geography: 'USA', postedAt: new Date().toISOString(), requirement: { kind: 'job', headline: 'Forward Deployed Engineer', facts: [{ label: 'Location', value: 'Remote - US' }] } } };
  const pass = { status: 'pass', finding: 'ok', quote: null };
  const answer = {
    buyerKind: 'software_company',
    checks: { opportunity: pass, timing: pass, buyer: pass, service: pass, requirements: pass, contact: pass },
    summary: 'ok',
    nextStep: 'reach out',
    workLocation: { mode: 'remote_in_country', place: 'US', wording: [], quote: 'Location: Remote - US' },
  };
  const result = await checkEligibility(lead, { readPage: async () => null, ask: async () => answer });
  assert.equal(result.workLocation.mode, 'remote_in_country');
  assert.deepEqual(result.workLocation.delivery.options, ['Onshore']);
  // An answer without workLocation (or an older model reply) is "not stated".
  const older = await checkEligibility(lead, { readPage: async () => null, ask: async () => ({ ...answer, workLocation: undefined }) });
  assert.equal(older.workLocation.mode, 'not_stated');
});

test('remote from anywhere quoted from the header uses the source\'s own anywhere sentence', () => {
  const source = 'Forward Deployed Engineer\nLocation: Remote\nFully remote and global, we are in the middle of something bigger.\nRemote & Flexible: Work from anywhere with the setup that suits you.';
  const result = cleanWorkLocation({ mode: 'remote_anywhere', quote: 'Location: Remote', wording: [] }, source, { region: 'Europe' });
  assert.equal(result.mode, 'remote_anywhere');
  assert.match(result.quote, /Fully remote and global/);
  assert.deepEqual(result.delivery.options, ['Onshore', 'Nearshore', 'Offshore']);
  // No anywhere sentence: not stated.
  assert.equal(cleanWorkLocation({ mode: 'remote_anywhere', quote: 'Location: Remote' }, 'Location: Remote\nTrusted by customers worldwide.').mode, 'not_stated');
});
