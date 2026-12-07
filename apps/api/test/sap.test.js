const test = require('node:test');
const assert = require('node:assert/strict');
const { sapNeed, sapRole, outOfScopeNeed, classifyLinkedInPost } = require('../src/lib/linkedinFilters');

// Amzur doesn't do SAP (user, 2026-12-07: "we dont do SAP related offerings, ignore leads related to this").
test('SAP work is out of scope', () => {
  assert.equal(outOfScopeNeed('Looking for an SAP S/4HANA implementation partner'), 'SAP work (not an Amzur service)');
  assert.ok(sapNeed('RFP: SAP support services'));
  assert.ok(sapNeed('Need help with our current SAP system'));
  assert.ok(sapNeed('SuccessFactors rollout partner wanted'));
  assert.ok(sapNeed('S/4HANA migration consultants needed'));
});

test('moving off SAP, NetSuite work and look-alikes are kept', () => {
  assert.equal(outOfScopeNeed('We are replacing our legacy SAP ECC with a new ERP'), null);
  assert.equal(outOfScopeNeed('Moving off SAP to NetSuite'), null);
  assert.equal(outOfScopeNeed('Tickets at the SAP Center'), null);
  assert.equal(outOfScopeNeed('Need a developer asap for an app build'), null);
  assert.equal(outOfScopeNeed('Looking for ERP implementation partner'), null);
});

test('SAP roles are judged on the title', () => {
  assert.ok(sapRole('SAP Basis Consultant'));
  assert.ok(sapRole('Senior ABAP Developer'));
  assert.ok(sapRole('Manager, SAP Business Systems'));
  assert.equal(sapRole('Senior Software Engineer'), false);
  assert.equal(sapRole('Forward Deployed Engineer'), false);
});

test('a LinkedIn post asking for an SAP partner is not a lead', () => {
  const post = 'https://www.linkedin.com/posts/someone_sap-activity-7530000000000000000-abcd';
  const verdict = classifyLinkedInPost(post, 'Looking for an SAP Implementation Partner in Kenya! We are actively seeking an SAP partner for our S/4HANA rollout.');
  assert.equal(verdict.ok, false);
});
