// Federal RFPs are not pursued (lib/federalRfp.js; user, 2026-12-19).
const test = require('node:test');
const assert = require('node:assert/strict');
const { isFederalAgency, isFederalRfp, leadIsFederalRfp } = require('../src/lib/federalRfp');
const { stillOpen, hiddenReason } = require('../src/lib/leadVisibility');

test('Federal agencies are recognised by name', () => {
  for (const name of ['Department of Veterans Affairs', 'Indian Health Service', 'Office of the Comptroller of the Currency', 'Federal Highway Administration', 'Court Services and Offender Supervision Agency', 'U.S. Department of Labor', 'United States Courts', 'Department of Homeland Security', 'Department of the Treasury', 'NASA', 'VA', 'Environmental Protection Agency'])
    assert.equal(isFederalAgency(name), true, name);
});

test('State, local and transit bodies and companies are not federal', () => {
  for (const name of ['Colorado Department of Health Care Policy and Financing', 'New Hampshire Department of Justice', 'New Hampshire Department of Transportation', 'Department of Social Services Connecticut', 'Texas Department of Information Resources', 'City of Portsmouth', 'Tarrant County', 'City of Federal Way', 'Navy Federal Credit Union', 'Utah Transit Authority', 'Nez Perce Tribe', 'Clean Power Alliance of Southern California', 'Youngstown State University', 'US Foods', 'US Bank', 'Town of Parker', 'Kentucky Office of the Controller', 'Washington County', 'Virginia Department of Veterans Services'])
    assert.equal(isFederalAgency(name), false, name);
});

test('A federal RFP is kept off the dashboard; news about an agency-like company is not', () => {
  assert.equal(isFederalRfp({ name: 'Some Office', url: 'https://sam.gov/workspace/contract/opp/abc/view' }), true);
  assert.equal(isFederalRfp({ name: 'City of Reno', url: 'https://example.com/sam.gov/' }), false);
  const day = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10);
  const rfp = (companyName, signals = {}) => ({ companyName, lob: 'Cloud', intentSignal: 'Open RFP for cloud services', signals: { postedAt: new Date().toISOString(), geography: 'USA', rfp: { detectedDeadline: day }, ...signals } });
  assert.equal(leadIsFederalRfp(rfp('Federal Highway Administration')), true);
  assert.equal(leadIsFederalRfp(rfp('City of Reno')), false);
  assert.equal(leadIsFederalRfp({ companyName: 'US Department of Labor', signals: { leadType: 'linkedin_post' } }), false);
  assert.equal(stillOpen(rfp('Federal Highway Administration')), false);
  assert.equal(stillOpen(rfp('City of Reno')), true);
  assert.equal(stillOpen(rfp('Federal Highway Administration', { workflow: { verified: true, status: 'contacted' } })), true);
  assert.match(hiddenReason(rfp('Federal Highway Administration'), { status: 'inside' }).reason, /federal/i);
});
