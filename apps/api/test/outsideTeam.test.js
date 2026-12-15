// Job ads that name outside developers (user, 2026-12-14). Wording from real ads.
const test = require('node:test');
const assert = require('node:assert/strict');
const { outsideTeamWording, itJob, outsideTeamIntent, sellsItServices, workableIndia } = require('../src/lib/outsideTeam');
const { isAtsUrl } = require('../src/lib/atsPostings');
const { scoreLead } = require('../src/lib/leadScore');
const { staffingInstead } = require('../src/lib/teamThreshold');

const kind = (text) => outsideTeamWording(text)?.kind ?? null;

test('an ad that names an outside development company is kept with its sentence', () => {
  const text = 'Own the roadmap.\nManage relationships with vendors and outsourced development partners, setting expectations for deliverables, quality, and schedules\nMentor the team.';
  const found = outsideTeamWording(text);
  assert.equal(found.kind, 'vendor');
  assert.match(found.quote, /^Manage relationships with vendors and outsourced development partners/);
  for (const line of [
    'Own day-to-day technical coordination with third-party development vendors.',
    'Coordinate with external software engineering firms on releases.',
    'Manage offshore vendors and their delivery.',
    'Review code from outsourced developers.',
    'Coordinate releases with external software development vendors.',
    'Work with our staff augmentation partners.',
  ]) assert.equal(kind(line), 'vendor', line);
});

test('an offshore team may be their own staff: kept, marked differently', () => {
  for (const line of [
    'Work with full-time employees and contract engineers, including distributed and offshore team members.',
    'Lead a blended team that includes onshore and offshore team members, setting consistent expectations',
    'Work with onshore and offshore developers and business analysts.',
  ]) assert.equal(kind(line), 'offshore', line);
});

test('the candidate’s background, other outsourced work and client work don’t count', () => {
  for (const line of [
    'Experience reviewing other engineers’ code or mentoring junior or offshore developers.',
    'Experience leading blended onshore and offshore teams',
    '5+ years of experience managing offshore development teams',
    'Proven track record working with outsourced development partners',
    'Provide CMC oversight for outsourced development and manufacturing activities',
    'Executive oversight for external development partners, including JDMs and contract manufacturers',
    'Coordinate our client’s offshore team during the engagement',
    'Support offshore wind farm engineers',
    'Engage directly with external developers and partners to gather feedback on our API',
    'Help third-party developers build on our platform',
    'We value teamwork and external communication.',
    '',
  ]) assert.equal(kind(line), null, line);
});

test('only software, data and IT jobs', () => {
  for (const title of ['Software Development Manager', 'Director of Technology & AI', 'Engineering Manager, Android & Device Platforms', 'Director of Engineering', 'Sr. IT Architect', 'Senior Software Engineer']) assert.equal(itJob(title), true, title);
  for (const title of ['Electrical Engineer Intern', 'Formulation Technologist', 'Senior Director, Regulatory CMC', 'Senior Manager, Embedded Systems Development', 'Senior Director, Learning & Development', 'Senior Manager - Strategic Sourcing – IT Procurement']) assert.equal(itJob(title), false, title);
});

test('the lead: intent, score and service', () => {
  const vendor = { kind: 'vendor', quote: 'q', jobTitle: 'Software Development Manager' };
  assert.equal(outsideTeamIntent(vendor, vendor.jobTitle), 'Uses outside developers · hiring Software Development Manager');
  const lead = (outsideTeam) => ({ lob: 'Extended', intentSignal: 'x', signals: { geography: 'USA', sourceTitle: 'Software Engineer (contract)', tavilyUrl: 'https://job-boards.greenhouse.io/acme/jobs/123456', postedAt: new Date().toISOString(), outsideTeam } });
  // Extended Team model (lib/extendedScore.js, 2026-12-15): outsourcing intent is the second category.
  const intent = (o) => scoreLead(lead(o)).breakdown[1].points;
  assert.equal(intent(vendor), 15); // names an outside partner 10 + already works with a vendor 5
  assert.equal(intent({ ...vendor, kind: 'offshore' }), 5); // an offshore team only
  // Also on job sites the score doesn't know by address (Kooner, Workable).
  const workable = lead(vendor);
  workable.signals.tavilyUrl = 'https://apply.workable.com/kooner/j/FB01E09E4D/';
  assert.equal(scoreLead(workable).breakdown[1].points, 15);
  assert.equal(intent(undefined), 0);
  const roles = [{ title: 'Software Engineer (contract)' }];
  assert.equal(staffingInstead(lead(vendor), 1, roles), false);
});

