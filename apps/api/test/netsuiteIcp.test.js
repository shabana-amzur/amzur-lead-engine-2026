// NetSuite ERP ICP (Amzur Marketing ICP sheet, decided 2026-12-01):
// 50-1,000 employees (up to 2,000 allowed; under 50 / over 2,000 ruled out),
// $5M-$200M revenue (ceiling $100M until 2026-12-16), finance buyers; regions USA, UAE, Europe and Africa
// (tier 1 South Africa, Nigeria, Kenya, Egypt; tier 2 Morocco, Ghana,
// Mauritius, Cote d'Ivoire), Africa for ERP only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkIcp } = require('../src/lib/icp');
const { classifyGeography, isTargetRegion, regionAllows, regionOfCountryCode, linkedInGeography } = require('../src/lib/geography');
const { scoreLead } = require('../src/lib/leadScore');

const size = (lob, employees, revenue) => checkIcp({ companyName: 'Acme Foods', lob, employees, revenue, signals: {} }).checks.size.status;

test('NetSuite ERP: employee band 50-1,000, allowed up to 2,000', () => {
  assert.equal(size('ERP', 30), 'outside');
  assert.equal(size('ERP', 600), 'match');
  assert.equal(size('ERP', 1500), 'match');
  assert.equal(size('ERP', 2500), 'outside');
});

test('NetSuite ERP: revenue $5M-$200M (DHR Global at $185M fits, 2026-12-16)', () => {
  assert.equal(size('ERP', null, 60e6), 'match');
  assert.equal(size('ERP', null, 185e6), 'match');
  // Above $200M: kept on the dashboard for the team to validate (2026-12-16).
  assert.equal(size('ERP', null, 250e6), 'unknown');
  assert.equal(size('Cloud', null, 150e6), 'match');
});

test('NetSuite ERP: a CFO / finance leader is the right buyer', () => {
  const cfo = checkIcp({ companyName: 'X', lob: 'ERP', signals: { leadType: 'linkedin_post', searchContext: 'Jane Doe – CFO at Acme | looking for a NetSuite partner' } });
  assert.equal(cfo.checks.role.status, 'match');
  const cfoCloud = checkIcp({ companyName: 'X', lob: 'Cloud', signals: { leadType: 'linkedin_post', searchContext: 'Jane Doe – Finance Director at Acme | looking for a cloud partner' } });
  assert.equal(cfoCloud.checks.role.status, 'unknown');
});

test('Africa: tier 1 and tier 2 countries are a target region, for ERP only', () => {
  for (const place of ['Johannesburg, South Africa', 'Lagos, Nigeria', 'Nairobi, Kenya', 'Cairo, Egypt', 'Casablanca, Morocco', 'Accra, Ghana', 'Port Louis, Mauritius', 'Abidjan, Ivory Coast']) {
    assert.equal(classifyGeography({ locations: [place] }).region, 'Africa', place);
  }
  for (const code of ['ZA', 'NG', 'KE', 'EG', 'MA', 'GH', 'MU', 'CI']) assert.equal(regionOfCountryCode(code), 'Africa', code);
  assert.equal(isTargetRegion('Africa'), true);
  assert.equal(regionAllows('Africa', { lob: 'ERP', text: 'Looking for a NetSuite partner' }).ok, true);
  assert.equal(regionAllows('Africa', { lob: 'Application Development', text: 'Looking for a mobile app developer' }).ok, false);
  // Other African countries stay outside the target regions.
  assert.equal(classifyGeography({ locations: ['Kigali, Rwanda'] }).region, 'Other');
  // A Lagos-based CFO asking for a NetSuite partner is a lead.
  assert.equal(linkedInGeography({ author: { country: 'NG', locality: 'Lagos' }, text: 'Looking for a NetSuite implementation partner', lob: 'ERP' }).ok, true);
});

test('Leads saved as Kenya count as Africa', () => {
  assert.equal(isTargetRegion('Kenya'), true);
  assert.equal(regionAllows('Kenya', { lob: 'Application Development', text: 'mobile app' }).ok, false);
});

test('Africa scoring: tier 1 gets 5 region points, tier 2 gets 3', () => {
  const regionPoints = (location) =>
    scoreLead({ companyName: 'A', lob: 'ERP', signals: { geography: 'Africa', location } }, { status: 'unverified' }).breakdown.find((b) => b.max === 10).points;
  assert.equal(regionPoints('Nairobi, KE'), 5);
  assert.equal(regionPoints('Accra, Ghana'), 3);
});

// USA IT Staffing (ICP sheet + discussion, 2026-12-01).
test('IT Staffing: USA only; 50-3,000 employees / $10M-$100M; larger is secondary, not excluded', () => {
  assert.equal(regionAllows('Europe', { lob: 'Staffing' }).ok, false);
  assert.equal(regionAllows('USA', { lob: 'Staffing' }).ok, true);
  assert.equal(regionAllows('Unknown', { lob: 'Staffing' }).ok, true);
  assert.equal(regionAllows('Europe', { lob: 'AI' }).ok, true); // services without a region rule
  assert.equal(size('Staffing', 2000), 'match');
  assert.equal(size('Staffing', 5000), 'unknown');
  assert.equal(size('Staffing', 30), 'outside');
  assert.equal(size('Staffing', null, 80e6), 'match');
  assert.equal(size('Staffing', null, 300e6), 'unknown');
});

test('IT Staffing: Talent Acquisition leaders are buyers; internships are not staffing roles', () => {
  const ta = checkIcp({ companyName: 'X', lob: 'Staffing', signals: { leadType: 'linkedin_post', searchContext: 'Sam Lee – Head of Talent Acquisition at Acme | looking for' } });
  assert.equal(ta.checks.role.status, 'match');
  const { isItRole } = require('../src/lib/staffing');
  assert.equal(isItRole('Software Engineer Internship (Summer 2027)'), false);
  assert.equal(isItRole('Senior Data Engineer'), true);
});
