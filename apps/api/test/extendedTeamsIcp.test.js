// Extended Teams ICP (stored as lob 'Offshore'; ICP sheet, decided 2026-12-01):
// 50-1,000 employees, $10M-$500M, USA + Europe only (UK, Nordics, Benelux,
// Iceland first), 3+ open IT roles as the main trigger.
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkIcp } = require('../src/lib/icp');
const { regionAllows } = require('../src/lib/geography');
const { scoreLead, jobOutsideHelp } = require('../src/lib/leadScore');
const { countItRoles, jobBoardOf } = require('../src/lib/jobBoard');

const size = (employees, revenue) => checkIcp({ companyName: 'Acme Health', lob: 'Offshore', employees, revenue, signals: {} }).checks.size.status;

test('Extended Teams: 50-1,000 employees, $10M-$500M', () => {
  assert.equal(size(30), 'outside');
  assert.equal(size(400), 'match');
  assert.equal(size(null, 300e6), 'match');
  // Revenue outside the band: kept for the team to validate (2026-12-16).
  assert.equal(size(null, 700e6), 'unknown');
});

test('Extended Teams: USA and Europe only', () => {
  assert.equal(regionAllows('USA', { lob: 'Offshore' }).ok, true);
  assert.equal(regionAllows('Europe', { lob: 'Offshore' }).ok, true);
  assert.equal(regionAllows('UAE', { lob: 'Offshore' }).ok, false);
  assert.equal(regionAllows('Africa', { lob: 'Offshore' }).ok, false);
  // Extended Team (not offshore): the same regions and size band.
  assert.equal(regionAllows('USA', { lob: 'Extended' }).ok, true);
  assert.equal(regionAllows('Europe', { lob: 'Extended' }).ok, true);
  assert.equal(regionAllows('UAE', { lob: 'Extended' }).ok, false);
  assert.equal(checkIcp({ companyName: 'Acme Health', lob: 'Extended', employees: 400, signals: {} }).checks.size.status, 'match');
});

// Since 2026-12-15 (lib/extendedScore.js) only the USA earns location points;
// European leads stay but rank lower (user chose "Keep Europe, USA gets 5 pts").
test('Extended Teams: Europe is kept, only the USA earns the location points', () => {
  const location = (geography, where) =>
    scoreLead({ companyName: 'A', lob: 'Offshore', signals: { geography, location: where } }, { status: 'unverified' }).breakdown
      .find((c) => c.label === 'Company profile & geography').signals[0].points;
  assert.equal(location('Europe', 'London, United Kingdom'), 0);
  assert.equal(location('USA', 'Austin, TX'), 5);
});

test('3+ open IT roles is a hiring signal; the counter skips non-IT roles and internships', () => {
  assert.equal(jobOutsideHelp({}, { openItRoles: { itRoles: 12, totalRoles: 55 } }), '12 open IT roles');
  assert.equal(jobOutsideHelp({}, { openItRoles: { itRoles: 2, totalRoles: 20 } }), null);
  assert.equal(countItRoles(['Senior Software Engineer', 'Data Engineer', 'Account Executive', 'Software Engineer Intern', 'QA Engineer']), 3);
  assert.deepEqual(jobBoardOf('https://job-boards.greenhouse.io/garnerhealth/jobs/123'), { kind: 'greenhouse', slug: 'garnerhealth' });
  assert.deepEqual(jobBoardOf('https://jobs.lever.co/zoox/abc-123'), { kind: 'lever', slug: 'zoox' });
});