test('Workable’s own job site is readable', () => {
  assert.equal(isAtsUrl('https://jobs.workable.com/view/4g3vSjb7p3MppYdr4afzL6/remote-director-of-engineering-in-united-states-at-libra-solutions'), true);
});

test('a company that sells IT services is not a buyer', () => {
  assert.ok(sellsItServices('Advanced Health Services, LLC (AHS), a wholly-owned subsidiary of Delta Dental of Idaho, provides technology services and support for the healthcare industry.'));
  assert.ok(sellsItServices('Acme is a global IT services company.'));
  assert.equal(sellsItServices('Kooner is one of the fastest-growing national providers of on-site fleet maintenance, preventative service, and mobile repair solutions.'), null);
});

test('Workable: an IT team in India is found; the same job offered there too is only noted', async () => {
  const url = 'https://apply.workable.com/kooner/j/FB01E09E4D/';
  const job = (title, place, company = 'Kooner Fleet Management Solutions') => ({ title, company, url: 'x', locations: [place] });
  const list = (jobs) => async () => jobs;
  const own = [job('Director of Technology & AI (2214)', 'Hyderabad, Telangana, India'), job('Director of Technology & AI (2214)', 'Sacramento, California, United States')];
  const check = (jobs, link = url) => workableIndia(link, 'Kooner Fleet Management Solutions', 'Director of Technology & AI', { list: list(jobs) });
  assert.deepEqual(await check(own), { team: null, sameJob: 'Hyderabad, Telangana, India' });
  assert.match((await check([...own, job('Senior Software Engineer', 'Pune, India')])).team, /Senior Software Engineer/);
  assert.equal((await check([...own, job('Senior Software Engineer', 'Pune, India', 'Another Company')])).team, null);
  assert.equal((await check([own[1], job('Diesel Mechanic', 'Pune, India')])).team, null);
  assert.equal(await check(own, 'https://jobs.lever.co/kooner/1'), null);
});

test('the quote is a sentence, not a heading', () => {
  const found = outsideTeamWording('External Development & Vendor Management\nOwn day-to-day technical coordination with third-party development vendors.');
  assert.equal(found.quote, 'Own day-to-day technical coordination with third-party development vendors.');
});

test('"Use offshore teams": its own list, out of All leads and alerts (user, 2026-12-15)', () => {
  const { usesOffshoreTeam, inOffshoreList, shownInMainList, listedOnDashboard } = require('../src/lib/leadVisibility');
  const { alertLeads } = require('../src/lib/alerts');
  const daysAgo = (days) => new Date(Date.now() - days * 864e5).toISOString();
  const lead = (extra = {}, workflow = {}) => ({
    companyName: 'Libra Solutions',
    lob: 'Extended',
    intentSignal: 'Works with an offshore team · hiring Director of Engineering',
    discoveredAt: daysAgo(2),
    signals: {
      geography: 'USA',
      postedAt: daysAgo(6),
      leadType: 'job_posting',
      outsideTeam: { kind: 'offshore', quote: 'Lead a blended team that includes onshore and offshore team members', jobTitle: 'Director of Engineering' },
      workflow,
      ...extra,
    },
  });
  const inside = { status: 'inside' };
  assert.equal(usesOffshoreTeam(lead()), true);
  assert.equal(inOffshoreList(lead(), inside), true);
  assert.equal(shownInMainList(lead(), inside), false);
  assert.equal(alertLeads([lead()]).length, 0);
  // Kept by the deploy cleanup whatever its age or job status.
  assert.equal(listedOnDashboard(lead({ postedAt: daysAgo(200), jobOpen: false }), inside), true);
  assert.equal(inOffshoreList(lead({ jobOpen: false }), inside), true);
  // Verified by the team: back in the usual lists.
  assert.equal(usesOffshoreTeam(lead({}, { verified: true })), false);
  assert.equal(inOffshoreList(lead({}, { verified: true }), inside), false);
  // Not relevant, outside the regions or the profile: not in the list.
  assert.equal(inOffshoreList(lead({}, { status: 'not_relevant' }), inside), false);
  assert.equal(inOffshoreList(lead({ geography: 'India' }), inside), false);
  assert.equal(inOffshoreList(lead(), { status: 'outside' }), false);
  // Vendor wording (Kooner) goes in the same list.
  assert.equal(inOffshoreList(lead({ outsideTeam: { kind: 'vendor', quote: 'Own day-to-day technical coordination with third-party development vendors.' } }), inside), true);
  // Other leads are untouched.
  assert.equal(usesOffshoreTeam(lead({ outsideTeam: undefined })), false);
});
