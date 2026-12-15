// Lead score tests (src/lib/leadScore.js), from real leads the team questioned.
// Run on every build with the filter tests.
const test = require('node:test');
const assert = require('node:assert/strict');
const { scoreLead } = require('../src/lib/leadScore');

const points = (result, pattern) => {
  const item = result.breakdown.find((entry) => pattern.test(entry.label));
  return item ? item.points : null;
};

// A website enquiry (Kenya, from the NetSuite ERP page) about pharma
// track-and-trace scored 40: the vendor-status check (meant for news) gave
// intent 5, and track-and-trace wasn't recognised as Amzur work.
// Anonymised: no real names or contact details in tests.
const enquiry = {
  companyName: 'Example Hospital',
  industry: 'Pharma & Life Sciences',
  lob: 'ERP',
  signals: {
    leadType: 'inbound_form',
    vendorStatus: 'review',
    geography: 'Kenya',
    postedAt: new Date().toISOString(),
    inbound: {
      name: 'Sample Enquirer',
      email: 'enquirer@example-hospital.org',
      businessEmail: true,
      country: 'KE',
      message: 'Looking for a system for our pharma company to incorporate the national track and trace system being implemented by the regulator',
    },
  },
};

test('Website enquiry: contacting Amzur about a service gets full buying intent, whatever the vendor status', () => {
  const result = scoreLead(enquiry, { status: 'unverified' });
  assert.equal(points(result, /Contacted Amzur/), 30);
  assert.equal(points(result, /Vendor status/), null);
});

test('Website enquiry: pharma track-and-trace counts as ERP / NetSuite work', () => {
  const result = scoreLead(enquiry, { status: 'unverified' });
  assert.equal(points(result, /Need matches Amzur services/), 5);
  assert.ok(result.score >= 70, `score ${result.score}`);
});

test('News / announcements: vendor status still counts', () => {
  const news = { companyName: 'Acme', intentSignal: 'Technology announcement', signals: { vendorStatus: 'review', postedAt: new Date().toISOString() } };
  assert.equal(points(scoreLead(news, { status: 'unverified' }), /Vendor status unclear/), 5);
});

test('Region: USA scores 10, other target regions 5', () => {
  const us = scoreLead({ companyName: 'A', signals: { geography: 'USA' } }, { status: 'unverified' });
  const uk = scoreLead({ companyName: 'B', signals: { geography: 'Europe' } }, { status: 'unverified' });
  assert.equal(points(us, /USA/), 10);
  assert.equal(points(uk, /target region/), 5);
});

test('hiring leads (Extended Team, IT Staffing) keep a longer window (decided 2026-12-02)', () => {
  const { maxAgeFor, archiveFor } = require('../src/config/recency');
  assert.equal(maxAgeFor('Staffing'), 45);
  assert.equal(maxAgeFor('Extended'), 45);
  assert.equal(maxAgeFor('Offshore'), 45);
  assert.equal(archiveFor('Staffing'), 60);
  assert.equal(maxAgeFor('ERP'), 20);
  assert.equal(archiveFor('Cloud'), 30);
  // A 25-day-old job ad still earns freshness points for Extended Team, none for ERP (IT Staffing: staffingScore.test.js).
  const postedAt = new Date(Date.now() - 25 * 86400000).toISOString();
  const recencyOf = (lob) => scoreLead({ lob, intentSignal: 'Hiring', signals: { postedAt } }, { status: 'match' }).breakdown.find((b) => b.max === 15 && /Posted|recency/.test(b.label)).points;
  assert.ok(recencyOf('Extended') > 0);
  assert.equal(recencyOf('ERP'), 0);
});

test('the ICP line names the service it was checked against', () => {
  const label = (lob) => scoreLead({ companyName: 'A', lob, signals: {} }, { status: 'match' }).breakdown.map((b) => b.label).find((l) => /ICP/.test(l));
  assert.equal(label('Cloud'), 'Matches the Cloud & Managed Services ICP');
  assert.equal(label('ERP'), 'Matches the NetSuite ERP ICP');
});
