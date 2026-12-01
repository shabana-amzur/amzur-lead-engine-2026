// Leads mapped to the services on amzur.com's Services menu (2026-12-02).
const test = require('node:test');
const assert = require('node:assert/strict');
const { websiteServiceOf } = require('../src/lib/websiteServices');
const { matchLob } = require('../src/lib/lineOfBusiness');

const lead = (lob, headline) => ({ lob, signals: { requirement: { headline } } });
const service = (lob, headline) => (websiteServiceOf(lead(lob, headline)) || {}).name || null;

test('NetSuite needs map to the specific NetSuite service', () => {
  assert.equal(service('ERP', 'We need to migrate our data from QuickBooks to NetSuite'), 'NetSuite Data Migration');
  assert.equal(service('ERP', 'Connect Shopify to our 3PL warehouse through NetSuite'), 'NetSuite Integration');
  assert.equal(service('ERP', 'Already using NetSuite, need customisation and an approval matrix'), 'NetSuite Customization');
  assert.equal(service('ERP', 'Hiring a SuiteScript developer'), 'SuiteApp Development');
  assert.equal(service('ERP', 'We need an ERP system for our construction business, implementation this quarter'), 'Oracle NetSuite Implementation');
  assert.equal(service('ERP', 'Hiring NetSuite Administrator'), 'NetSuite Support Services');
});

test('Cloud, managed IT and AI needs map to their website services', () => {
  assert.equal(service('Cloud', 'Hiring QA Automation Engineer'), 'Managed Testing Services');
  assert.equal(service('Cloud', 'Looking for a managed service provider for 24x7 monitoring'), 'Managed Infrastructure Services');
  assert.equal(service('Cloud', 'Seeking a partner to migrate to AWS from our data centre'), 'Cloud Migration');
  assert.equal(service('AI', 'Need a computer vision partner for visual inspection on our line'), 'Computer Vision');
  assert.equal(service('AI', 'Looking for help with our AI strategy and use cases'), 'AI Strategy and Consulting');
  assert.equal(service('Application Development', 'Looking for a team to build our MVP'), 'MVP Development');
});

test('Services without a website page get none', () => {
  assert.equal(service('Staffing', 'Hiring a contract DevOps engineer'), null);
});

test('Website-service words pick the right line of business', () => {
  assert.equal(matchLob('Computer vision and deep learning engineer'), 'AI');
  assert.equal(matchLob('SuiteScript developer'), 'ERP');
  assert.equal(matchLob('cloud-native serverless platform'), 'Cloud');
});
