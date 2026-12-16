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

test('acquisition news: "AI-assisted ... platform" companies are software companies (Medallion, user 2026-12-15)', () => {
  assert.ok(softwareCompanyReason(co({ linkedinIndustry: 'Hospitals and Health Care', description: 'Medallion is the only AI-assisted credentialing and enrollment platform with expert oversight — built to deliver speed and accuracy at scale.' })));
  assert.ok(softwareCompanyReason(co({ description: 'An AI-powered revenue cycle platform for hospitals.' })));
  // A hospital or distributor that only mentions AI stays a buyer.
  assert.equal(softwareCompanyReason(co({ linkedinIndustry: 'Hospitals and Health Care', description: 'A community hospital network serving Ohio since 1920.' })), null);
  assert.equal(softwareCompanyReason(co({ linkedinIndustry: 'Wholesale', description: 'A food distributor using AI-powered forecasting across 40 warehouses.' })), null);
});

test('Extended Team: small software companies count, large or unknown-size ones do not', () => {
  const { extendedSoftwareReason } = require('../src/lib/techCompany');
  const software = (employees) => ({ signals: { company: { linkedinIndustry: 'Software Development', ...(employees ? { employees } : {}) } } });
  assert.equal(extendedSoftwareReason(software(120)), null);
  assert.match(extendedSoftwareReason(software(2500)), /2,500 employees/);
  assert.match(extendedSoftwareReason(software(null)), /size unknown/);
  assert.equal(extendedSoftwareReason({ signals: { company: { linkedinIndustry: 'Manufacturing', employees: 5000 } } }), null);
});
