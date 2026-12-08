// Eligibility agent (lib/eligibilityAgent.js): the rules it settles without the
// model, how the verdict is formed, and which leads it looks at.
const test = require('node:test');
const assert = require('node:assert/strict');
const { ruleFindings, verdictOf, currentEligibility, needsCheck, pageText, checkEligibility, CHECKS } = require('../src/lib/eligibilityAgent');

const NOW = new Date('2026-12-06T12:00:00Z').getTime();
const recent = new Date(NOW - 2 * 86400000).toISOString();
const pass = (finding = 'ok') => ({ status: 'pass', finding, quote: null, by: 'agent' });

// As saved: Pennsylvania SERS RFI 26-040 (flagged 2026-12-06).
const sers = {
  id: 'sers',
  companyName: 'Pennsylvania SERS',
  lob: 'Legacy Modernization',
  industry: 'Other',
  website: 'https://pennsylvaniasers.com',
  discoveredAt: new Date(NOW),
  signals: {
    geography: 'USA',
    postedAt: '2026-11-29T00:00:00.000Z',
    rfp: { detectedDeadline: '2026-11-30', deadlineQuote: 'responses are due November 30, 2026' },
    sourceTitle: 'Pension Admin System Modernization Data Assessment',
    tavilyUrl: 'https://www.highergov.com/sl/contract-opportunity/pa-pension-admin-system-modernization-data-76838917',
  },
};

test('rules: a passed deadline and a public buyer fail without the model (Pennsylvania SERS)', () => {
  const found = ruleFindings(sers, NOW);
  assert.equal(found.timing.status, 'fail');
  assert.match(found.timing.finding, /Deadline passed \(2026-11-30\)/);
  assert.equal(found.buyer.status, 'fail');
  assert.match(found.buyer.finding, /Public sector/);
  // Region is judged on its own: the USA is a target region for Legacy Modernization.
  assert.equal(found.service, undefined);
});

test('rules: open deadline, private buyer and target region raise nothing', () => {
  const lead = { companyName: 'Acme Foods', lob: 'ERP', signals: { geography: 'USA', postedAt: recent, rfp: { detectedDeadline: '2027-01-15' } } };
  assert.deepEqual(ruleFindings(lead, NOW), {});
});

test('rules: service outside its regions, closed job, deleted post, no open call', () => {
  assert.match(ruleFindings({ companyName: 'Acme GmbH', lob: 'Staffing', signals: { geography: 'Europe' } }, NOW).service.finding, /IT Staffing: USA only/);
  assert.equal(ruleFindings({ companyName: 'Acme', lob: 'Staffing', signals: { geography: 'USA', jobOpen: false } }, NOW).timing.status, 'fail');
  assert.equal(ruleFindings({ companyName: 'Jane Doe', lob: 'AI', signals: { geography: 'USA', linkedinPost: { removed: true } } }, NOW).timing.status, 'fail');
  const awarded = ruleFindings({ companyName: 'Acme', lob: 'ERP', signals: { geography: 'USA', vendorCheck: { status: 'awarded', reason: 'Contract already awarded' } } }, NOW);
  assert.equal(awarded.opportunity.finding, 'Contract already awarded');
});

test('verdict: any fail is not eligible; an unknown (contact aside) needs review; else eligible', () => {
  const all = Object.fromEntries(CHECKS.map((key) => [key, pass()]));
  assert.equal(verdictOf(all), 'eligible');
  assert.equal(verdictOf({ ...all, contact: { status: 'unknown' } }), 'eligible');
  assert.equal(verdictOf({ ...all, requirements: { status: 'unknown' } }), 'needs_review');
  assert.equal(verdictOf({ ...all, requirements: { status: 'unknown' }, buyer: { status: 'fail' } }), 'not_eligible');
  const { timing, ...noTiming } = all;
  assert.equal(verdictOf(noTiming), 'needs_review');
});

test('a deadline that passes after the check turns an eligible lead not eligible on read', () => {
  const checks = Object.fromEntries(CHECKS.map((key) => [key, pass()]));
  const lead = {
    companyName: 'Acme Foods',
    lob: 'ERP',
    signals: { geography: 'USA', rfp: { detectedDeadline: '2026-12-01' }, eligibility: { verdict: 'eligible', checks, checkedAt: '2026-11-28T00:00:00Z' } },
  };
  const now = currentEligibility(lead, NOW);
  assert.equal(now.verdict, 'not_eligible');
  assert.equal(now.checks.timing.by, 'rules');
  // Before the deadline it stays as stored.
  assert.equal(currentEligibility(lead, new Date('2026-11-30T12:00:00Z').getTime()).verdict, 'eligible');
  assert.equal(currentEligibility({ signals: {} }, NOW), null);
});

