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
