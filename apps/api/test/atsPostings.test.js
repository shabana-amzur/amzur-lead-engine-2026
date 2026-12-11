// Job postings on Workday, SmartRecruiters, Workable, Breezy, JazzHR, Jobvite
// and iCIMS (user, 2026-12-09: more sources for IT Staffing leads).
const test = require('node:test');
const assert = require('node:assert/strict');
const { isAtsUrl, atsJobApiUrl, jobPostingFromHtml, ATS_HOST, countryName, usualSiteNames, workdayCompany } = require('../src/lib/atsPostings');

test('job links on the other applicant-tracking sites are recognised', () => {
  for (const url of [
    'https://mymvw.wd5.myworkdayjobs.com/en-US/MVW/job/Lead-Salesforce-Developer_JR95668',
    'https://jobs.smartrecruiters.com/ProMediaGroup/744000162251961-senior-salesforce-developer',
    'https://apply.workable.com/shepard-exposition-services/j/AEB3C1C6EB',
    'https://gaggle-net-inc.breezy.hr/p/abc123-senior-salesforce-administrator',
    'https://yogaalliance.applytojob.com/apply/XyZ123/Salesforce-Developer',
    'https://careers-acme.icims.com/jobs/1234/salesforce-administrator/job',
  ]) {
    assert.equal(isAtsUrl(url), true, url);
    assert.equal(ATS_HOST.test(new URL(url).hostname), true, url);
  }
  assert.equal(isAtsUrl('https://job-boards.greenhouse.io/tanium/jobs/8411892'), false);
  assert.equal(isAtsUrl('https://www.linkedin.com/jobs/view/123'), false);
});

test('closed postings are checked through the site API', () => {
  assert.equal(
    atsJobApiUrl('https://mymvw.wd5.myworkdayjobs.com/en-US/MVW/job/Lead-Salesforce-Developer_JR95668'),
    'https://mymvw.wd5.myworkdayjobs.com/wday/cxs/mymvw/MVW/job/Lead-Salesforce-Developer_JR95668'
  );
  assert.equal(
    atsJobApiUrl('https://jobs.smartrecruiters.com/ProMediaGroup/744000162251961-senior-salesforce-developer'),
    'https://api.smartrecruiters.com/v1/companies/ProMediaGroup/postings/744000162251961'
  );
  assert.equal(atsJobApiUrl('https://apply.workable.com/shepard-exposition-services/j/AEB3C1C6EB'), 'https://apply.workable.com/api/v2/accounts/shepard-exposition-services/jobs/AEB3C1C6EB');
});

test('a page\'s schema.org JobPosting gives the employer and date', () => {
  const html = `<html><script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"x"}</script>
    <script type="application/ld+json">{"@type":"JobPosting","title":"Salesforce Developer","datePosted":"2026-12-01","hiringOrganization":{"@type":"Organization","name":"Magpie Health Analytics"},"jobLocation":{"address":{"addressLocality":"Austin","addressRegion":"TX","addressCountry":"US"}}}</script></html>`;
  const posting = jobPostingFromHtml(html);
  assert.equal(posting.title, 'Salesforce Developer');
  assert.equal(posting.hiringOrganization.name, 'Magpie Health Analytics');
  assert.equal(posting.datePosted, '2026-12-01');
  assert.equal(jobPostingFromHtml('<html>no data</html>'), null);
});

test('country codes become names so a Polish job is not taken for a US one', () => {
  const { classifyGeography } = require('../src/lib/geography');
  assert.equal(countryName('pl'), 'Poland');
  assert.equal(countryName('US'), 'United States');
  assert.equal(countryName('United States'), 'United States');
  assert.equal(classifyGeography({ locations: [`Torun, Kujawsko-Pomorskie, ${countryName('pl')}`], text: '' }).region, 'Europe');
  assert.equal(classifyGeography({ locations: [`Austin, TX, ${countryName('us')}`], text: '' }).region, 'USA');
});

test('Workday site names are tried in the usual forms', () => {
  assert.deepEqual(usualSiteNames('huron').slice(0, 3), ['HuronCareers', 'External', 'Huron']);
});

test('a Workday link to the apply page still reads the posting', () => {
  assert.equal(
    atsJobApiUrl('https://sonos.wd1.myworkdayjobs.com/en-US/sonos/job/Boston-MA/Salesforce-Developer_R2919/apply/useMyLastApplication'),
    'https://sonos.wd1.myworkdayjobs.com/wday/cxs/sonos/sonos/job/Boston-MA/Salesforce-Developer_R2919'
  );
});

test('Workday entity codes are dropped from the employer name', () => {
  assert.equal(workdayCompany('UM01 University of Maryland College Park (UMCP)'), 'University of Maryland College Park (UMCP)');
  assert.equal(workdayCompany('611 salesforce.com India Private Limited'), 'salesforce.com India Private Limited');
  assert.equal(workdayCompany('MX01 Illumina Mexico Productos de Biotecnologia'), 'Illumina Mexico Productos de Biotecnologia');
  assert.equal(workdayCompany('HEI Huron Eurasia India Private Limited'), 'HEI Huron Eurasia India Private Limited');
  assert.equal(workdayCompany('Sonos, Inc.'), 'Sonos, Inc.');
  assert.equal(workdayCompany('3M Company'), '3M Company');
  assert.equal(workdayCompany(null), null);
});

// Rippling and Oracle Recruiting Cloud (user, 2026-12-11).
test('Rippling and Oracle Recruiting Cloud job links are recognised and checked', () => {
  const rippling = 'https://ats.rippling.com/agentsync-careers/jobs/afb0ced2-5fc1-486e-84a7-dd79acbd38b7';
  const oracle = 'https://egjd.fa.us6.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX/job/1657';
  for (const url of [rippling, oracle]) {
    assert.equal(isAtsUrl(url), true, url);
    assert.equal(ATS_HOST.test(new URL(url).hostname), true, url);
  }
  assert.equal(atsJobApiUrl(rippling), 'https://api.rippling.com/platform/api/ats/v1/board/agentsync-careers/jobs/afb0ced2-5fc1-486e-84a7-dd79acbd38b7');
  // Rippling's own site and Oracle's marketing pages aren't job postings.
  assert.equal(isAtsUrl('https://www.rippling.com/careers'), false);
  assert.equal(isAtsUrl('https://www.oracle.com/careers/'), false);
});

test('the Oracle careers site name gives the employer', () => {
  const { oracleCompany } = require('../src/lib/atsPostings');
  assert.equal(oracleCompany('Safaricom Candidate Experience site'), 'Safaricom');
  assert.equal(oracleCompany('Acme Corp Careers'), 'Acme Corp');
  assert.equal(oracleCompany(''), null);
});