test('which leads are checked: everything visible except website enquiries and not-relevant leads', () => {
  const visible = { companyName: 'Acme Foods', lob: 'ERP', discoveredAt: new Date(), signals: { geography: 'USA', postedAt: new Date().toISOString() } };
  assert.equal(needsCheck(visible), true);
  assert.equal(needsCheck({ ...visible, signals: { ...visible.signals, leadType: 'inbound_form' } }), false);
  assert.equal(needsCheck({ ...visible, signals: { ...visible.signals, workflow: { status: 'not_relevant' } } }), false);
  assert.equal(needsCheck({ ...visible, signals: { ...visible.signals, eligibility: { version: 7 } } }), false);
  assert.equal(needsCheck({ ...visible, signals: { ...visible.signals, eligibility: { version: 7 } } }, { force: true }), true);
  // Checked before the work-location question was added (version 7): read again.
  assert.equal(needsCheck({ ...visible, signals: { ...visible.signals, eligibility: { version: 6 } } }), true);
  // Hidden from the lists (India is outside Amzur's regions): not worth a model call.
  assert.equal(needsCheck({ ...visible, signals: { ...visible.signals, geography: 'India' } }), false);
});

test('page text: scripts, styles and entities removed', () => {
  const text = pageText('<html><script>var x=1</script><style>p{}</style><p>Name Cathy&nbsp Profile</p><p>Fish &amp; Chips &#39;x&#39;</p></html>');
  assert.equal(text, 'Name Cathy Profile\nFish & Chips ’x’');
});

test('no model available: no verdict is stored (the lead is tried again later)', async () => {
  if (process.env.ANTHROPIC_API_KEY) return;
  assert.equal(await checkEligibility(sers, { now: NOW, readPage: async () => null }), null);
});

test('software / SaaS companies are buyers; an IT services firm never is, whatever the model says (2026-12-06)', async () => {
  const lead = { companyName: 'Yes Energy', lob: 'Extended', signals: { geography: 'USA', postedAt: recent, tavilyUrl: 'https://job-boards.greenhouse.io/yesenergy/jobs/5485712008' } };
  const answer = (buyerKind) => ({
    buyerKind,
    checks: Object.fromEntries(CHECKS.map((key) => [key, { status: 'pass', finding: 'ok', quote: null }])),
    summary: 'Amzur can reach out.',
    nextStep: 'Contact the talent team.',
  });
  const run = (l, kind) => checkEligibility(l, { now: NOW, readPage: async () => null, ask: async () => answer(kind) });
  const saas = await run(lead, 'software_company');
  assert.equal(saas.buyerKind, 'software_company');
  assert.equal(saas.verdict, 'eligible');
  const firm = await run({ ...lead, companyName: 'Coderio' }, 'it_services');
  assert.equal(firm.checks.buyer.status, 'fail');
  assert.equal(firm.verdict, 'not_eligible');
  assert.equal(firm.nextStep, null);
  assert.equal((await run({ ...lead, companyName: 'Tapestry' }, 'big_tech')).verdict, 'not_eligible');
  // LinkedIn asks are not subject to the IT-firm rule.
  assert.equal((await run({ ...lead, signals: { ...lead.signals, leadType: 'linkedin_post' } }, 'it_services')).verdict, 'eligible');
});

test('non-profits and public bodies outside Texas are never buyers (Wikimedia, 2026-12-06)', async () => {
  const lead = { companyName: 'Wikimedia Foundation', lob: 'Extended', signals: { geography: 'USA', postedAt: recent } };
  const answer = (buyerKind) => ({ buyerKind, checks: Object.fromEntries(CHECKS.map((key) => [key, { status: 'pass', finding: 'ok', quote: null }])), summary: '' });
  const run = (l, kind) => checkEligibility(l, { now: NOW, readPage: async () => null, ask: async () => answer(kind) });
  assert.equal((await run(lead, 'non_profit')).verdict, 'not_eligible');
  assert.equal((await run({ ...lead, companyName: 'Port Authority' }, 'public_sector')).verdict, 'not_eligible');
  assert.equal((await run({ ...lead, companyName: 'Travis County', signals: { ...lead.signals, location: 'Austin, TX' } }, 'public_sector')).verdict, 'eligible');
  assert.equal((await run({ ...lead, companyName: 'Acme Foods' }, 'other_business')).verdict, 'eligible');
  // A school district's ERP RFP is a buyer outside Texas too (Harlem Unit School District 122, 2026-12-07); its other RFPs are not.
  const school = {
    companyName: 'Harlem Unit School District 122',
    lob: 'ERP',
    signals: { geography: 'USA', postedAt: recent, rfp: { detectedDeadline: '2027-01-15' }, sourceTitle: 'ERP Software & Implementation - Request for Proposals' },
  };
  assert.equal((await run(school, 'public_sector')).checks.buyer.status, 'pass');
  const bus = { ...school, lob: 'Application Development', signals: { ...school.signals, sourceTitle: 'School Bus Routing App - Request for Proposals' } };
  assert.equal((await run(bus, 'public_sector')).checks.buyer.status, 'fail');
});
