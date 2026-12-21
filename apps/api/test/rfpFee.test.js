// RFPs that ask for money to apply (lib/rfpFee.js; user, 2026-12-19).
const test = require('node:test');
const assert = require('node:assert/strict');
const { feeInText } = require('../src/lib/rfpFee');
const { rfpChargesFee, stillOpen, hiddenReason } = require('../src/lib/leadVisibility');

test('A fee to apply is found, with the amount when stated', () => {
  for (const [text, fee] of [
    ['Each proposal must be accompanied by a non-refundable application fee of $250.', '$250'],
    ['Bidders shall pay a tender fee of AED 500 before the closing date.', 'AED 500'],
    ['Tender documents may be obtained upon payment of USD 100 at the procurement office.', 'USD 100'],
    ['Bid documents can be purchased for $75.00 from the Purchasing Office.', '$75.00'],
    ['A non-refundable fee of KES 1,000 is payable by all bidders.', 'KES 1,000'],
    ['Vendor registration fee: $35. Vendors must register before submitting a bid.', '$35'],
    ['Proposers must pay the RFP document fee before the package is released.', null],
  ]) {
    const found = feeInText(text);
    assert.ok(found, `no fee found: ${text}`);
    assert.equal(found.fee, fee, text);
  }
});

test('A bid bond / bid security every bidder must give counts as money to apply (user, 2026-12-21)', () => {
  for (const [text, fee] of [
    ['A bid bond of 5% or a cashier’s check for $5,000 must accompany each bid.', '5% bid bond'],
    ['Each proposal shall include a bid security in the amount of $10,000.', '$10,000 bid security'],
    ['Proposers must submit a proposal guarantee equal to ten percent of the price.', 'Bid guarantee'],
    ['A $5,000,000 final offer security is required with the final offer.', '$5,000,000 bid security'],
    ['Bid bond required.', 'Bid bond'],
  ]) {
    const found = feeInText(text);
    assert.ok(found, `no bond found: ${text}`);
    assert.equal(found.fee, fee, text);
  }
});

test('No bid bond, an optional one, the winner’s performance bond or bonds the system tracks are not money to apply', () => {
  for (const text of [
    'No bid bond is required for this solicitation.',
    'Bid bond: not required.',
    'Bid security will not be required.',
    'A bid bond may be required for proposals over $100,000.',
    'The selected vendor shall furnish a performance bond of 100% of the contract price.',
    'The awarded contractor must provide payment and performance bonds within 10 days.',
    'The software must track bid bonds and contractor insurance certificates.',
  ]) assert.equal(feeInText(text), null, text);
});

test('No fee, the vendor’s price and fees the system handles are not a fee to apply', () => {
  for (const text of [
    'There is no application fee for bidders.',
    'Vendors can register free of charge. Bid document fee: $0.00',
    'Bid documents fee: None. Proposals are due January 15, 2027.',
    'The proposal fee shall include all travel and expenses, not to exceed $150,000.',
    'The system must let applicants pay permit application fees of $50 online.',
    'Vendor shall provide a portal where students submit applications and the $40 application fee.',
    'Tender documents are available for download from the portal.',
    'The awarded vendor will invoice monthly. Processing fees are part of the total cost of $90,000.',
  ]) assert.equal(feeInText(text), null, text);
});

test('An RFP that charges a fee leaves the lists, unless the team is working on it', () => {
  const day = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10);
  const rfp = (extra = {}, more = {}) => ({ lob: 'ERP', intentSignal: 'Open RFP for ERP / NetSuite', signals: { postedAt: new Date().toISOString(), rfp: { detectedDeadline: day, ...extra }, ...more } });
  const paid = { applicationFee: { fee: '$250', quote: 'application fee of $250' } };
  assert.equal(rfpChargesFee(rfp()), false);
  assert.equal(stillOpen(rfp()), true);
  assert.equal(rfpChargesFee(rfp(paid)), true);
  assert.equal(stillOpen(rfp(paid)), false);
  assert.equal(stillOpen(rfp(paid, { workflow: { verified: true, status: 'contacted' } })), true);
  assert.match(hiddenReason(rfp(paid), { status: 'inside' }).reason, /asks for a fee to apply \(\$250\)/);
});
