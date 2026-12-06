// IT services firms and big-tech units are not leads; software / SaaS product
// companies are (lib/techCompany.js; 2026-12-03, SaaS allowed again 2026-12-06).
const test = require('node:test');
const assert = require('node:assert/strict');
const { techCompanyReason } = require('../src/lib/techCompany');

const lead = (industry, company = {}, extra = {}) => ({ industry, signals: { company, ...extra } });

test('IT services, consulting and staffing firms are removed (competitors)', () => {
  assert.ok(techCompanyReason(lead('Other', { linkedinIndustry: 'IT Services and IT Consulting' })));
  assert.ok(techCompanyReason(lead('Other', { linkedinIndustry: 'Information Technology & Services' })));
  assert.ok(techCompanyReason(lead('Other', { aiIndustry: 'IT services / consulting firm: software development' })));
  assert.ok(techCompanyReason(lead('Other', { linkedinDescription: 'ELEKS, a trusted partner for guaranteed software engineering excellence' })));
  assert.ok(techCompanyReason(lead('Other', { description: 'Coderio is a nearshore software development company serving US clients.' })));
});

test('software / SaaS product companies are kept (user, 2026-12-06: "we can consider SaaS companies")', () => {
  assert.equal(techCompanyReason(lead('Other', { linkedinIndustry: 'Software Development' })), null);
  assert.equal(techCompanyReason(lead('Other', { linkedinIndustry: 'Technology, Information and Internet' })), null);
  assert.equal(techCompanyReason(lead('Technology')), null);
  assert.equal(techCompanyReason(lead('Other', { aiIndustry: 'Software / internet product company: Design software' })), null);
  assert.equal(techCompanyReason(lead('Other', { linkedinDescription: "Today's leading companies trust Twilio's Customer Engagement Platform" })), null);
  assert.equal(techCompanyReason(lead('Other', { description: 'Petual is an AI-powered audit and compliance platform that helps teams.' })), null);
  // Job ads mentioning software engineering or IT services don't make a company an IT firm.
  assert.equal(techCompanyReason(lead('Other', {}, { searchContext: 'Join our software engineering team; you will work with our IT services group' })), null);
});

test('the eligibility agent: IT services firms and big-tech units are removed, software companies kept (2026-12-06)', () => {
  const withKind = (buyerKind, extra = {}) => ({ companyName: 'X', industry: 'Other', signals: { company: {}, eligibility: { buyerKind }, ...extra } });
  assert.match(techCompanyReason(withKind('it_services')), /IT services/);
  assert.match(techCompanyReason(withKind('big_tech')), /big technology group/);
  assert.equal(techCompanyReason(withKind('software_company')), null);
  assert.equal(techCompanyReason(withKind('other_business')), null);
  // Website enquiries and LinkedIn asks are never checked.
  assert.equal(techCompanyReason(withKind('it_services', { leadType: 'linkedin_post' })), null);
  assert.equal(techCompanyReason(lead('Other', { linkedinIndustry: 'IT Services and IT Consulting' }, { leadType: 'inbound_form' })), null);
});
