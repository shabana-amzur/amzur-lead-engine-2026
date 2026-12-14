const test = require('node:test');
const assert = require('node:assert/strict');
const { statedVacancies, urgentWording, rolePositions, boardHiringSignals, teamQualifies } = require('../src/lib/hiringSignals');
const { classifyHiring } = require('../src/lib/hiringType');
const { contractPosting } = require('../src/lib/staffing');
const { hiringIntent } = require('../src/lib/jobIntent');
const { scoreLead } = require('../src/lib/leadScore');
const { staffingInstead } = require('../src/lib/teamThreshold');

const NOW = Date.parse('2026-12-13T12:00:00Z');
const daysAgo = (days) => new Date(NOW - days * 24 * 60 * 60 * 1000).toISOString();

test('stated vacancies: hiring numbers, not team sizes or years of experience', () => {
  assert.equal(statedVacancies('We are hiring 3 Python developers to join the platform team.'), 3);
  assert.equal(statedVacancies('We are looking for five senior backend engineers.'), 5);
  assert.equal(statedVacancies('There are 4 open positions for this role.'), 4);
  assert.equal(statedVacancies('Number of openings: 6'), 6);
  assert.equal(statedVacancies('You have 5+ years of experience with Python.'), null);
  assert.equal(statedVacancies('We have 12 engineers on the team.'), null);
  assert.equal(statedVacancies('Seeking 1 QA engineer.'), null);
  assert.equal(statedVacancies('Serving 200 customers across 30 countries.'), null);
});

test('urgent wording: immediate start and urgent need, not "immediate team"', () => {
  assert.equal(urgentWording('Immediate start required; contract to hire.'), 'Immediate start');
  assert.equal(urgentWording('We are hiring urgently for this role.'), 'hiring urgently');
  assert.equal(urgentWording('You will work with your immediate team and fast-paced partners.'), null);
});

test('positions: the same job in several places is one, unless the count differs', () => {
  // Posted in three cities: one position.
  assert.equal(rolePositions([{ location: 'NYC' }, { location: 'Austin' }, { location: 'Remote' }]), 1);
  // Three requisitions in one place: three positions.
  assert.equal(rolePositions([{ location: 'NYC', requisition: '1' }, { location: 'NYC', requisition: '2' }, { location: 'NYC', requisition: '3' }]), 3);
  // One requisition posted twice in the same place: one position.
  assert.equal(rolePositions([{ location: 'NYC', requisition: '7' }, { location: 'NYC', requisition: '7' }]), 1);
  // Stated vacancies win.
  assert.equal(rolePositions([{ location: 'NYC', text: 'We are hiring 5 Java developers.' }]), 5);
});

test('the pointers example: 3 distinct titles, 12 positions', () => {
  const role = (title, n) => ({ title, postings: [{ location: 'Remote', text: `We are hiring ${n} engineers for this role.`, postedAt: daysAgo(10) }] });
  const signals = boardHiringSignals([role('Python Developer', 5), role('Senior Python Developer', 3), role('QA Engineer', 4)], NOW);
  assert.equal(signals.roles.length, 3);
  assert.equal(signals.estimatedPositions, 12);
  assert.deepEqual(signals.sameRole, { title: 'Python Developer', positions: 5 });
});

test('long-open and urgent roles are counted', () => {
  const signals = boardHiringSignals(
    [
      { title: 'Data Engineer', postings: [{ location: 'NYC', postedAt: daysAgo(120) }] },
      { title: 'QA Engineer', postings: [{ location: 'NYC', postedAt: daysAgo(5), text: 'Immediate start.' }] },
    ],
    NOW
  );
  assert.equal(signals.longOpenRoles, 1);
  assert.equal(signals.urgentRoles, 1);
  assert.equal(signals.sameRole, null);
});

test('a team: 3 distinct roles, or one role for 3 people', () => {
  assert.equal(teamQualifies({ itRoles: 3 }, 3), true);
  assert.equal(teamQualifies({ itRoles: 1, sameRole: { title: 'Python Developer', positions: 3 } }, 3), true);
  assert.equal(teamQualifies({ itRoles: 2, sameRole: { title: 'Python Developer', positions: 2 } }, 3), false);
  assert.equal(teamQualifies(null, 3), false);
});

test('intent: one role for several people', () => {
  assert.equal(hiringIntent({ title: 'Python Developer', lob: 'Extended', itRoles: 1, sameRole: { title: 'Python Developer', positions: 4 } }), 'Hiring 4 × Python Developer');
  assert.equal(hiringIntent({ title: 'Python Developer', lob: 'Extended', itRoles: 5, sameRole: { title: 'Python Developer', positions: 4 } }), 'Hiring 5 IT roles');
});

test('a USA Extended Team lead with one role for 3 people stays Extended Team', () => {
  const lead = { lob: 'Extended', companyName: 'Acme', signals: { geography: 'USA', sourceTitle: 'Python Developer (Contract)' } };
  const roles = [{ title: 'Python Developer (Contract)' }];
  assert.equal(staffingInstead(lead, 1, roles, { title: 'Python Developer', positions: 3 }), false);
});

