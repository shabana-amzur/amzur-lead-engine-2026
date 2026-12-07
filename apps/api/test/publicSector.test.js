// Public-sector buyers are not leads (lib/publicSector.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { publicSectorReason, leadPublicSectorReason } = require('../src/lib/publicSector');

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
  assert.ok(leadPublicSectorReason(nys));
  for (const name of ['New York State', 'State of Ohio', 'Commonwealth of Virginia', 'Georgia', 'Maryland State Government']) {
    assert.ok(publicSectorReason({ name }), name);
  }
  assert.equal(publicSectorReason({ name: 'New York State Electric & Gas' }), null);
  assert.equal(publicSectorReason({ name: 'Ohio Valley Foods' }), null);
  assert.ok(publicSectorReason({ name: 'Acme', website: 'https://www.dot.ca.gov/about' }));
  assert.ok(publicSectorReason({ name: 'Acme', website: 'https://co.travis.tx.us' }));
  assert.ok(publicSectorReason({ name: 'Acme', website: 'https://www.ox.ac.uk' }));
  assert.equal(publicSectorReason({ name: 'Acme', website: 'https://acme.co.uk' }), null);
  assert.equal(publicSectorReason({ name: 'Acme', website: 'https://governance.io' }), null);
  assert.ok(publicSectorReason({ name: 'Acme', aiIndustry: 'Other industry: state government' }));
  assert.ok(publicSectorReason({ name: 'Acme', publisher: 'StateScoop' }));
  assert.equal(publicSectorReason({ name: 'Acme', publisher: 'StateScoop', leadType: 'linkedin_post' }), null);
});

test('public pension / retirement systems are public bodies (Pennsylvania SERS, flagged 2026-12-06)', () => {
  const sers = {
    companyName: 'Pennsylvania SERS',
    industry: 'Other',
    website: 'https://pennsylvaniasers.com',
    signals: { sourceTitle: 'Pension Admin System Modernization Data Assessment' },
  };
  assert.ok(leadPublicSectorReason(sers));
  for (const name of ['CalPERS', 'Ohio Public Employees Retirement System', 'State Employees Retirement Board', 'Pennsylvania PSERS']) {
    assert.ok(publicSectorReason({ name }), name);
  }
  for (const name of ['Persimmon Homes', 'Perspecta', 'Sterling Retirement Advisors']) {
    assert.equal(publicSectorReason({ name }), null, name);
  }
});

test('an RFP for a school district is a public buyer, even when the name was misread (Harlem, 2026-12-07)', () => {
  const { publicSectorReason } = require('../src/lib/publicSector');
  assert.equal(
    publicSectorReason({ name: 'ERP Software & Implementation -', title: 'ERP Software & Implementation - Request for Proposals - Harlem Unit School District 122 Bid & RFP - Due Jan 15, 2027 | Starbridge' }),
    'government tender'
  );
});
