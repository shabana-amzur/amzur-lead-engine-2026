// The IT Staffing ICP scoring model (user, 2026-12-14; src/lib/staffingScore.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { scoreLead } = require('../src/lib/leadScore');
const { contactScore, staffingSignals } = require('../src/lib/staffingScore');
const { checkIcp } = require('../src/lib/icp');

const daysAgo = (n) => new Date(Date.now() - n * 86400000 - 3600000).toISOString();
// Like Makai Labs: a contract QA engineer at a 50-person US company, vendor intent unverified.
const lead = (signals = {}, extra = {}) => ({
  companyName: 'Acme', lob: 'Staffing', industry: 'Other', intentSignal: 'Hiring Senior QA Engineer', employees: 50, ...extra,
  signals: {
    tavilyUrl: 'https://jobs.ashbyhq.com/acme/1', geography: 'USA', postedAt: daysAgo(5), hiringType: { type: 'unclear', vendorSignals: [] },
    openItRoles: { itRoles: 3, sameRole: null, urgentRoles: 0, vendorRoles: 0 },
    requirement: { kind: 'job', headline: 'Senior QA Engineer', stack: ['SQL', 'Python'], facts: [{ label: 'Type', value: 'Contract' }, { label: 'Team', value: 'Engineering' }], summary: 'A contract-to-hire role.', sections: [] },
    ...signals,
  },
});
const score = (l) => scoreLead(l, checkIcp(l));
const signal = (result, pattern) => result.breakdown.flatMap((c) => c.signals).find((x) => pattern.test(x.label)).points;

test('the five categories are 25 / 25 / 25 / 15 / 10 and their signals add up to them', () => {
  const { breakdown } = score(lead());
  assert.deepEqual(breakdown.map((c) => c.max), [25, 25, 25, 15, 10]);
  for (const c of breakdown) assert.equal(c.signals.reduce((sum, x) => sum + x.max, 0), c.max, c.label);
});

test('a contract role without vendor evidence earns no vendor points and can never be High Priority', () => {
  const makai = score(lead());
  assert.deepEqual(makai.breakdown.map((c) => c.points), [15, 0, 25, 15, 10]);
  assert.equal(makai.score, 65);
  assert.deepEqual(makai.classification, { key: 'qualified', label: 'Qualified', action: 'Marketing verification' });
  const best = score(lead({ openItRoles: { itRoles: 9, sameRole: { title: 'QA Engineer', positions: 3 }, urgentRoles: 1, urgentWording: 'immediate start', vendorRoles: 0 } }));
  assert.equal(best.score, 75);
});

test('vendor evidence: wording in the posting, or confirmed by marketing, counted once', () => {
  const accepts = score(lead({ hiringType: { type: 'external_staffing', vendorSignals: ['C2C accepted'] } }));
  assert.equal(accepts.breakdown[1].points, 10);
  assert.equal(score(lead({ workflow: { vendorConfirmed: true, vendorConfirmedBy: 'A' } })).score, 75);
  assert.equal(score(lead({ hiringType: { type: 'external_staffing', vendorSignals: ['C2C accepted'] }, workflow: { vendorConfirmed: true } })).breakdown[1].points, 10);
  const both = score(lead({ hiringType: { type: 'external_staffing', vendorSignals: ['Staffing agencies welcome', 'MSP / VMS / contingent workforce program'] } }));
  assert.equal(both.breakdown[1].points, 15);
  assert.equal(both.classification.key, 'high');
});

test('dedicated team and supplier registration need a real request, not a job duty', () => {
  assert.ok(staffingSignals('We are looking for a dedicated development team.').dedicatedTeam);
  assert.ok(staffingSignals('Prospective suppliers can register as a vendor here.').supplierRegistration);
  for (const text of ['You will work with the extended team.', 'Join a dedicated team of engineers.', 'Manage vendor onboarding and supplier registration duties.', 'Managing MSPs and outsourced support teams.']) {
    const found = staffingSignals(text);
    assert.equal(found.dedicatedTeam || found.supplierRegistration, null, text);
  }
});

test('recency follows the bands 0-7, 8-14, 15-30 and older', () => {
  for (const [days, points] of [[0, 10], [7, 10], [8, 7], [14, 7], [15, 4], [30, 4], [31, 0]]) assert.equal(score(lead({ postedAt: daysAgo(days) })).breakdown[4].points, points, `${days} days`);
  assert.equal(score(lead({ postedAt: null })).breakdown[4].points, 0);
});

test('missing information scores zero; industry and contact never count', () => {
  const bare = score({ companyName: 'Acme', lob: 'Staffing', signals: {} });
  assert.equal(bare.score, 0);
  assert.equal(bare.classification.key, 'low');
  const contacts = { contacts: [{ name: 'Jo', title: 'CTO', email: 'jo@acme.com', emailStatus: 'verified', linkedinUrl: 'x' }] };
  assert.equal(score(lead({ apollo: contacts }, { industry: 'Healthcare' })).score, score(lead()).score);
});

test('direct hires are held at Low Priority; "no agencies" is disqualified', () => {
  const direct = score(lead({ hiringType: { type: 'direct_contract', vendorSignals: [] } }));
  assert.equal(direct.score, 39);
  assert.match(direct.note, /hire directly/);
  const refused = score(lead({ openItRoles: { itRoles: 3, agencyNotice: 'No agencies please' } }));
  assert.equal(refused.score, 0);
  assert.match(refused.note, /refuses agencies/);
});

test('contact score: the best person, and email only once it is revealed', () => {
  const cto = { id: '1', name: 'Jo', title: 'CTO', hasEmail: true };
  assert.equal(contactScore(lead({ apollo: { candidates: [{ id: '2', name: 'Al', title: 'Accountant' }, cto] } })).score, 55);
  assert.equal(contactScore(lead({ apollo: { candidates: [cto], contacts: [{ ...cto, email: 'jo@acme.com', emailStatus: 'verified', linkedinUrl: 'https://linkedin.com/in/jo' }] } })).score, 100);
  assert.equal(contactScore(lead()).score, 0);
});

test('other services keep the general score', () => {
  // Extended Team has its own model since 2026-12-15 (extendedScore.test.js).
  const other = scoreLead({ companyName: 'Acme', lob: 'Cloud', signals: {} }, { status: 'match' });
  assert.equal(other.classification, undefined);
  assert.ok(other.breakdown.some((b) => b.label === 'Matches the Cloud & Managed Services ICP'));
});
