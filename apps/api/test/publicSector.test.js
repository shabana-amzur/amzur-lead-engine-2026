// Public-sector buyers outside the USA are not leads (lib/publicSector.js); US ones are since 2026-12-08.
const test = require('node:test');
const assert = require('node:assert/strict');
const { publicSectorReason, leadPublicSectorReason, inUsa, isUsPublicBody } = require('../src/lib/publicSector');

test('state governments, government websites, AI industry and government news (2026-12-03)', () => {
  // As saved: "New York State Seeks Input on New Digital Access Initiative" (GovTech).
  const nys = {
    companyName: 'New York State',
    industry: 'Other',
    signals: {
      sourceTitle: 'New York State Seeks Input on New Digital Access Initiative',
      company: { website: 'https://nysed.gov', aiIndustry: 'Other industry: government' },
      requirement: { facts: [{ label: 'Published by', value: 'GovTech' }] },
    },
  };
  // Still recognised as a public body, and kept because it is in the USA.
  assert.equal(leadPublicSectorReason(nys), null);
  assert.ok(leadPublicSectorReason({ ...nys, signals: { ...nys.signals, geography: 'Europe' } }));
  for (const name of ['New York State', 'State of Ohio', 'Commonwealth of Virginia', 'Maryland State Government']) {
    assert.ok(isUsPublicBody({ name }), name);
    assert.equal(publicSectorReason({ name }), null, name);
  }
  assert.equal(publicSectorReason({ name: 'New York State Electric & Gas' }), null);
  assert.equal(publicSectorReason({ name: 'Ohio Valley Foods' }), null);
  assert.ok(isUsPublicBody({ name: 'Acme', website: 'https://www.dot.ca.gov/about' }));
  assert.ok(isUsPublicBody({ name: 'Acme', website: 'https://co.travis.tx.us' }));
  assert.equal(publicSectorReason({ name: 'Acme', website: 'https://www.dot.ca.gov/about' }), null);
  assert.ok(publicSectorReason({ name: 'Acme', website: 'https://www.ox.ac.uk' }));
  assert.equal(publicSectorReason({ name: 'Acme', website: 'https://acme.co.uk' }), null);
  assert.equal(publicSectorReason({ name: 'Acme', website: 'https://governance.io' }), null);
  assert.ok(publicSectorReason({ name: 'Acme', aiIndustry: 'Other industry: state government' }));
  assert.ok(publicSectorReason({ name: 'Acme', publisher: 'StateScoop', region: 'Europe' }));
  assert.equal(publicSectorReason({ name: 'Acme', publisher: 'StateScoop', leadType: 'linkedin_post' }), null);
});

test('public pension / retirement systems are public bodies (Pennsylvania SERS, flagged 2026-12-06)', () => {
  const sers = {
    companyName: 'Pennsylvania SERS',
    industry: 'Other',
    website: 'https://pennsylvaniasers.com',
    signals: { sourceTitle: 'Pension Admin System Modernization Data Assessment' },
  };
  // A public body, kept because "Pennsylvania" places it in the USA; not when the lead is placed abroad.
  assert.equal(leadPublicSectorReason(sers), null);
  assert.ok(leadPublicSectorReason({ ...sers, signals: { ...sers.signals, geography: 'Europe' } }));
  for (const name of ['CalPERS', 'State Employees Retirement Board']) {
    assert.ok(publicSectorReason({ name }), name);
    assert.equal(publicSectorReason({ name, region: 'USA' }), null, name);
  }
  for (const name of ['Ohio Public Employees Retirement System', 'Pennsylvania PSERS']) {
    assert.ok(isUsPublicBody({ name }), name);
  }
  for (const name of ['Persimmon Homes', 'Perspecta', 'Sterling Retirement Advisors']) {
    assert.equal(publicSectorReason({ name }), null, name);
  }
});

test('an RFP for a village or town is a public buyer, even when the name was misread (2026-12-07)', () => {
  const { publicSectorReason } = require('../src/lib/publicSector');
  assert.equal(
    publicSectorReason({ name: 'ERP Software & Implementation -', title: 'ERP Software & Implementation - Request for Proposals - Village of Western Springs Bid & RFP - Due Dec 10, 2026 | Starbridge' }),
    'government tender'
  );
});

test('education ERP RFPs are leads anywhere in the target regions; other education RFPs, public bodies and education job posts are not (2026-12-07)', () => {
  const { publicSectorReason, isEducationRfp } = require('../src/lib/publicSector');
  const harlem = 'ERP Software & Implementation - Request for Proposals - Harlem Unit School District 122 Bid & RFP - Due Jan 15, 2027 | Starbridge';
  assert.equal(publicSectorReason({ name: 'Harlem Unit School District 122', title: harlem }), null);
  assert.equal(isEducationRfp({ name: 'Springfield Public Schools', title: 'RFP for Financial Management System replacement' }), true);
  assert.equal(isEducationRfp({ name: 'State University', title: 'Tender: Workday HCM implementation services', tender: true }), true);
  // ERP lead filed as such, with a general title.
  assert.equal(isEducationRfp({ name: 'Lake County School District', title: 'Request for Proposals', lob: 'ERP' }), true);
  // Not ERP: cloud hosting, a student information system, broadband.
  assert.notEqual(publicSectorReason({ name: 'University College Dublin', title: 'Cloud hosting services', tender: true }), null);
  assert.equal(isEducationRfp({ name: 'Springfield Public Schools', title: 'RFP for Student Information System' }), false);
  // Not RFPs: a university hiring, a city's RFP.
  assert.equal(publicSectorReason({ name: 'State University', title: 'Senior Software Engineer' }), 'public body');
  assert.notEqual(publicSectorReason({ name: 'City of Eastvale', title: 'ERP System Procurement (Request for Proposal)' }), null);
});

test('US public bodies are kept wherever in the USA; abroad and unplaced ones are not (2026-12-08)', () => {
  assert.equal(inUsa({ region: 'USA' }), true);
  assert.equal(inUsa({ region: 'Europe', name: 'Ohio Department of Health' }), false);
  assert.equal(inUsa({ url: 'https://www.spearfish.gov/bids' }), true);
  assert.equal(inUsa({ website: 'https://co.travis.tx.us' }), true);
  assert.equal(inUsa({ name: 'City of Springfield' }), false);
  assert.equal(inUsa({ name: 'City of Springfield', location: 'Springfield, Illinois' }), true);
  assert.equal(publicSectorReason({ name: 'Ohio Department of Health' }), null);
  assert.equal(publicSectorReason({ name: 'Hays County', region: 'USA' }), null);
  assert.ok(publicSectorReason({ name: 'Hays County' }));
  assert.ok(publicSectorReason({ name: 'Dublin City Council', region: 'Europe' }));
  assert.ok(publicSectorReason({ name: 'Acme', website: 'https://www.ox.ac.uk' }));
  // Churches and non-profits stay out, in the USA too.
  assert.ok(publicSectorReason({ name: 'First Baptist Church Houston', location: 'Houston, TX' }));
  assert.equal(isUsPublicBody({ name: 'First Baptist Church Houston', location: 'Houston, TX' }), false);
});
