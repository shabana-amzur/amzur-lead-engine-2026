const test = require('node:test');
const assert = require('node:assert/strict');
const { classifyHiring } = require('../src/lib/hiringType');
const { scoreLead } = require('../src/lib/leadScore');

// Reference cases from the user's spec (2026-12-11), quoting the real postings.
const SONY =
  'Senior Software Development Engineer in Test (Contract) – Media Applications Location: San Mateo, CA Contract Role: 12 months Hybrid, 2x a week in San Mateo. The estimated base pay range for this role is listed below, this is an hourly rate. $96—$144 USD. In addition, this role is eligible for benefit offerings that include medical, dental, and vision.';
const ITF =
  'REPORTS TO: Director, IT Business Partner, Commercial & Medical Affairs. The IT Business Analysis & Platform Operations Contractor serves as the business analysis and operational lead for the company’s US Commercial and Medical Affairs applications. Vendor & Managed Service Provider Management: Serve as the primary operational point of contact for Veeva CCM. Track vendor performance, service delivery, and support commitments. This is an estimated 6-month contract, with the possibility of extension at the end of the contract term. The base compensation range for this role is: $110-135/hr.';

test('Sony: a contract role with medical, dental and vision benefits is Direct Contract', () => {
  const result = classifyHiring({ title: 'Sr. Software Development Engineer in Test (Contract)', text: SONY, contract: true, source: 'Greenhouse job posting' });
  assert.equal(result.type, 'direct_contract');
  assert.deepEqual(result.vendorSignals, []);
  assert.ok(result.benefits.includes('Medical') && result.benefits.includes('Dental') && result.benefits.includes('Vision'));
  assert.ok(result.evidence.some((line) => /benefit offerings/.test(line)));
});

test('ITF Therapeutics: contract, no benefits, no vendor wording is Unclear (managing vendors is a duty, not a vendor signal)', () => {
  const result = classifyHiring({ title: 'IT Business Analysis & Platform Operations Contractor', text: ITF, contract: true });
  assert.equal(result.type, 'unclear');
  assert.equal(result.label, 'Potential IT Staffing – Vendor Intent Unverified');
  assert.equal(result.confidence, 'low');
  assert.deepEqual(result.benefits, []); // "Medical Affairs" is not a benefit
  assert.deepEqual(result.vendorSignals, []);
  // The person hired is the company's face to its vendors: shown as a job duty.
  assert.match(result.reason, /about the job itself/);
  assert.ok(result.evidence.some((line) => /Job duty/.test(line) && /Vendor & Managed Service Provider Management/.test(line)));
});

test('explicit staffing-vendor wording is External Staffing', () => {
  for (const text of [
    'Staffing agencies are welcome to submit candidates for this 6-month contract.',
    'W2 or C2C. Long-term contract.',
    'C2C accepted. 12-month engagement.',
    'This role will be filled through one of our preferred vendors.',
    'We are looking for staff augmentation support for our data team.',
    'Positions are engaged through our MSP program.',
    'You will be employed by our staffing partner for the duration of the assignment.',
  ]) {
    const result = classifyHiring({ title: 'Data Engineer (Contract)', text, contract: true });
    assert.equal(result.type, 'external_staffing', text);
  }
});

test('direct employment wording is Direct Contract', () => {
  for (const text of ['This is a fixed-term contract. You will be employed directly by the company.', 'Temporary employees of Acme are paid weekly. W2 only.', 'This contract role is eligible for our benefits package, 401(k) and paid time off.']) {
    assert.equal(classifyHiring({ title: 'QA Engineer (Contract)', text, contract: true }).type, 'direct_contract', text);
  }
});

test('the word contract, duration or hourly pay alone never decide; no benefits is not vendor hiring', () => {
  assert.equal(classifyHiring({ title: 'Java Developer (Contract)', text: '12-month contract, $90/hr, possible extension.', contract: true }).type, 'unclear');
  assert.equal(classifyHiring({ title: 'Java Developer (Contract)', text: 'Contractors are not eligible for benefits.', contract: true }).type, 'unclear');
  assert.equal(classifyHiring({ title: 'Java Developer', text: 'Full-time with medical, dental and vision.', contract: false }).type, 'direct_permanent');
});

test('IT Staffing intent points follow the hiring type', () => {
  const lead = (type) => ({ lob: 'Staffing', intentSignal: 'Hiring Data Engineer (Contract)', leadScore: 0, signals: { tavilyUrl: 'https://job-boards.greenhouse.io/x/jobs/1', ...(type ? { hiringType: { type } } : {}) } });
  const intent = (l) => scoreLead(l).breakdown.find((row) => /staffing|vendor|contract|IT roles/i.test(row.label));
  assert.match(intent(lead('external_staffing')).label, /staffing vendors/);
  assert.ok(intent(lead('external_staffing')).points > intent(lead('unclear')).points);
  assert.ok(intent(lead('unclear')).points > intent(lead('direct_contract')).points);
});
