const test = require('node:test');
const assert = require('node:assert');
const { needsFeeCheck, cleanFeeAnswer, applyFeeResult, feeCheckInput } = require('../src/lib/rfpFeeCheck');

const now = new Date('2026-12-28T10:00:00Z');
const rfpLead = (rfp = {}, extra = {}) => ({
  id: 'l1',
  companyName: 'City of Spearfish, South Dakota',
  lob: 'Cloud',
  discoveredAt: new Date('2026-12-26T00:00:00Z'),
  signals: { rfp: { deadline: '2027-01-15', ...rfp }, tavilyUrl: 'https://example.gov/rfp', sourceTitle: 'Managed IT Services RFP', ...extra },
});

test('only open RFPs with no fee result are due', () => {
  // needsFeeCheck also asks the dashboard rules; these cases stop before that.
  assert.equal(needsFeeCheck({ ...rfpLead(), signals: { tavilyUrl: 'x' } }, { now }), false, 'not an RFP');
  assert.equal(needsFeeCheck(rfpLead({ freeToApply: { reason: 'checked' } }), { now }), false, 'already free');
  assert.equal(needsFeeCheck(rfpLead({ applicationFee: { fee: '$50' } }), { now }), false, 'already has a fee');
  assert.equal(needsFeeCheck(rfpLead({ deadline: '2026-12-20' }), { now }), false, 'closed');
});

test('"free" and "fee" need the buyer\'s document; "unconfirmed" does not', () => {
  assert.equal(cleanFeeAnswer({ result: 'free', reason: 'No fee in the listing.' }), null);
  assert.equal(cleanFeeAnswer({ result: 'maybe', reason: 'x', documentUrl: 'https://a.gov/r.pdf' }), null);
  assert.equal(cleanFeeAnswer({ result: 'unconfirmed', reason: '' }), null);
  assert.deepEqual(cleanFeeAnswer({ result: 'unconfirmed', reason: 'Documents behind a vendor login.' }), { result: 'unconfirmed', reason: 'Documents behind a vendor login.', documentUrl: null });
  const fee = cleanFeeAnswer({ result: 'fee', reason: 'A 5% bid bond is required.', documentUrl: 'https://a.gov/r.pdf', fee: '5% bid bond', quote: 'Each proposal must include a bid bond of 5%' });
  assert.equal(fee.fee, '5% bid bond');
});

test('results are saved where the dashboard reads them', () => {
  const lead = rfpLead({ feeCheck: { reason: 'old' } });
  const free = applyFeeResult(lead, { result: 'free', reason: 'No fee or bond.', documentUrl: 'https://a.gov/r.pdf' }, { by: 'Claude (scheduled check)', now });
  assert.equal(free.rfp.freeToApply.checkedBy, 'Claude (scheduled check)');
  assert.equal(free.rfp.feeCheck, undefined);
  assert.equal(free.rfp.deadline, '2027-01-15');
  assert.match(free.activity.at(-1).detail, /free to apply/);

  const fee = applyFeeResult(lead, { result: 'fee', reason: 'Bid bond required.', documentUrl: 'https://a.gov/r.pdf', fee: '5% bid bond', quote: 'bid bond of 5%' }, { now });
  assert.equal(fee.rfp.applicationFee.fee, '5% bid bond');
  assert.equal(fee.rfp.applicationFee.quote, 'bid bond of 5%');

  const open = applyFeeResult(rfpLead(), { result: 'unconfirmed', reason: 'Login portal.', documentUrl: null }, { now });
  assert.equal(open.rfp.feeCheck.reason, 'Login portal.');
  assert.equal(open.rfp.freeToApply, undefined);
});

test('the prep gives what is needed to find the document', () => {
  const input = feeCheckInput(rfpLead());
  assert.equal(input.listing, 'https://example.gov/rfp');
  assert.equal(input.deadline, '2027-01-15');
  assert.equal(input.title, 'Managed IT Services RFP');
});
