const test = require('node:test');
const assert = require('node:assert/strict');
const { fundingFromHeadline } = require('../src/lib/fundedCompanies');

test('funding headlines parse with the shared company-name reader', () => {
  assert.deepEqual(fundingFromHeadline('Quantum software startup Q-CTRL raises $50M Series B'), { company: 'Q-CTRL', round: 'Series B', amount: '$50M' });
});

const { softwareCompanyReason } = require('../src/lib/techCompany');
const co = (company, extra = {}) => ({ signals: { company, ...extra } });

test('software / SaaS companies are recognised for the Extended Team rule', () => {
  assert.ok(softwareCompanyReason(co({ description: 'Benchling is the AI platform for biotech R&D.' })));
  assert.ok(softwareCompanyReason(co({ linkedinIndustry: 'Software Development' })));
  assert.ok(softwareCompanyReason(co({ aiIndustry: 'Software / internet product company: Digital identity verification' })));
  assert.ok(softwareCompanyReason(co({}, { eligibility: { buyerKind: 'software_company' } })));
  assert.ok(softwareCompanyReason(co({ linkedinIndustry: 'Insurance' }, { apollo: { company: { industry: 'computer software' } } })));
  // Not software: an insurer, a manufacturer, an energy company.
  assert.equal(softwareCompanyReason(co({ linkedinIndustry: 'Insurance', aiIndustry: 'Other industry: Insurance' })), null);
  assert.equal(softwareCompanyReason(co({ linkedinIndustry: 'Machinery Manufacturing', description: 'A leading supplier of power and energy technology solutions.' })), null);
  assert.equal(softwareCompanyReason(co({ linkedinIndustry: 'utilities', aiIndustry: 'Other industry: clean energy technology' })), null);
});
