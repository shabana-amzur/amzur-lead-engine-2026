// Clear intent lines (lib/jobIntent.js, lib/askIntent.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { hiringIntent, cleanJobTitle } = require('../src/lib/jobIntent');
const { linkedInIntent, contactIntent } = require('../src/lib/askIntent');

test('job posts: the full job title, the open IT roles for a team', () => {
  assert.equal(hiringIntent({ title: 'QA Automation Engineer at Syllo', company: 'Syllo', lob: 'Extended', itRoles: 9 }), 'Hiring 9 IT roles');
  assert.equal(hiringIntent({ title: 'Software Engineering in Test II, (SDET II)', company: 'Quince', lob: 'Extended', itRoles: 12 }), 'Hiring 12 IT roles');
  // Not counted: the job title.
  assert.equal(hiringIntent({ title: 'Forward Deployed Engineer', company: 'Camunda', lob: 'Extended' }), 'Hiring Forward Deployed Engineer');
  assert.equal(hiringIntent({ title: 'Job Application for Manager, SAP Business Systems at NineDot Energy', company: 'NineDot Energy', lob: 'Staffing' }), 'Hiring Manager, SAP Business Systems');
  assert.equal(hiringIntent({ title: 'Senior Java Developer (Contract)', company: 'Acme', lob: 'Staffing' }), 'Hiring Senior Java Developer (Contract)');
  assert.equal(cleanJobTitle('Senior Cloud Engineer (Java & AWS) (Remote, Full-Time) [AS314]'), 'Senior Cloud Engineer (Java & AWS)');
  assert.equal(cleanJobTitle('Senior Software Engineer (.NET) - Spry Methods', 'Spry Methods'), 'Senior Software Engineer (.NET)');
  assert.equal(cleanJobTitle('Octopus Energy Group - Senior Software Engineer (Python ...', 'Octopus Energy Group'), 'Senior Software Engineer (Python)');
  assert.equal(cleanJobTitle('Senior Application Developer 809'), 'Senior Application Developer');
});

test('LinkedIn asks and website enquiries name the service asked for', () => {
  assert.equal(linkedInIntent({ lob: 'Application Development', text: 'Looking for a Professional Software Development Company!' }), 'Asked on LinkedIn for Custom Software Development');
  assert.equal(linkedInIntent({ lob: 'ERP', text: 'Can anyone recommend a partner for our NetSuite to Shopify integration?' }), 'Asked on LinkedIn for NetSuite Integration');
  assert.equal(contactIntent({ lob: 'ERP', message: 'We need help implementing NetSuite for our distribution business' }), 'Contacted Amzur about Oracle NetSuite Implementation');
  assert.equal(contactIntent({ lob: null, message: 'hello' }), 'Contacted Amzur through the website');
});

test('Extended Team leads give the number of IT roles and how many are Forward Deployed Engineers', () => {
  const roles = [
    { title: 'Forward Deployed Engineer (AI Solutions) - UKI Market' },
    { title: 'Forward Deployed Engineering (FDE) Lead, AMER' },
    { title: 'Senior Software Engineer' },
  ];
  assert.equal(hiringIntent({ title: 'Senior Software Engineer', company: 'Aircall.io', lob: 'Extended', itRoles: 23, roles }), 'Hiring 23 IT roles (2 FDE)');
  // One FDE role is not called out; IT Staffing leads keep the job title.
  assert.equal(hiringIntent({ title: 'Senior Software Engineer', lob: 'Extended', itRoles: 9, roles: roles.slice(1) }), 'Hiring 9 IT roles');
  assert.equal(hiringIntent({ title: 'Senior Software Engineer', lob: 'Staffing', itRoles: 9, roles }), 'Hiring Senior Software Engineer · 9 open IT roles');
});
