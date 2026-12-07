const test = require('node:test');
const assert = require('node:assert/strict');
const { workLocationFromFields } = require('../src/lib/boardWorkLocation');
const { checkEligibility } = require('../src/lib/eligibilityAgent');

const fields = (over) => ({ board: 'Ashby', location: null, workplace: null, others: [], text: '', ...over });

test('the board\'s own workplace field settles it (Ashby, Lever)', () => {
  const coderabbit = workLocationFromFields(fields({ location: 'San Francisco', workplace: 'Hybrid' }), { region: 'USA' });
  assert.equal(coderabbit.mode, 'hybrid');
  assert.equal(coderabbit.place, 'San Francisco');
  assert.deepEqual(coderabbit.delivery.options, ['Onshore']);
  assert.equal(coderabbit.by, 'Ashby posting');
  assert.equal(workLocationFromFields(fields({ location: 'Chicago', workplace: 'OnSite' })).mode, 'on_site');
  const g2 = workLocationFromFields(fields({ location: 'Remote (US)', workplace: 'Remote' }));
  assert.equal(g2.mode, 'remote_in_country');
  assert.equal(g2.place, 'US');
});

test('remote from anywhere needs the posting to say so (Camunda, 2026-12-07)', () => {
  const camunda = workLocationFromFields(fields({ location: 'Remote', text: 'Fully remote and global, we are growing. Remote & Flexible: Work from anywhere with the setup that suits you.' }));
  assert.equal(camunda.mode, 'remote_anywhere');
  assert.deepEqual(camunda.delivery.options, ['Onshore', 'Nearshore', 'Offshore']);
  assert.equal(workLocationFromFields(fields({ location: 'Remote', text: 'Trusted by customers worldwide.' })), null);
  assert.equal(workLocationFromFields(fields({ location: 'Remote - Worldwide' })).mode, 'remote_anywhere');
});

test('Greenhouse location names', () => {
  assert.equal(workLocationFromFields(fields({ board: 'Greenhouse', location: 'Remote - US' })).place, 'US');
  assert.equal(workLocationFromFields(fields({ board: 'Greenhouse', location: 'Anywhere in the United States' })).mode, 'remote_in_country');
  assert.equal(workLocationFromFields(fields({ board: 'Greenhouse', location: 'Addison, TX (Hybrid); Bellevue, WA (Hybrid)' })).mode, 'hybrid');
  assert.equal(workLocationFromFields(fields({ board: 'Greenhouse', location: 'San Francisco, CA', text: 'Location: San Francisco, CA | 5 days/week in-office.' })).mode, 'on_site');
});

test('a bare city or a choice of places is left to the eligibility agent', () => {
  // project44, Okta: "Chicago" was hybrid in the posting text.
  assert.equal(workLocationFromFields(fields({ board: 'Greenhouse', location: 'Chicago' })), null);
  assert.equal(workLocationFromFields(fields({ board: 'Greenhouse', location: 'New York, NY or Remote' })), null);
  assert.equal(workLocationFromFields(fields({ board: 'Greenhouse', location: 'Remote - US; San Francisco (Hybrid)' })), null);
});

test('the eligibility agent uses the job board when the model says "not stated"', async () => {
  const lead = { companyName: 'Camunda', lob: 'Extended', signals: { geography: 'Europe', postedAt: new Date().toISOString(), tavilyUrl: 'https://jobs.ashbyhq.com/camunda/x', requirement: { kind: 'job', headline: 'Forward Deployed Engineer' } } };
  const pass = { status: 'pass', finding: 'ok', quote: null };
  const answer = { buyerKind: 'software_company', checks: { opportunity: pass, timing: pass, buyer: pass, service: pass, requirements: pass, contact: pass }, summary: 'ok', nextStep: 'reach out', workLocation: { mode: 'not_stated', place: null, wording: [], quote: null } };
  const fromBoard = workLocationFromFields(fields({ location: 'Remote', text: 'Work from anywhere with the setup that suits you.' }), { region: 'Europe' });
  const result = await checkEligibility(lead, { readPage: async () => null, ask: async () => answer, readBoard: async () => fromBoard });
  assert.equal(result.workLocation.mode, 'remote_anywhere');
  assert.equal(result.workLocation.by, 'Ashby posting');
});
