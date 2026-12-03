// RFP / tender submission deadlines read from text (lib/rfpDeadline.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { deadlineInText } = require('../src/lib/rfpDeadline');

const posted = '2026-11-20';
const date = (text) => (deadlineInText(text, posted) || {}).deadline || null;

test('Common deadline wordings and date formats', () => {
  assert.equal(date('Proposals are due January 15, 2027 at 2:00 PM EST.'), '2027-01-15');
  assert.equal(date('Closing date: 15 January 2027'), '2027-01-15');
  assert.equal(date('Responses due by 01/09/2027.'), '2027-01-09');
  assert.equal(date('Submission deadline 2027-01-30'), '2027-01-30');
  assert.equal(date('Bids must be received no later than Dec. 18, 2026, 3pm'), '2026-12-18');
  assert.equal(date('deadline 31/12/2026'), '2026-12-31');
});

test('Question, pre-bid and release dates are not the submission deadline', () => {
  assert.equal(date('Proposal due date: 12/22/2026 (questions due 12/5/2026)'), '2026-12-22');
  assert.equal(date('Pre-bid meeting December 1, 2026. Proposals due December 20, 2026.'), '2026-12-20');
  assert.equal(date('The RFP was released on November 25, 2026.'), null);
  // Dates before the posting are past deadlines, not this one.
  assert.equal(date('Proposals were due January 15, 2025.'), null);
});
