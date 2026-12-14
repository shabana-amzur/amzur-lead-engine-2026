// Amzur's ERP work is NetSuite only (user, 2026-12-14: "We only do NetSuite ERPs").
const test = require('node:test');
const assert = require('node:assert/strict');
const { classifyLinkedInPost, otherErpNeed, otherErpsNamed } = require('../src/lib/linkedinFilters');
const { servicesForRoles, skillsFromJobs } = require('../src/lib/fundedCompanies');

const post = (text) => classifyLinkedInPost('https://www.linkedin.com/posts/someone_ask-activity-7530000000000000000-abcd', text);

test('LinkedIn asks for another ERP system are skipped', () => {
  for (const text of [
    'Can anyone recommend a Microsoft Dynamics 365 Business Central implementation partner for our company?',
    'Can anyone recommend an Odoo implementation partner for our manufacturing business?',
    'Can anyone recommend a Sage Intacct consultant to support our finance team?',
    'Looking for recommendations for a Workday implementation partner.',
    'Can anyone recommend an Epicor ERP consultant?',
    'Can anyone recommend an ERP implementation partner for Oracle Fusion?',
    'We are migrating from Sage 100 to Dynamics 365. Can anyone recommend a Dynamics 365 implementation partner?',
    'We are rolling out Odoo across three sites. Can anyone recommend an implementation partner?',
    'We need a new ERP and have chosen Business Central. Can anyone recommend a Business Central implementation partner?',
  ]) {
    const verdict = post(text);
    assert.equal(verdict.ok, false, text);
    assert.match(verdict.reason, /only does NetSuite ERP/, text);
  }
});

test('NetSuite, moving off another ERP, and no system chosen yet are kept', () => {
  for (const text of [
    'Can anyone recommend a NetSuite implementation partner?',
    'We are on Dynamics GP and want to move to NetSuite. Can anyone recommend an implementation partner?',
    'We have outgrown QuickBooks. Can anyone recommend an ERP implementation partner?',
    'We are moving off Sage 100. Can anyone recommend an ERP implementation partner?',
    'We run Odoo today and are looking for a new ERP. Can anyone recommend an ERP implementation partner?',
    'Can anyone recommend a partner to compare NetSuite, Odoo and Dynamics 365 for our ERP?',
    'Can anyone recommend an ERP partner? We are deciding between Odoo and Acumatica.',
    'Can anyone recommend a software development company to build a mobile app connected to Dynamics 365?',
  ]) assert.deepEqual([text, post(text).ok, post(text).reason], [text, true, undefined]);
});

test('look-alike words, contract people and comparisons are not another ERP need', () => {
  for (const text of [
    'Help with team dynamics and market dynamics',
    'Sage advice on cloud migration wanted',
    'Support for our team every workday',
    'Dynamics 365 CRM consultant',
    'Dynamics 365 Developer (Contract)',
    'Should we pick Odoo or Dynamics 365?',
    'Acme to replace its legacy Dynamics NAV',
    'Acme moves from Workday to NetSuite',
  ]) assert.equal(otherErpNeed(text), null, text);
  assert.equal(otherErpNeed('Acme selects Workday for finance'), 'Workday');
  assert.deepEqual(otherErpsNamed('Dynamics 365 and Sage Intacct'), ['Dynamics', 'Sage']);
});

test('funded companies: only NetSuite or open ERP roles are filed under ERP', () => {
  const engineer = { title: 'Software Engineer' };
  // Conduct (2026-12-14): SAP jobs put it under ERP.
  const conduct = servicesForRoles([{ title: 'Product Engineer' }, { title: 'SAP Engineer' }, { title: 'SAP Solutions Engineer' }, { title: 'Platform Engineer' }]);
  assert.notEqual(conduct.lob, 'ERP');
  assert.ok(!conduct.services.some((s) => s.lob === 'ERP'));
  assert.notEqual(servicesForRoles([{ title: 'Dynamics 365 Developer' }, { title: 'Workday Analyst' }, engineer]).lob, 'ERP');
  assert.notEqual(servicesForRoles([{ title: 'ERP Analyst', text: 'You will own our Workday and SAP systems' }, { title: 'ERP Developer', text: 'Odoo' }]).lob, 'ERP');
  assert.equal(servicesForRoles([{ title: 'SAP Engineer' }, { title: 'Workday Analyst' }]).lob, null);
  assert.equal(servicesForRoles([{ title: 'NetSuite Developer' }, { title: 'ERP Analyst', text: 'NetSuite; moving off SAP' }, engineer]).lob, 'ERP');
  assert.equal(servicesForRoles([{ title: 'ERP Analyst' }, { title: 'ERP Manager' }]).lob, 'ERP');
  assert.equal(skillsFromJobs([{ title: 'SAP Engineer' }])[0].lob, null);
});
