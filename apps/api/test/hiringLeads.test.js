// A job posting is only an IT Staffing / Extended Team lead (2026-12-03).
const test = require('node:test');
const assert = require('node:assert/strict');
const { isItRole } = require('../src/lib/staffing');
const { validateSearch } = require('../src/lib/searchValidation');
const { inTargetRegion } = require('../src/lib/leadVisibility');

test('IT job titles', () => {
  for (const title of ['Senior Site Reliability Engineer', 'QA Automation Engineer', 'Senior MLOps Engineer', 'Analytics Engineer', 'Director, SAP SCM', 'NetSuite Administrator']) {
    assert.equal(isItRole(title), true, title);
  }
  for (const title of ['Production Planner', 'Manager, Procurement Operations', 'Revenue Cycle Management (RCM) Analyst', 'Controls and Automation Engineer', 'Senior Accounts Payable Analyst', 'Supply Chain Analyst']) {
    assert.equal(isItRole(title), false, title);
  }
});

test('job board searches are IT Staffing / Extended Team only', () => {
  const search = { kind: 'jobs', intent: 'Hiring ERP people', query: 'site:greenhouse.io "ERP Analyst" OR "Java Developer"' };
  assert.ok(validateSearch({ ...search, lob: 'ERP' }).errors.some((e) => /hiring signal/.test(e)));
  assert.deepEqual(validateSearch({ ...search, lob: 'Staffing' }).errors, []);
  assert.deepEqual(validateSearch({ ...search, lob: 'Extended' }).errors, []);
});

test('a job posting filed under a service is hidden', () => {
  const lead = (lob) => ({ companyName: 'Acme Foods', lob, industry: 'Manufacturing', signals: { tavilyUrl: 'https://job-boards.greenhouse.io/acme/jobs/1', geography: 'USA' } });
  assert.equal(inTargetRegion(lead('ERP')), false);
  assert.equal(inTargetRegion(lead('Staffing')), true);
});

test('a software company asking for an MVP / product partner stays a lead only above $10M revenue', () => {
  const { techCompanyReason } = require('../src/lib/techCompany');
  const lead = (revenue, extra = {}) => ({
    companyName: 'Acme SaaS',
    industry: 'Technology',
    revenue,
    signals: { sourceTitle: 'Acme SaaS seeks a development partner to build its MVP for enterprise customers', company: { linkedinIndustry: 'Software Development' }, ...extra },
  });
  assert.equal(techCompanyReason(lead(25e6)), null);
  assert.ok(techCompanyReason(lead(5e6)));
  assert.ok(techCompanyReason(lead(null)));
  // A job advert is not an ask.
  assert.ok(techCompanyReason(lead(25e6, { tavilyUrl: 'https://job-boards.greenhouse.io/acme/jobs/1' })));
  // Funding news alone is not an ask.
  assert.ok(techCompanyReason({ ...lead(25e6), signals: { sourceTitle: 'Acme SaaS raises $20M Series B', company: { linkedinIndustry: 'Software Development' } } }));
});

test('LinkedIn asks: from $1M revenue, no upper limit; other leads keep their band', () => {
  const { checkIcp } = require('../src/lib/icp');
  const size = (lead) => checkIcp(lead).checks.size.status;
  const ask = (revenue, employees = null) => ({ companyName: 'Acme Foods', lob: 'Application Development', revenue, employees, signals: { leadType: 'linkedin_post' } });
  assert.equal(size(ask(2e6)), 'match');
  assert.equal(size(ask(800e6)), 'match');
  assert.equal(size(ask(500e3)), 'outside');
  assert.match(checkIcp(ask(500e3)).checks.size.reason, /\$500K is below \$1M/);
  assert.equal(size(ask(null, 12)), 'match');
  assert.equal(size(ask(null, 3)), 'outside');
  assert.equal(size(ask(null, null)), 'unknown');
  assert.equal(checkIcp(ask(2e6)).sizeBand, '$1M+ revenue (LinkedIn asks)');
  // Not a LinkedIn ask: the usual band applies.
  const rfp = { companyName: 'Acme Foods', lob: 'Application Development', revenue: 2e6, signals: { sourceTitle: 'RFP for a customer portal' } };
  assert.equal(size(rfp), 'outside');
  assert.match(checkIcp(rfp).sizeBand, /\$10M/);
});
