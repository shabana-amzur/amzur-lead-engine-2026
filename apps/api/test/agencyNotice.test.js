// Job postings that refuse outside staffing / recruiting firms aren't IT
// Staffing / Extended Team leads (user, 2026-12-08, on LeoLabs).
const test = require('node:test');
const assert = require('node:assert/strict');
const { noAgencyNotice } = require('../src/lib/agencyNotice');

test('explicit refusals of outside staffing firms are found (LeoLabs, Yes Energy, Proconex)', () => {
  assert.match(noAgencyNotice('Vendor Notification LeoLabs does not engage external staffing agencies or third-party recruiting firms for this role. Unsolicited candidate submissions will not be considered.'), /does not engage external staffing agencies/);
  assert.match(noAgencyNotice('At Yes Energy, we value connecting directly with candidates. We kindly ask that third-party recruiters and agencies not submit resumes, as we are not open to external recruiting partnerships.'), /not open to external recruiting partnerships/);
  assert.match(noAgencyNotice('Also, we are not interested in working on a corp-to-corp basis with other companies at this time.'), /corp-to-corp/);
  assert.ok(noAgencyNotice('W2 only, no C2C.'));
  assert.ok(noAgencyNotice('Principals only. No agencies please.'));
});

test('the usual "unsolicited resumes" footer is not a refusal (EnergyHub, Camunda, Armada)', () => {
  assert.equal(noAgencyNotice('Notice To Third Party Agencies: EnergyHub understands the value of professional recruiting services. However, we are not responsible for any fees related to unsolicited resumes.'), null);
  assert.equal(noAgencyNotice('Camunda will not pay fees related to unsolicited resumes.'), null);
  assert.equal(noAgencyNotice('Armada does not accept unsolicited resumes from agencies without a signed agreement.'), null);
  assert.equal(noAgencyNotice('We partner with staffing agencies to find great people.'), null);
});
