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

test('recommended service follows the LOB; custom-software asks map to Custom Software Development', () => {
  const { LOB_SERVICES } = require('../src/config/lobServices');
  assert.equal(LOB_SERVICES.ERP, 'NetSuite & ERP Services');
  assert.equal(LOB_SERVICES.Staffing, 'IT Staffing');
  assert.equal(LOB_SERVICES.Extended, 'Extended Team');
  const ask = { lob: 'Application Development', signals: { sourceTitle: 'Looking for Recommendations for a custom EMR dev company' } };
  assert.equal(websiteServiceOf(ask).name, 'Custom Software Development');
});

test('Software Solutions: the five amzur.com categories', () => {
  const name = (t) => websiteServiceOf({ lob: 'Application Development', signals: { sourceTitle: t } })?.name;
  assert.equal(name('Need an MVP built for our startup'), 'MVP Development');
  assert.equal(name('Looking for a software product development company'), 'Software Product Development & Engineering');
  assert.equal(name('Looking for a product engineering partner for our SaaS platform'), 'Digital Product Engineering');
  assert.equal(name('Looking for a custom software development partner'), 'Custom Software Development');
  assert.equal(websiteServiceOf({ lob: 'Legacy Modernization', signals: { sourceTitle: 'Planning to move our monolith to microservices, legacy code refactoring' } })?.name, 'Legacy Application Modernization');
});

test('secondary services: only with evidence, never on job postings', () => {
  const { secondaryServicesOf } = require('../src/lib/websiteServices');
  const names = (lead) => secondaryServicesOf(lead).map((s) => s.name);
  // Rebuild an old system and connect it to NetSuite: Legacy main, NetSuite Integration as well.
  assert.deepEqual(names({ lob: 'Legacy Modernization', signals: { linkedinPost: { text: 'Looking for a partner to rewrite our legacy order system and integrate it with NetSuite.' } } }), ['NetSuite Integration']);
  // A passing "integrate" without NetSuite / ERP adds nothing from ERP.
  assert.deepEqual(names({ lob: 'Application Development', signals: { linkedinPost: { text: 'Looking for a custom EMR dev company that can integrate with labs and pharmacies.' } } }), []);
  // Job postings and hiring leads: none.
  assert.deepEqual(names({ lob: 'ERP', signals: { tavilyUrl: 'https://jobs.lever.co/acme/1', sourceTitle: 'NetSuite Developer, data migration and AWS integrations' } }), []);
  assert.deepEqual(names({ lob: 'Extended', signals: { sourceTitle: 'Building our MVP on AWS' } }), []);
});

test('NetSuite intent: the full NetSuite job title and NetSuite roles, not IT roles', () => {
  const { netsuiteIntent } = require('../src/lib/netsuiteHiring');
  assert.equal(netsuiteIntent('Senior Software Engineer, NetSuite', 'Fictiv', 2), 'Hiring Senior Software Engineer, NetSuite · 2 open NetSuite roles');
  assert.equal(netsuiteIntent('Job Application for NetSuite Administrator at Pacific Fusion', 'Pacific Fusion', 1), 'Hiring NetSuite Administrator');
});
