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
