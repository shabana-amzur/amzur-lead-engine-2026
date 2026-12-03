// NetSuite hiring signals (lib/netsuiteHiring.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { NETSUITE_TITLE, netsuiteRole, statusByRules, isNetSuiteHiringLead, nextAction } = require('../src/lib/netsuiteHiring');
const { inTargetRegion } = require('../src/lib/leadVisibility');
const { validateSearch } = require('../src/lib/searchValidation');
const { websiteServiceOf } = require('../src/lib/websiteServices');

test('job titles that name NetSuite', () => {
  for (const t of ['NetSuite Administrator', 'Sr. Netsuite Developer', 'SuiteScript Developer', 'SuiteCloud Engineer', 'Business Systems Analyst – NetSuite']) assert.ok(NETSUITE_TITLE.test(t), t);
  for (const t of ['ERP Analyst', 'Production Planner', 'Senior Software Engineer']) assert.equal(NETSUITE_TITLE.test(t), false, t);
});

test('role → Amzur service (the spec mapping)', () => {
  const service = (title) => netsuiteRole(title).service;
  assert.equal(service('NetSuite Administrator'), 'NetSuite Support Services');
  assert.equal(service('NetSuite Support Specialist'), 'NetSuite Support Services');
  assert.equal(service('NetSuite Developer'), 'NetSuite Customization');
  assert.equal(service('SuiteScript Developer'), 'NetSuite Customization');
  assert.equal(service('NetSuite Functional Consultant'), 'Oracle NetSuite Implementation');
  assert.equal(service('NetSuite Implementation Consultant'), 'Oracle NetSuite Implementation');
  assert.equal(service('NetSuite Project Manager'), 'Oracle NetSuite Implementation');
  assert.equal(service('NetSuite Integration Developer'), 'NetSuite Integration');
  assert.equal(service('NetSuite Solution Architect'), 'ERP Advisory & Consulting');
  assert.equal(service('NetSuite Data Migration Specialist'), 'NetSuite Data Migration');
  assert.equal(service('NetSuite ERP Manager'), 'NetSuite Consulting');
  assert.equal(service('NetSuite Business Analyst'), 'NetSuite Consulting');
});

test('existing user or adopting, from the job text (not the title)', () => {
  assert.equal(statusByRules('You will lead our migration from QuickBooks to NetSuite ahead of go-live.').status, 'adopting');
  assert.equal(statusByRules('Own the NetSuite implementation for our new subsidiary.').status, 'adopting');
  assert.equal(statusByRules('Administer and enhance our NetSuite environment.').status, 'existing');
  assert.equal(statusByRules('5+ years of NetSuite implementation experience required.').status, 'unclear');
  assert.equal(statusByRules('').status, 'unclear');
});

test('next step', () => {
  assert.match(nextAction({ status: 'adopting', netsuiteRoles: 1, roleType: 'Implementation' }), /implementing NetSuite/);
  assert.match(nextAction({ status: 'existing', netsuiteRoles: 3, roleType: 'Development' }), /3 NetSuite roles/);
});

test('a NetSuite job under NetSuite ERP is shown; other ERP jobs are not', () => {
  const lead = (title, extra = {}) => ({
    companyName: 'Acme Foods',
    lob: 'ERP',
    industry: 'Manufacturing',
    signals: { tavilyUrl: 'https://job-boards.greenhouse.io/acme/jobs/1', geography: 'USA', sourceTitle: title, ...extra },
  });
  assert.equal(isNetSuiteHiringLead(lead('NetSuite Administrator')), true);
  assert.equal(inTargetRegion(lead('NetSuite Administrator')), true);
  assert.equal(inTargetRegion(lead('Production Planner')), false);
  const mapped = lead('NetSuite Administrator', { netsuiteHiring: { service: 'NetSuite Support Services' } });
  assert.equal(websiteServiceOf(mapped).name, 'NetSuite Support Services');
});

test('NetSuite job searches may be filed under NetSuite ERP', () => {
  const search = { kind: 'jobs', lob: 'ERP', intent: 'NetSuite hiring signal' };
  assert.deepEqual(validateSearch({ ...search, query: 'site:greenhouse.io "NetSuite Administrator"' }).errors, []);
  assert.ok(validateSearch({ ...search, query: 'site:greenhouse.io "ERP Analyst"' }).errors.length);
});

test('job title without the company or location', () => {
  const { cleanJobTitle } = require('../src/lib/netsuiteHiring');
  assert.equal(cleanJobTitle('Job Application for NetSuite Administrator at Pacific Fusion', 'Pacific Fusion'), 'NetSuite Administrator');
  assert.equal(cleanJobTitle('Cologix - NetSuite Developer', 'Cologix'), 'NetSuite Developer');
  assert.equal(cleanJobTitle('Netsuite Systems Manager | EST United States | Remote', 'Grafana Labs'), 'Netsuite Systems Manager');
});
