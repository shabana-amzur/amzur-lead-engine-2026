// Distinct job titles (user, 2026-12-08: "switch to distinct titles"): the same
// role posted in several cities counts once; seniority and team stay distinct.
const test = require('node:test');
const assert = require('node:assert/strict');
const { roleKey, distinctRoles } = require('../src/lib/distinctRoles');
const { itJobs } = require('../src/lib/fundedCompanies');

test('Location and employment qualifiers are dropped from a title', () => {
  assert.equal(roleKey('Senior Software Engineer (Oakland, CA Office)', 'Oakland, CA'), roleKey('Senior Software Engineer - Remote', 'Remote US'));
  assert.equal(roleKey('Sr. Data Engineer, London', 'London'), 'senior data engineer');
  assert.equal(roleKey('Backend Engineer (Czechia - b2b contract)', 'Prague'), 'backend engineer');
  assert.equal(roleKey('DevOps Engineer | EMEA', ''), 'devops engineer');
});

test('Seniority and team qualifiers keep roles apart', () => {
  assert.notEqual(roleKey('Software Engineer II'), roleKey('Software Engineer III'));
  assert.notEqual(roleKey('Senior Software Engineer'), roleKey('Staff Software Engineer'));
  assert.notEqual(roleKey('Backend Engineer, Payments'), roleKey('Backend Engineer, Identity'));
});

test('Postings are grouped into distinct roles with their locations', () => {
  const roles = distinctRoles([
    { title: 'Data Engineer', location: 'Austin, TX', url: 'a' },
    { title: 'Data Engineer', location: 'Denver, CO', url: 'b' },
    { title: 'Data Engineer - Remote', location: 'Remote', url: 'c' },
    { title: 'Senior Data Engineer', location: 'Austin, TX', url: 'd' },
  ]);
  assert.equal(roles.length, 2);
  assert.equal(roles[0].postings, 3);
  assert.deepEqual(roles[0].locations, ['Austin, TX', 'Denver, CO', 'Remote']);
  assert.equal(roles[0].urls[0], 'a');
});

test('Funded companies count distinct IT roles', () => {
  const jobs = [
    { title: 'Software Engineer', location: 'NYC' },
    { title: 'Software Engineer', location: 'San Francisco' },
    { title: 'Software Engineer (Remote)', location: 'Remote' },
    { title: 'Account Executive', location: 'NYC' },
  ];
  const it = itJobs(jobs);
  assert.equal(it.length, 1);
  assert.equal(it[0].postings, 3);
  assert.equal(itJobs(jobs, { distinct: false }).length, 3);
});