const teamLead = (openItRoles, extra = {}) => ({
  lob: 'Extended',
  intentSignal: 'Hiring 3 IT roles',
  signals: { tavilyUrl: 'https://job-boards.greenhouse.io/acme/jobs/1', geography: 'USA', openItRoles, ...extra },
});
const intentOf = (lead) => scoreLead(lead).breakdown[0]; // buying intent comes first (max 30)

test('Extended Team score: same role beats different roles; extras add up to 30', () => {
  const three = intentOf(teamLead({ itRoles: 3 }));
  const ten = intentOf(teamLead({ itRoles: 10 }));
  const same = intentOf(teamLead({ itRoles: 1, sameRole: { title: 'Python Developer', positions: 3 } }));
  assert.ok(three.points < ten.points && ten.points < same.points, `${three.points} ${ten.points} ${same.points}`);
  const all = intentOf(
    teamLead(
      { itRoles: 10, urgentRoles: 1, urgentWording: 'Immediate start', longOpenRoles: 2, longOpenDays: 90, itLocations: 4 },
      { apollo: { company: { growth: { twelveMonths: 25 } } } }
    )
  );
  assert.equal(all.points, 30);
});

test('job wording: stock options are a benefit, "direct hire only" is direct hiring', () => {
  const result = classifyHiring({ title: 'Java Developer (Contract)', text: 'Direct hire only. Stock options for all employees.', contract: true });
  assert.ok(result.benefits.includes('Stock options / equity'));
  assert.ok(result.directSignals.includes('Direct hire only'));
});

test('freelance and project-based engagements are contract postings', () => {
  assert.equal(contractPosting({ title: 'Python Developer', text: 'This is a project-based engagement of 4 months.' }), true);
  assert.equal(contractPosting({ title: 'Data Engineer', facts: [{ label: 'Employment type', value: 'Project-based' }] }), true);
  assert.equal(contractPosting({ title: 'Data Engineer', text: 'A full-time role on our data team.' }), false);
});

const { teamOutsideHelp } = require('../src/lib/hiringSignals');
test('Extended Team needs outside help: contract roles or vendor wording, not long-open roles', () => {
  assert.equal(teamOutsideHelp({ itRoles: 10, contractRoles: 0, vendorRoles: 0, longOpenRoles: 2 }), null);
  assert.equal(teamOutsideHelp({ itRoles: 10, contractRoles: 2, vendorRoles: 0 }), '2 contract IT roles');
  assert.match(teamOutsideHelp({ itRoles: 4, contractRoles: 0, vendorRoles: 1, outsideHelp: 'C2C accepted' }), /C2C accepted/);
  assert.equal(teamOutsideHelp(null), null);
});

const { extendedProspect } = require('../src/lib/hiringSignals');

test('an IT Staffing company with a team of IT roles and outside help is also an Extended Team prospect (2026-12-13)', () => {
  assert.deepEqual(extendedProspect({ itRoles: 5, contractRoles: 2, vendorRoles: 0 }, null), {
    reason: '5 IT roles open · 2 contract IT roles',
    itRoles: 5,
    outsideHelp: '2 contract IT roles',
  });
  assert.equal(extendedProspect({ itRoles: 1, sameRole: { title: 'QA Engineer', positions: 4 }, contractRoles: 1 }, null).reason, 'one role for 4 people · 1 contract IT role');
  // Too few roles, direct hires only, or a software company: not a prospect.
  assert.equal(extendedProspect({ itRoles: 2, contractRoles: 2 }, null), null);
  assert.equal(extendedProspect({ itRoles: 8, contractRoles: 0, vendorRoles: 0 }, null), null);
  assert.equal(extendedProspect({ itRoles: 8, contractRoles: 3 }, 'software / SaaS company ("payment platform")'), null);
  assert.equal(extendedProspect(null, null), null);
});

const { indiaHiring } = require('../src/lib/hiringSignals');
test('a company with open IT roles in India has its own offshore team (Allwyn, 2026-12-14)', () => {
  assert.equal(indiaHiring({ itRoles: 7, indiaItRoles: 2, indiaTitles: ['Test Automation Engineer (Offshore)', 'Senior- Full-Stack Software Engineer'] }), 'hiring its own IT team in India: 2 open IT roles there, e.g. Test Automation Engineer (Offshore)');
  assert.equal(indiaHiring({ itRoles: 3, indiaItRoles: 0, indiaTitles: [] }), null);
  assert.equal(indiaHiring({ itRoles: 3 }), null);
  assert.equal(indiaHiring(null), null);
});

test('the job board reader counts IT roles in India only', async () => {
  const axios = require('axios');
  const { openItRoles } = require('../src/lib/jobBoard');
  const job = (title, location) => ({ title, location, descriptionPlain: '', jobUrl: `https://jobs.ashbyhq.com/india-test/${title.length}`, publishedAt: '2026-12-07' });
  const get = axios.get;
  axios.get = async () => ({ data: { jobs: [job('Test Automation Engineer (Offshore)', 'Benguluru India'), job('Accountant', 'Hyderabad, India'), job('API Developer', 'US Remote'), job('Data Engineer', 'Indianapolis, Indiana')] } });
  try {
    const counted = await openItRoles('https://jobs.ashbyhq.com/india-test');
    assert.equal(counted.indiaItRoles, 1);
    assert.deepEqual(counted.indiaTitles, ['Test Automation Engineer (Offshore)']);
  } finally {
    axios.get = get;
  }
});
