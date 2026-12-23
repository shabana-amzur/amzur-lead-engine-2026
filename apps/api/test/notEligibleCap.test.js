// A "Not eligible" Fit note holds the lead score at 30 (lib/leadScore.js, user 2026-12-23:
// Spokane County scored 80 while its Fit note said Amzur couldn't bid).
const test = require('node:test');
const assert = require('node:assert/strict');
const { scoreLead, NOT_ELIGIBLE_CAP } = require('../src/lib/leadScore');

const rfp = (eligibility) => ({
  companyName: 'Spokane County', industry: 'Healthcare', lob: 'Legacy Modernization',
  discoveredAt: new Date(), signals: { geography: 'USA', vendorStatus: 'open', rfp: { detectedDeadline: '2099-01-20' },
    requirement: { kind: 'press', headline: 'Juvenile Information Management System Replacement', summary: 'Replace a legacy custom-built application with new software.' }, ...(eligibility ? { eligibility } : {}) },
});
const icp = { status: 'match', checks: {} };

test('a Not eligible Fit note holds the score at 30 and says why', () => {
  const free = scoreLead(rfp(), icp);
  assert.ok(free.score > NOT_ELIGIBLE_CAP);
  const held = scoreLead(rfp({ verdict: 'not_eligible', summary: "Not eligible: Spokane County is buying an off-the-shelf product, which Amzur doesn't have." }), icp);
  assert.equal(held.score, NOT_ELIGIBLE_CAP);
  assert.match(held.note, new RegExp(`^Held at 30 \\(from ${free.score}\\): the Fit note says not eligible – Spokane County is buying an off-the-shelf product`));
  assert.deepEqual(held.breakdown, free.breakdown);
});

test('other Fit notes, and scores already under 30, are left alone', () => {
  const free = scoreLead(rfp(), icp);
  assert.equal(scoreLead(rfp({ verdict: 'needs_review', summary: 'Check the buyer.' }), icp).score, free.score);
  assert.equal(scoreLead(rfp({ verdict: 'eligible' }), icp).score, free.score);
  const low = scoreLead({ ...rfp({ verdict: 'not_eligible', summary: 'Not eligible: x' }), industry: 'Other', signals: { eligibility: { verdict: 'not_eligible' } } }, { status: 'outside', checks: {} });
  assert.ok(low.score <= NOT_ELIGIBLE_CAP);
  assert.equal(low.note, undefined);
});

test('IT Staffing bands follow the held score', () => {
  const lead = { companyName: 'Acme', industry: 'Healthcare', lob: 'Staffing', discoveredAt: new Date(),
    signals: { geography: 'USA', postedAt: new Date().toISOString(), eligibility: { verdict: 'not_eligible', summary: 'Not eligible: the job is closed.' } } };
  const held = scoreLead(lead, icp);
  assert.ok(held.score <= NOT_ELIGIBLE_CAP);
  if (held.note) assert.match(held.classification.label || JSON.stringify(held.classification), /low/i);
});
