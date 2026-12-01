// Funded companies hiring IT roles: real funding headlines (Google News,
// 2026-12) and the parts of the pipeline that need no network.
const test = require('node:test');
const assert = require('node:assert/strict');
const f = require('../src/lib/fundedCompanies');
const { slugsFor } = require('../src/lib/jobBoard');

test('Company, round and amount come from the headline', () => {
  assert.deepEqual(f.fundingFromHeadline('Quantum software startup Q-CTRL raises $50M Series B'), { company: 'Q-CTRL', round: 'Series B', amount: '$50M' });
  assert.equal(f.fundingFromHeadline("China's Octopus Power raises $15M Series A from Midea").company, 'Octopus Power');
  assert.equal(f.fundingFromHeadline('Slovenian Sunrise Robotics Raises €34.5M Series A Led by Atomico').company, 'Sunrise Robotics');
  assert.equal(f.fundingFromHeadline('TELUS-Backed Taulia Raises $18M Series C Round').company, 'Taulia');
  assert.equal(f.fundingFromHeadline('Online estate planner Safewill raises $15 million Series C').company, 'Safewill');
  assert.equal(f.fundingFromHeadline('Egyptian Transport-Tech ‘Trella’ Raises $22M Series C').company, 'Trella');
  assert.equal(f.fundingFromHeadline('Egypt’s Trella Raises $22M In Pre-Series C Funding Round').round, 'Pre-Series C');
  assert.equal(f.fundingFromHeadline('Eight by Zero raises $3 mn in seed funding').company, 'Eight by Zero');
});

test('Headlines that are not a company raising money are dropped', () => {
  assert.equal(f.fundingFromHeadline('Zurich Insurance raises Beazley capital synergy forecast to nearly $2b'), null);
  assert.equal(f.fundingFromHeadline('Acme Ventures closes $200M Fund III'), null);
  assert.equal(f.fundingFromHeadline('Birmingham startup raises $90M Series B'), null);
  assert.equal(f.fundingFromHeadline('AI drug developer raises $5 billion in new round'), null);
  assert.equal(f.fundingFromHeadline('Acme announces new CEO'), null);
});

test('Board slugs use the full name only', () => {
  assert.deepEqual(slugsFor('Q-CTRL'), ['qctrl', 'q-ctrl']);
  assert.deepEqual(slugsFor('Isomorphic Labs Inc.'), ['isomorphiclabs', 'isomorphic-labs']);
});

test('Open IT roles map to Amzur services', () => {
  const jobs = f.itJobs([
    { title: 'Senior Software Engineer' },
    { title: 'Backend Engineer, Payments', text: '' },
    { title: 'Full Stack Developer' },
    { title: 'Account Executive' },
    { title: 'Software Engineering Intern' },
  ]);
  assert.equal(jobs.length, 3);
  // Three engineers at once: an extended team.
  assert.equal(f.servicesForRoles(jobs).lob, 'Offshore');
  // Two NetSuite roles: NetSuite & ERP services.
  assert.equal(f.servicesForRoles([{ title: 'NetSuite Developer' }, { title: 'NetSuite Administrator' }, { title: 'Software Engineer' }]).lob, 'ERP');
  assert.equal(f.servicesForRoles([{ title: 'Software Engineer' }, { title: 'Mobile Developer' }]).lob, 'Application Development');
  const skills = f.skillsFromJobs([{ title: 'Platform Engineer', text: 'AWS, Kubernetes and Terraform' }, { title: 'Data Engineer', text: 'Python on AWS' }]);
  assert.equal(skills[0].name, 'AWS');
  assert.equal(skills[0].roles, 2);
});
