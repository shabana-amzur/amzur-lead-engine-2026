// Automatic Apollo company lookups (lib/autoEnrichCompanies.js), 100 credits a week.
const test = require('node:test');
const assert = require('node:assert/strict');
const apollo = require('../src/lib/apollo');
const { enrichNewLeads, enrichedUpdate, creditsUsedThisWeek, industryFrom } = require('../src/lib/autoEnrichCompanies');

const day = 24 * 60 * 60 * 1000;
const now = Date.parse('2026-12-07T12:00:00Z');

test('the weekly budget counts only lookups that found a company in the last 7 days', () => {
  const leads = [
    { signals: { apolloAuto: { at: new Date(now - day).toISOString(), found: true } } },
    { signals: { apolloAuto: { at: new Date(now - day).toISOString(), found: false } } },
    { signals: { apolloAuto: { at: new Date(now - 8 * day).toISOString(), found: true } } },
    { signals: {} },
  ];
  assert.equal(creditsUsedThisWeek(leads, now), 1);
});

test('an Apollo profile fills in size, revenue, LinkedIn industry and the dashboard industry', () => {
  const lead = { companyName: 'Acme Health', industry: 'Other', signals: { company: { website: 'https://acme.health' }, activity: [] } };
  const company = { employees: 240, revenue: 45000000, revenuePrinted: '45M', industry: 'hospital & health care', keywords: ['patient care'], description: 'A health system.', founded: '2001' };
  const data = enrichedUpdate(lead, company, '2026-12-07T12:00:00Z');
  assert.equal(data.employees, 240);
  assert.equal(data.revenue, 45000000);
  assert.equal(data.signals.company.linkedinIndustry, 'hospital & health care');
  assert.equal(data.signals.apollo.company, company);
  assert.deepEqual(data.signals.apolloAuto, { at: '2026-12-07T12:00:00Z', found: true });
  assert.equal(data.industry, industryFrom('hospital & health care · patient care · A health system.'));
  // Not in Apollo: only marked as tried.
  const missing = enrichedUpdate(lead, null, '2026-12-07T12:00:00Z');
  assert.equal(missing.signals.apolloAuto.found, false);
  assert.equal(missing.employees, undefined);
});

test('lookups stop when the weekly budget is used', async () => {
  const saved = { key: process.env.APOLLO_API_KEY, enrich: apollo.enrichCompany };
  process.env.APOLLO_API_KEY = 'test';
  const recent = new Date(now - day).toISOString();
  const spent = Array.from({ length: 99 }, (_, i) => ({ id: `s${i}`, companyName: `Spent ${i}`, signals: { apolloAuto: { at: recent, found: true } } }));
  const fresh = (id) => ({ id, companyName: id, lob: 'Staffing', discoveredAt: new Date(now).toISOString(), postedAt: null, signals: { geography: 'USA', company: { website: `https://${id}.com` }, postedAt: new Date(now).toISOString() } });
  const leads = [...spent, fresh('a'), fresh('b'), fresh('c')];
  const updates = [];
  const prisma = { lead: { findMany: async () => leads, findUnique: async ({ where }) => leads.find((l) => l.id === where.id), update: async (u) => updates.push(u) } };
  let calls = 0;
  apollo.enrichCompany = async () => {
    calls++;
    return { employees: 120, industry: 'computer software', keywords: [] };
  };
  try {
    const result = await enrichNewLeads(prisma, { now, log: () => {} });
    assert.equal(calls, 1, 'one credit left this week');
    assert.equal(result.creditsLeft, 0);
  } finally {
    apollo.enrichCompany = saved.enrich;
    if (saved.key === undefined) delete process.env.APOLLO_API_KEY;
    else process.env.APOLLO_API_KEY = saved.key;
  }
});

test('the AI eligibility check waits for the company size and skips companies outside the ICP', () => {
  const { needsCheck } = require('../src/lib/eligibilityAgent');
  const posted = new Date().toISOString();
  const base = (over) => ({ companyName: 'Acme', lob: 'Staffing', discoveredAt: posted, ...over, signals: { geography: 'USA', postedAt: posted, ...(over.signals || {}) } });
  // Size unknown, website known, Apollo not tried yet: wait.
  assert.equal(needsCheck(base({ signals: { company: { website: 'https://acme.com' } } })), false);
  // Apollo tried and didn't know the company: go ahead.
  assert.equal(needsCheck(base({ signals: { company: { website: 'https://acme.com' }, apolloAuto: { at: posted, found: false } } })), true);
  // Too big for IT Staffing: never.
  assert.equal(needsCheck(base({ employees: 50000, signals: { company: { website: 'https://acme.com' } } })), false);
});

test('companies of known size are looked up too, after the unknown sizes (tech stack, 2026-12-16)', () => {
  const { leadsToEnrich } = require('../src/lib/autoEnrichCompanies');
  const posted = new Date().toISOString();
  const lead = (id, over = {}) => ({ id, companyName: id, lob: 'Staffing', discoveredAt: posted, ...over, signals: { geography: 'USA', postedAt: posted, company: { website: `https://${id}.com` }, ...(over.signals || {}) } });
  const known = lead('known', { employees: 300 });
  const unknown = lead('unknown');
  const done = lead('done', { signals: { apolloAuto: { at: posted, found: true } } });
  assert.deepEqual(leadsToEnrich([known, unknown, done]).map((l) => l.id), ['unknown', 'known']);
  // A LinkedIn post of known size: no tech stack for posts, so no credit.
  const post = lead('post', { employees: 300, signals: { leadType: 'linkedin_post' } });
  assert.ok(!leadsToEnrich([post]).some((l) => l.id === 'post'));
});
