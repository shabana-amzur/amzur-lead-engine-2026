// IT and software companies are not leads (lib/techCompany.js, 2026-12-03).
const test = require('node:test');
const assert = require('node:assert/strict');
const { techCompanyReason } = require('../src/lib/techCompany');

const lead = (industry, company = {}, extra = {}) => ({ industry, signals: { company, ...extra } });

test('Software, internet and IT services companies are removed', () => {
  assert.ok(techCompanyReason(lead('Other', { linkedinIndustry: 'Software Development' })));
  assert.ok(techCompanyReason(lead('Other', { linkedinIndustry: 'IT Services and IT Consulting' })));
  assert.ok(techCompanyReason(lead('Other', { linkedinIndustry: 'Technology, Information and Internet' })));
  assert.ok(techCompanyReason(lead('Technology')));
  assert.ok(techCompanyReason(lead('Other', { description: 'Petual is an AI-powered audit and compliance platform that helps teams.' })));
  // A software company in a priority industry is removed by its LinkedIn industry.
  assert.ok(techCompanyReason(lead('Insurance', { linkedinIndustry: 'Software Development' })));
});

test('Industry companies, enquiries and LinkedIn asks are kept', () => {
  assert.equal(techCompanyReason(lead('Manufacturing', { linkedinIndustry: 'Machinery Manufacturing', description: 'Our SaaS platform for dealers' })), null);
  assert.equal(techCompanyReason(lead('Healthcare', { description: 'A health system with a patient platform for its clinics' })), null);
  assert.equal(techCompanyReason(lead('Other', { linkedinIndustry: 'Software Development' }, { leadType: 'inbound_form' })), null);
  assert.equal(techCompanyReason(lead('Other', {}, { leadType: 'linkedin_post', searchContext: 'looking for a dev partner for our SaaS' })), null);
  assert.equal(techCompanyReason(lead('Other', { linkedinIndustry: 'Food and Beverage Manufacturing' })), null);
});

test('Descriptions: platform / infrastructure / services wording counts only in the company description', () => {
  assert.ok(techCompanyReason(lead('Other', { linkedinDescription: "Today's leading companies trust Twilio's Customer Engagement Platform" })));
  assert.ok(techCompanyReason(lead('Other', { linkedinDescription: 'ELEKS, a trusted partner for guaranteed software engineering excellence' })));
  assert.ok(techCompanyReason(lead('Other', { linkedinIndustry: 'Social Networking Platforms' })));
  // A defense manufacturer hiring a cloud engineer: the job text doesn't make it a software company.
  assert.equal(techCompanyReason(lead('Other', { linkedinIndustry: 'Defense and Space Manufacturing' }, { searchContext: 'Cloud Engineer to run our cloud infrastructure and software engineering tools' })), null);
});

test('the eligibility agent finding a software company hides the lead like other software companies (RapidAI, 2026-12-06)', () => {
  const rapid = {
    companyName: 'RapidAI',
    industry: 'Medical Devices & Diagnostics',
    lob: 'Staffing',
    signals: { company: { linkedinIndustry: 'Medical Equipment Manufacturing' }, eligibility: { buyerKind: 'software_company' } },
  };
  assert.match(techCompanyReason(rapid), /eligibility agent: software company/);
  assert.equal(techCompanyReason({ ...rapid, signals: { ...rapid.signals, eligibility: { buyerKind: 'other_business' } } }), null);
  // LinkedIn asks are never checked.
  assert.equal(techCompanyReason({ ...rapid, signals: { ...rapid.signals, leadType: 'linkedin_post' } }), null);
});
