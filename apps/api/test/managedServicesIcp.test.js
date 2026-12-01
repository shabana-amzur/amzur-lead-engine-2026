// Cloud & Managed Services ICP (ICP sheet "Managed Services", decided 2026-12-01):
// 100-2,000 employees, $10M-$500M, USA primary + UAE secondary; buyers are IT
// operations / infrastructure / QA leaders.
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkIcp } = require('../src/lib/icp');
const { regionAllows } = require('../src/lib/geography');
const { scoreLead } = require('../src/lib/leadScore');
const { matchLob } = require('../src/lib/lineOfBusiness');

const size = (employees, revenue) => checkIcp({ companyName: 'Acme', lob: 'Cloud', employees, revenue, signals: {} }).checks.size.status;

test('Cloud & Managed Services: 100-2,000 employees, $10M-$500M', () => {
  assert.equal(size(60), 'outside');
  assert.equal(size(1500), 'match');
  assert.equal(size(2500), 'outside');
  assert.equal(size(null, 400e6), 'match');
});

test('Cloud & Managed Services: USA + UAE (secondary); Europe excluded', () => {
  assert.equal(regionAllows('USA', { lob: 'Cloud' }).ok, true);
  assert.equal(regionAllows('UAE', { lob: 'Cloud' }).ok, true);
  assert.equal(regionAllows('Europe', { lob: 'Cloud' }).ok, false);
  const points = (geography) => scoreLead({ companyName: 'A', lob: 'Cloud', signals: { geography } }, { status: 'unverified' }).breakdown.find((b) => b.max === 10).points;
  assert.equal(points('UAE'), 3);
});

test('Managed services needs are tagged to Cloud & Managed Services; IT ops / QA heads are buyers', () => {
  assert.equal(matchLob('Looking for a managed services provider for 24x7 monitoring and application support'), 'Cloud');
  assert.equal(matchLob('We need a service desk and managed testing for our releases'), 'Cloud');
  const role = checkIcp({ companyName: 'X', lob: 'Cloud', signals: { leadType: 'linkedin_post', searchContext: 'Raj Patel – VP IT Operations at Acme | looking for a partner' } }).checks.role.status;
  assert.equal(role, 'match');
});
