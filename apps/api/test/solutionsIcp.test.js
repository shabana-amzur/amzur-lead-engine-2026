// Solutions / Software ICP (ICP sheet, decided 2026-12-01): Solution
// Engineering, Application Development and Legacy Modernization.
// 50-1,000 employees, $10M-$500M, USA primary + UAE secondary, funded startups fit.
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkIcp } = require('../src/lib/icp');
const { regionAllows } = require('../src/lib/geography');
const { scoreLead } = require('../src/lib/leadScore');

const SERVICES = ['Solution', 'Application Development', 'Legacy Modernization'];

test('Solutions: 50-1,000 employees and $10M-$500M', () => {
  for (const lob of SERVICES) {
    const size = (employees, revenue) => checkIcp({ companyName: 'Acme', lob, employees, revenue, signals: {} }).checks.size.status;
    assert.equal(size(30), 'outside', lob);
    assert.equal(size(500), 'match', lob);
    assert.equal(size(null, 400e6), 'match', lob);
    assert.equal(size(null, 600e6), 'unknown', lob); // team to validate (2026-12-16)
  }
});

test('Solutions: USA and UAE only; UAE scores as secondary', () => {
  for (const lob of SERVICES) {
    assert.equal(regionAllows('USA', { lob }).ok, true);
    assert.equal(regionAllows('UAE', { lob }).ok, true);
    assert.equal(regionAllows('Europe', { lob }).ok, false);
  }
  const points = (geography) => scoreLead({ companyName: 'A', lob: 'Application Development', signals: { geography } }, { status: 'unverified' }).breakdown.find((b) => b.max === 10).points;
  assert.equal(points('USA'), 10);
  assert.equal(points('UAE'), 3);
});

test('Funded startups fit Solutions and Extended Teams; pre-seed and other services still excluded', () => {
  const maturity = (lob, text) => checkIcp({ companyName: 'Acme', lob, signals: { searchContext: text } }).checks.maturity.status;
  assert.equal(maturity('Application Development', 'Acme, a Series B startup that raised $40M'), 'match');
  assert.equal(maturity('Offshore', 'a venture-backed startup with a lean tech team'), 'match');
  assert.equal(maturity('Application Development', 'a pre-seed startup in stealth'), 'outside');
  assert.equal(maturity('Cloud', 'a Series B startup'), 'outside');
});

test('Solutions: a Head of Product counts as a buyer', () => {
  const role = checkIcp({ companyName: 'X', lob: 'Application Development', signals: { leadType: 'linkedin_post', searchContext: 'Ana Ruiz – Head of Product at Acme | looking for a development partner' } }).checks.role.status;
  assert.equal(role, 'match');
});

test('Minimum revenue is $5M for every service (2026-12-08)', () => {
  const { checkIcp } = require('../src/lib/icp');
  for (const lob of ['Application Development', 'Cloud', 'Extended', 'Staffing', 'ERP', 'AI']) {
    assert.notEqual(checkIcp({ companyName: 'Acme Foods', lob, revenue: 7.75e6, signals: {} }).checks.size.status, 'outside', lob);
    // Below $5M: kept for the team to validate (2026-12-16).
    assert.equal(checkIcp({ companyName: 'Acme Foods', lob, revenue: 4e6, signals: {} }).checks.size.status, 'unknown', lob);
  }
});
