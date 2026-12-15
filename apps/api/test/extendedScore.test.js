// The "Extended Team – Final ICP Scoring Model" (user, 2026-12-15).
const test = require('node:test');
const assert = require('node:assert/strict');
const { scoreExtended } = require('../src/lib/extendedScore');
const { scoreLead } = require('../src/lib/leadScore');

const now = Date.parse('2026-12-15T12:00:00Z');
const daysAgo = (days) => new Date(now - days * 864e5).toISOString();
const inside = { status: 'match', checks: { size: { status: 'match', reason: '351 employees' } } };
const points = (result, label) => result.breakdown.find((c) => c.label === label).points;

const lead = (signals, extra = {}) => ({ companyName: 'Acme Health', lob: 'Extended', intentSignal: '', signals: { geography: 'USA', postedAt: daysAgo(3), ...signals }, ...extra });

test('a LinkedIn ask for a dedicated team scores Qualified', () => {
  const result = scoreExtended(
    lead({
      leadType: 'linkedin_post',
      linkedinPost: { text: 'We are looking for a dedicated development team to build our new patient portal in React and Node.js on AWS, long-term engagement. Recommendations for an offshore partner welcome.' },
    }),
    inside,
    now
  );
  assert.equal(points(result, 'Outsourcing / external team intent'), 20);
  assert.equal(points(result, 'Technical capability & project match'), 20);
  // 75: Qualified. High Priority also needs expansion wording, several projects or an own tech team.
  assert.equal(result.score, 75);
  assert.equal(result.classification.key, 'qualified');
});

test('Libra: an offshore team in one director ad, no outsourcing named', () => {
  const result = scoreExtended(
    lead({
      postedAt: daysAgo(6),
      outsideTeam: { kind: 'offshore', quote: 'Lead a blended team that includes onshore and offshore team members', jobTitle: 'Director of Engineering' },
      requirement: { headline: 'Director of Engineering', summary: 'Experience with Azure, C#, .NET, React, Angular, SQL.', stack: ['Azure', 'C#', '.NET', 'React', 'Angular', 'SQL'] },
    }),
    inside,
    now
  );
  assert.equal(points(result, 'Outsourcing / external team intent'), 5);
  assert.ok(result.score < 60, String(result.score));
  // Confirmed by marketing after a call: +10.
  const confirmed = scoreExtended(lead({ ...result && {}, outsideTeam: { kind: 'offshore', quote: 'offshore team members', jobTitle: 'Director of Engineering' }, workflow: { outsourcingConfirmed: true, outsourcingConfirmedBy: 'Sunil' } }), inside, now);
  assert.equal(confirmed.breakdown[1].signals[0].points, 10);
  assert.equal(confirmed.breakdown[1].signals[0].evidence, 'Confirmed by Sunil');
});

test('exclusions: no outsourcing interest, one-off task, no agencies', () => {
  const direct = scoreExtended(lead({ requirement: { headline: 'Senior Java Developer', summary: 'Grow our engineering team. Multiple projects, long-term. Java, Spring, AWS.', stack: ['Java', 'Spring', 'AWS'] }, openItRoles: { itRoles: 6 } }), inside, now);
  assert.equal(points(direct, 'Outsourcing / external team intent'), 0);
  assert.equal(direct.score, 39);
  assert.match(direct.note, /no sign they want outside/);

  const oneOff = scoreExtended(lead({ leadType: 'linkedin_post', linkedinPost: { text: 'Need a dev agency for a quick fix on our WordPress site, React.' } }), inside, now);
  assert.ok(oneOff.score <= 39);

  const refused = scoreExtended(lead({ outsideTeam: { kind: 'vendor', quote: 'Manage outsourced development partners' }, openItRoles: { itRoles: 4, agencyNotice: 'No agencies please' } }), inside, now);
  assert.equal(refused.score, 0);
});

test('recency: 15 / 7 / 3 / 0 (last 7 days raised to 15, user 2026-12-15)', () => {
  const r = (days) => scoreExtended(lead({ postedAt: daysAgo(days) }), inside, now).breakdown[4].points;
  assert.deepEqual([r(2), r(10), r(20), r(45)], [15, 7, 3, 0]);
});

test('Europe keeps the lead but not the USA points; other services keep their score', () => {
  const europe = scoreExtended(lead({ geography: 'Europe' }), inside, now);
  assert.equal(europe.breakdown[3].signals[0].points, 0);
  const offshore = scoreLead({ ...lead({}), lob: 'Offshore' }, inside);
  assert.ok(offshore.classification);
  const cloud = scoreLead({ ...lead({}), lob: 'Cloud' }, inside);
  assert.equal(cloud.classification, undefined);
  // Website enquiries keep the general score.
  assert.equal(scoreLead({ ...lead({ leadType: 'inbound_form', inbound: { message: 'Need a team' } }) }, inside).classification, undefined);
});
