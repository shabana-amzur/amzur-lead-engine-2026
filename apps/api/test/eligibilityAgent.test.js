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

test('rules: a passed deadline fails without the model; a US public buyer does not (Pennsylvania SERS)', () => {
  const found = ruleFindings(sers, NOW);
  assert.equal(found.timing.status, 'fail');
  assert.match(found.timing.finding, /Deadline passed \(2026-11-30\)/);
  // US public bodies are buyers since 2026-12-08.
  assert.equal(found.buyer, undefined);
  const abroad = ruleFindings({ ...sers, companyName: 'Dublin City Council', website: null, signals: { ...sers.signals, geography: 'Europe', tavilyUrl: 'https://ted.europa.eu/notice/1' } }, NOW);
  assert.equal(abroad.buyer.status, 'fail');
  assert.match(abroad.buyer.finding, /outside the USA/);
  // Region is judged on its own: the USA is a target region for Legacy Modernization.
  assert.equal(found.service, undefined);
});

test('rules: open deadline, private buyer and target region raise nothing', () => {
  const lead = { companyName: 'Acme Foods', lob: 'ERP', signals: { geography: 'USA', postedAt: recent, rfp: { detectedDeadline: '2027-01-15' } } };
  assert.deepEqual(ruleFindings(lead, NOW), {});
});

test('rules: service outside its regions, closed job, deleted post, no open call', () => {
  assert.match(ruleFindings({ companyName: 'Acme GmbH', lob: 'Staffing', signals: { geography: 'Europe' } }, NOW).service.finding, /IT Staffing: USA \/ Canada only/);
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
  if (process.env.OPENAI_API_KEY) return;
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

test('non-profits and public bodies outside the USA are never buyers (Wikimedia, 2026-12-06; US public bodies since 2026-12-08)', async () => {
  const lead = { companyName: 'Wikimedia Foundation', lob: 'Extended', signals: { geography: 'USA', postedAt: recent } };
  const answer = (buyerKind) => ({ buyerKind, checks: Object.fromEntries(CHECKS.map((key) => [key, { status: 'pass', finding: 'ok', quote: null }])), summary: '' });
  const run = (l, kind) => checkEligibility(l, { now: NOW, readPage: async () => null, ask: async () => answer(kind) });
  assert.equal((await run(lead, 'non_profit')).verdict, 'not_eligible');
  // A US public body is a buyer (Clean Power Alliance, 2026-12-08); one abroad, or one not placed anywhere, is not.
  assert.equal((await run({ ...lead, companyName: 'Port Authority' }, 'public_sector')).verdict, 'eligible');
  assert.equal((await run({ ...lead, companyName: 'Clean Power Alliance', signals: { postedAt: recent } }, 'public_sector')).verdict, 'not_eligible');
  const cpa = { companyName: 'Clean Power Alliance', lob: 'Extended', signals: { postedAt: recent, tavilyUrl: 'https://example.com/cpa' } };
  const readCpa = async () => ({ url: 'https://example.com/cpa', text: 'Buyer Clean Power Alliance of Southern Califor SpecialDistrict · CA, US. Request for proposals: software development.' });
  assert.equal((await checkEligibility(cpa, { now: NOW, readPage: readCpa, ask: async () => answer('public_sector') })).verdict, 'eligible');
  assert.equal((await run({ ...lead, companyName: 'Dublin City Council', signals: { ...lead.signals, geography: 'Europe' } }, 'public_sector')).verdict, 'not_eligible');
  assert.equal((await run({ ...lead, companyName: 'Travis County', signals: { ...lead.signals, location: 'Austin, TX' } }, 'public_sector')).verdict, 'eligible');
  assert.equal((await run({ ...lead, companyName: 'Acme Foods' }, 'other_business')).verdict, 'eligible');
  // A school district's ERP RFP is a buyer anywhere (Harlem Unit School District 122, 2026-12-07); its other RFPs only in the USA.
  const school = {
    companyName: 'Harlem Unit School District 122',
    lob: 'ERP',
    signals: { geography: 'USA', postedAt: recent, rfp: { detectedDeadline: '2027-01-15' }, sourceTitle: 'ERP Software & Implementation - Request for Proposals' },
  };
  assert.equal((await run(school, 'public_sector')).checks.buyer.status, 'pass');
  const bus = { ...school, lob: 'Application Development', signals: { ...school.signals, sourceTitle: 'School Bus Routing App - Request for Proposals' } };
  assert.equal((await run(bus, 'public_sector')).checks.buyer.status, 'pass');
  const abroad = (l) => ({ ...l, companyName: 'Cork City School District', signals: { ...l.signals, geography: 'Europe' } });
  assert.equal((await run(abroad(school), 'public_sector')).checks.buyer.status, 'pass');
  assert.equal((await run(abroad(bus), 'public_sector')).checks.buyer.status, 'fail');
});

test('a lead the team kept shows Needs review, not Not eligible', () => {
  const pass = { status: 'pass' };
  const eligibility = {
    verdict: 'not_eligible',
    summary: 'Not eligible: a staffing firm.',
    checks: { opportunity: pass, timing: pass, buyer: { status: 'fail' }, service: pass, requirements: pass, contact: pass },
  };
  const lead = (workflow) => ({ signals: { postedAt: new Date().toISOString(), eligibility, ...(workflow ? { workflow } : {}) } });
  assert.equal(currentEligibility(lead()).verdict, 'not_eligible');
  const restored = currentEligibility(lead({ status: 'new', cleanup: { at: '2026-12-16' } }));
  assert.equal(restored.verdict, 'needs_review');
  assert.equal(restored.summary, 'Kept by the team. The check found: a staffing firm.');
  assert.equal(currentEligibility(lead({ verified: true })).verdict, 'needs_review');
  assert.equal(currentEligibility(lead({ status: 'not_relevant', cleanup: { at: '2026-12-16' } })).verdict, 'not_eligible');
});
