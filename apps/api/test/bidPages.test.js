// Buyers named on bid-listing pages found by the Exa RFP searches (2026-12-10), from real page text.
const test = require('node:test');
const assert = require('node:assert/strict');
const { buyerFromBidPage, isPrimeSubcontract } = require('../src/lib/bidPages');

test('bid pages: the buyer from a labelled field or the notice sentence', () => {
  assert.equal(buyerFromBidPage('# Enterprise Resource Planning (ERP) Solution RFP Description: ... Buyer Springwater City · ON, CA Released Nov 27, 2026'), 'Springwater City');
  assert.equal(buyerFromBidPage('Pierce County Schools Server Virtualization Project — RFP Buyer Pierce County Board of Education Place of performance Pierce County High School'), 'Pierce County Board of Education');
  assert.equal(buyerFromBidPage('## Details Issuing organization : Township of King Reference : king-RFP-2026-022'), 'Township of King');
  assert.equal(buyerFromBidPage('Bids due Dec 16, 2026 Time 12:00 PM Agency Southeast Delco School District How to bid No online portal'), 'Southeast Delco School District');
  assert.equal(buyerFromBidPage('services, including process assessment. ## Mono County General Status: Open Solicitation Identifier'), 'Mono County');
  assert.equal(buyerFromBidPage('Due date January 15, 2027 ## Summary Mono County (the County) invites proposals from qualified ERP vendors'), 'Mono County');
  assert.equal(buyerFromBidPage('# Leave-Management Software and Implementation Tarrant County is seeking Sodales leave-management software. ## Tarrant County > Human Resources General Status: Open'), 'Tarrant County');
  assert.equal(buyerFromBidPage('AI takeaways Regenerate - The City of Reno is seeking qualified Software and Implementation Services'), 'City of Reno');
  assert.equal(buyerFromBidPage('## At a glance What The Town of Gibbons (Town) is seeking proposals from qualified IT service providers'), 'Town of Gibbons');
});

test('bid pages: no buyer named, and prime contractors\' subcontracts', () => {
  assert.equal(buyerFromBidPage('Location North Carolina (NC) Industry IT Bid type BidNet Posted November 30, 2026 ## Summary ERP Implementation Partner'), null);
  const sub = 'This subcontract for Cloud Hosting and Migration Services is with the California State Air Resources Board. The contractor is responsible for ... setup for prime contractors.';
  assert.equal(isPrimeSubcontract(sub), true);
  assert.equal(buyerFromBidPage(sub), null);
  assert.equal(isPrimeSubcontract('Agency California → Purchasing & Contracting Department of City of San Diego NAICS 518210 ... This scope was carved out of 10090600-27-S.'), true);
  assert.equal(isPrimeSubcontract('The City of Reno is seeking qualified Software and Implementation Services'), false);
});
