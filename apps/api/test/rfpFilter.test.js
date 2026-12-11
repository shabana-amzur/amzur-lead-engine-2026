const test = require('node:test');
const assert = require('node:assert/strict');
const { rfpReason } = require('../src/lib/rfpFilter');

test('RFPs, RFQs, RFIs and tenders are caught', () => {
  for (const title of [
    'Durham County issues RFP for ERP implementation partner',
    'City seeks proposals for new permitting software',
    'Request for Proposals: Custom Software System',
    'Invitation to tender for cloud hosting services',
    'Hospital district tender for patient portal',
    'Federal solicitation: IT modernization support',
    'School district RFQ - web portal',
    'We are looking for a NetSuite partner, please send your RFP response by Friday',
  ]) {
    assert.ok(rfpReason(title), title);
  }
});

test('other leads pass', () => {
  for (const title of [
    'Looking for recommendations for a software that would manage inventory',
    'Acme launches tender offer for Beta Corp shares',
    'Company names new CIO to lead digital transformation',
    'Seeking a technology partner to build our customer app',
    'Can anyone recommend a NetSuite implementation partner?',
  ]) {
    assert.equal(rfpReason(title), null, title);
  }
});
