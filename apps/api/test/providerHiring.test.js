// IT services firms named by the company profile on the job page (2026-12-14).
const test = require('node:test');
const assert = require('node:assert/strict');
const { providerJobReason, leadProviderJobReason } = require('../src/lib/providerHiring');

const ALLWYN = 'Allwyn Corporation (allwyncorp.com) is a private information technology & services company headquartered in Herndon, Virginia, United States. It focuses on business intelligence, consulting, and information technology.';

test('"information technology & services company" is an IT services firm, whatever the legal suffix (Allwyn)', () => {
  for (const companyName of ['Allwyn-corp', 'Allwyn Corp', 'Allwyn', 'Allwyn Corporation', 'Allwyn, Inc.']) {
    assert.match(providerJobReason({ companyName, title: 'API Developer', text: ALLWYN }) || '', /IT services/, companyName);
  }
  assert.match(providerJobReason({ companyName: 'Allwyn-corp', text: ALLWYN.replace('&', '&amp;') }) || '', /IT services/);
});

test('other companies are not caught by the looser name match', () => {
  for (const [companyName, text] of [
    ['Acme', 'Acme Corp is a hospital group. It uses information technology & services from many suppliers.'],
    ['Acme', 'Acme Health (acme.com) is a private hospital & health care company.'],
    ['Win', 'Allwyn is a private information technology & services company.'],
    ['Corp', 'Our customers trust us.'],
  ]) assert.equal(providerJobReason({ companyName, text }), null, `${companyName}: ${text}`);
});

test('a saved lead the eligibility check read as a software company is kept', () => {
  const lead = (signals) => ({ companyName: 'Acme', signals: { tavilyUrl: 'https://jobs.ashbyhq.com/acme/1', searchContext: 'Acme (acme.com) is a private information technology & services company.', ...signals } });
  assert.ok(leadProviderJobReason(lead({})));
  assert.equal(leadProviderJobReason(lead({ eligibility: { buyerKind: 'software_company' } })), null);
});
