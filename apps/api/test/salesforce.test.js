// Amzur doesn't do Salesforce (user, 2026-12-07): roles and needs asking for it are ignored.
const test = require('node:test');
const assert = require('node:assert/strict');
const { salesforceRole, salesforceNeed, outOfScopeNeed } = require('../src/lib/linkedinFilters');

test('Salesforce roles are ignored, other IT roles are kept', () => {
  assert.equal(salesforceRole('Senior Salesforce Developer'), true);
  assert.equal(salesforceRole('SFDC Administrator'), true);
  assert.equal(salesforceRole('Forward Deployed Engineer (AI Solutions) - UKI Market'), false);
  assert.equal(salesforceRole('Senior Software Engineer'), false);
  // An investor or a building is not the platform.
  assert.equal(salesforceRole('Backed by Salesforce Ventures and Accel'), false);
  assert.equal(salesforceRole('Our office in Salesforce Tower'), false);
});

test('a Salesforce need is out of scope, NetSuite work that integrates with Salesforce is not', () => {
  assert.equal(outOfScopeNeed('Looking for a Salesforce implementation partner'), 'Salesforce work (not an Amzur service)');
  assert.equal(salesforceNeed('NetSuite to Salesforce integration'), false);
  assert.equal(outOfScopeNeed('NetSuite to Salesforce integration'), null);
});
