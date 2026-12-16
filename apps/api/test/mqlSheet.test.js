// Rules from the 2026 MQL sheet (marketing's enquiry tracker, Jan-Oct 2026),
// decided 2026-12-02. Cases are anonymised versions of real enquiries.
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkIcp, icpRules } = require('../src/lib/icp');
const { assessEnquiry } = require('../src/lib/inbound');
const { publicSectorReason } = require('../src/lib/publicSector');
const { outOfScopeNeed } = require('../src/lib/linkedinFilters');
const { matchLob } = require('../src/lib/lineOfBusiness');
const { icpRank } = require('../src/lib/apollo');

const enquiry = (message, extra = {}) => ({ leadType: 'inbound_form', inbound: { email: 'someone@example-co.com', message, ...extra } });

test('NetSuite ICP starts at $5M everywhere (2026-12-08); Africa from 30 staff, elsewhere 50', () => {
  assert.equal(icpRules('ERP', 'Africa').minRevenue, 5e6);
  assert.equal(icpRules('ERP', 'USA').minRevenue, 5e6);
  assert.equal(icpRules('ERP', 'Africa').minEmployees, 30);
  assert.equal(icpRules('ERP', 'USA').minEmployees, 50);
  // A Kenyan logistics firm, $5.4M revenue: progressed to discovery calls.
  assert.notEqual(checkIcp({ companyName: 'East Africa Freight', lob: 'ERP', revenue: 5.4e6, signals: { geography: 'Africa' } }).status, 'outside');
  // Under $5M in the USA is below the NetSuite band: kept for the team to validate (2026-12-16).
  assert.notEqual(checkIcp({ companyName: 'Small US Co', lob: 'ERP', revenue: 4e6, signals: { geography: 'USA' } }).status, 'outside');
  assert.match(checkIcp({ companyName: 'Small US Co', lob: 'ERP', revenue: 4e6, signals: { geography: 'USA' } }).checks.size.reason, /below \$5M.*team to validate/);
  // A 10-person Kenyan shop stalled on the entry price: too small.
  assert.equal(checkIcp({ companyName: 'Tiny Shop', lob: 'ERP', employees: 10, signals: { geography: 'Africa' } }).status, 'outside');
});

test('Buyers describe ERP needs in their own words', () => {
  assert.equal(matchLob('We have outgrown QuickBooks and need M-Pesa reconciliation'), 'ERP');
  assert.equal(matchLob('eTIMS Tally Prime integration'), 'ERP');
  assert.equal(matchLob('AP automation with 3-way match for ~500 invoices a month'), 'ERP');
});

test('Churches and non-profits are not buyers', () => {
  assert.ok(publicSectorReason({ name: 'Example Baptist Church' }));
  assert.ok(publicSectorReason({ name: 'Anglican Diocese of Example' }));
  assert.ok(publicSectorReason({ name: 'Acme Org', linkedinIndustry: 'Religious Institutions' }));
  assert.equal(publicSectorReason({ name: 'Rural Water Management Solutions' }), null);
  assert.equal(assessEnquiry(enquiry('Seeking an ERP system, please get in touch with us', { company: 'Example Baptist Church' })).status, 'not_buyer');
});

test('Partnership and product pitches through the form are not buyers', () => {
  assert.equal(
    assessEnquiry(enquiry("We're looking for a cloud consulting partner to support opportunities within our client network. Who would be the best person to speak with regarding a potential partnership?")).status,
    'pitch'
  );
  // A real buyer asking for a partner to deliver work stays genuine.
  assert.equal(assessEnquiry(enquiry('We are looking for a local partner to set up warehouse management in NetSuite at our Florida facility and would like a proposal.')).status, 'genuine');
});

test('Shopify store work is out of scope; enterprise work involving Shopify is not', () => {
  assert.equal(assessEnquiry(enquiry('Are you looking for? Store Setup & Migration. We want to move to Shopify within two weeks')).status, 'out_of_scope');
  assert.ok(outOfScopeNeed('Need help with our Shopify store setup and theme'));
  assert.equal(assessEnquiry(enquiry('Shopify PLCC support for a bank card programme: please send a ROM estimate for the integration architecture')).status, 'genuine');
});

test('Procurement, finance managers and IT admins count as NetSuite contacts', () => {
  assert.equal(icpRank('Procurement Manager', 'ERP'), 2);
  assert.equal(icpRank('Finance Manager', 'ERP'), 2);
  assert.equal(icpRank('IT Administrator', 'ERP'), 2);
  const role = checkIcp({ companyName: 'X', lob: 'ERP', signals: { leadType: 'inbound_form', inbound: { jobTitle: 'Procurement Officer' } } }).checks.role;
  assert.equal(role.status, 'match');
});

test('Website enquiries from job seekers score 0 (Tumbali Narendra Kumar, 2026-12-02)', () => {
  const { scoreLead } = require('../src/lib/leadScore');
  const jobSeeker = enquiry('hi this is narendra kumar im working at kgn technologies . im searching beter opportunity in hyderabad and vizag. please any requirements are there please send me my mail id tumbalinare12@outlook.com. and contract me +919542714782');
  assert.equal(assessEnquiry(jobSeeker).status, 'job_seeker');
  assert.equal(scoreLead({ lob: 'Cloud', intentSignal: '', signals: jobSeeker }, { status: 'unverified' }).score, 0);
  for (const message of [
    'I am looking for a job as a Java developer, please find my updated resume attached',
    'Kindly share me any openings for freshers. I am a fresher with B.Tech',
    'I would like to apply for the position of QA engineer',
  ]) assert.equal(assessEnquiry(enquiry(message)).status, 'job_seeker', message);
  // Buyers who mention jobs or openings are still genuine.
  for (const message of [
    'We have 5 open positions for Java developers and need a staffing partner to fill them on contract',
    'We are looking for a partner to build a job portal for our recruitment business',
    'Our team is searching for a NetSuite implementation partner for our US entity',
  ]) assert.equal(assessEnquiry(enquiry(message)).status, 'genuine', message);
});

test('Job-seeker enquiries carry no service (decided 2026-12-02)', () => {
  const { assessEnquiry } = require('../src/lib/inbound');
  const signals = enquiry('im searching beter opportunity in hyderabad and vizag. please any requirements are there please send me my mail id');
  // The API (routes/leads.ts withChecks) sends these with lob and service cleared.
  assert.equal(assessEnquiry(signals).status, 'job_seeker');
});
