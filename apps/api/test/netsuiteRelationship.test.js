const test = require('node:test');
const assert = require('node:assert/strict');
const { netsuiteRelationship } = require('../src/lib/netsuiteRelationship');
const { shownInMainList } = require('../src/lib/leadVisibility');

// NetSuite leads: end users only (user, 2026-12-07).
const job = (signals = {}, extra = {}) => ({
  companyName: 'Acme Foods',
  lob: 'ERP',
  intentSignal: 'Hiring NetSuite Administrator',
  ...extra,
  signals: { tavilyUrl: 'https://job-boards.greenhouse.io/acmefoods/jobs/123', sourceTitle: 'NetSuite Administrator', ...signals },
});

test('a company hiring for its own NetSuite is an end user', () => {
  const both = netsuiteRelationship(job({
    netsuiteHiring: { status: 'existing', evidence: 'manage, maintain, and optimize our NetSuite ERP system' },
    eligibility: { buyerKind: 'other_business' },
  }));
  assert.deepEqual([both.relationship, both.confidence], ['end_user', 'High']);
  const postingOnly = netsuiteRelationship(job({ netsuiteHiring: { status: 'existing', evidence: 'our NetSuite environment' } }));
  assert.deepEqual([postingOnly.relationship, postingOnly.confidence], ['end_user', 'Medium']);
});

test('NetSuite and IT service providers are excluded, whatever else they say', () => {
  const services = netsuiteRelationship(job({ company: { linkedinIndustry: 'IT Services and IT Consulting' }, netsuiteHiring: { status: 'existing', evidence: 'our NetSuite' } }));
  assert.equal(services.relationship, 'provider');
  assert.equal(netsuiteRelationship(job({ eligibility: { buyerKind: 'it_services', checks: { buyer: { finding: 'A NetSuite consultancy' } } } })).relationship, 'provider');
  assert.equal(netsuiteRelationship(job({ company: { description: 'Acme is an Oracle NetSuite Solution Provider helping clients go live.' } })).relationship, 'provider');
  const page = netsuiteRelationship(job({ tavilyUrl: 'https://www.zopemy.com/services/netsuite-architecture', sourceTitle: 'NetSuite Development and SuiteScript | Zopemy' }, { intentSignal: 'NetSuite hiring signal' }));
  assert.equal(page.relationship, 'provider');
  assert.match(page.reason, /services page/);
  const forClient = netsuiteRelationship(job({ requirement: { headline: 'NetSuite Lead', summary: 'This position resides with one of our Talent Solutions clients.' } }));
  assert.equal(forClient.relationship, 'provider');
});

test("an end user's posting that mentions its implementation partner is not a provider", () => {
  const relation = netsuiteRelationship(job({
    netsuiteHiring: { status: 'adopting', evidence: 'We are implementing NetSuite with our NetSuite implementation partner.' },
    company: { description: 'Acme Foods makes snacks.', linkedinIndustry: 'Food and Beverage Manufacturing' },
  }));
  assert.equal(relation.relationship, 'end_user');
});

test('no evidence either way is Unverified, and only end users reach the main list', () => {
  const lead = job({ netsuiteHiring: { status: 'unclear' }, geography: 'USA', postedAt: new Date().toISOString() });
  assert.equal(netsuiteRelationship(lead).relationship, 'unverified');
  assert.equal(shownInMainList(lead, { status: 'unverified' }), false);
  // The team's word wins.
  const verified = job({ netsuiteHiring: { status: 'unclear' }, company: { linkedinIndustry: 'IT Services and IT Consulting' }, workflow: { verified: true } });
  assert.equal(netsuiteRelationship(verified).relationship, 'end_user');
  const movedBack = job({ company: { linkedinIndustry: 'IT Services and IT Consulting' }, netsuiteExclusion: { reason: 'x' }, workflow: { status: 'new' } });
  assert.equal(netsuiteRelationship(movedBack).relationship, 'end_user');
});

test('other leads are not checked', () => {
  assert.equal(netsuiteRelationship({ lob: 'ERP', signals: { leadType: 'linkedin_post', sourceTitle: 'Looking for a NetSuite partner' } }), null);
  assert.equal(netsuiteRelationship({ lob: 'ERP', intentSignal: 'Open RFP for ERP / NetSuite', signals: { rfp: {}, sourceTitle: 'NetSuite RFP' } }), null);
  assert.equal(netsuiteRelationship({ lob: 'Cloud', signals: { sourceTitle: 'NetSuite' } }), null);
});
