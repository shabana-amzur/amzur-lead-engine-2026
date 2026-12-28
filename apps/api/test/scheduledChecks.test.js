// The checks the scheduled Claude task runs over HTTPS (lib/scheduledChecks.js,
// routes/checks.ts; user, 2026-12-28).
const test = require('node:test');
const assert = require('node:assert/strict');
const { clampLimit, dueItems, saveAnswers, CHECKS } = require('../src/lib/scheduledChecks');
const { isOpen } = require('../src/lib/apiAccess');

function fakePrisma(leads) {
  const updates = [];
  return {
    updates,
    lead: {
      findMany: async () => leads,
      findUnique: async ({ where }) => leads.find((lead) => lead.id === where.id) || null,
      update: async ({ where, data }) => {
        updates.push({ id: where.id, data });
        return { id: where.id, ...data };
      },
    },
  };
}

test('limits stay between 1 and 20, default 10', () => {
  assert.equal(clampLimit(undefined), 10);
  assert.equal(clampLimit('abc'), 10);
  assert.equal(clampLimit(0), 10);
  assert.equal(clampLimit('5'), 5);
  assert.equal(clampLimit(500), 20);
});

test('only the due and save routes are open, each for its own method', () => {
  for (const check of CHECKS) {
    assert.equal(isOpen('GET', `/api/checks/${check}/due`), true);
    assert.equal(isOpen('POST', `/api/checks/${check}/save`), true);
    assert.equal(isOpen('POST', `/api/checks/${check}/due`), false);
    assert.equal(isOpen('GET', `/api/checks/${check}/save`), false);
  }
  assert.equal(isOpen('GET', '/api/checks/requirement/due/extra'), false);
  assert.equal(isOpen('GET', '/api/checks'), false);
});

test('unknown checks are refused', async () => {
  await assert.rejects(() => dueItems(fakePrisma([]), 'outreach'), /Unknown check/);
  await assert.rejects(() => saveAnswers(fakePrisma([]), 'outreach', []), /Unknown check/);
});

test('a lead asked for by id is listed with the source read for it', async () => {
  const lead = { id: 'a1', companyName: 'Example County', lob: 'Application Development', signals: { tavilyUrl: 'https://example.gov/rfp' } };
  const read = [];
  const out = await dueItems(fakePrisma([lead]), 'requirement', {
    id: 'a1',
    readSource: async (url) => {
      read.push(url);
      return { text: 'The county seeks a vendor to build a permit portal.', from: 'Source page' };
    },
  });
  assert.deepEqual(read, ['https://example.gov/rfp']);
  assert.equal(out.items.length, 1);
  assert.equal(out.items[0].id, 'a1');
  assert.equal(out.items[0].source.from, 'Source page');
  assert.match(out.instructions, /\S/);
});

test('fee answers: unusable ones are reported, missing leads are not_found, good ones are saved', async () => {
  const lead = { id: 'r1', companyName: 'City of Example', lob: 'Application Development', signals: { rfp: { deadline: '2027-02-01' } } };
  const prisma = fakePrisma([lead]);
  const results = await saveAnswers(prisma, 'rfp-fee', [
    { id: 'r1', result: 'free', reason: 'The RFP says there is no cost to submit.', documentUrl: 'https://example.gov/rfp.pdf' },
    { id: 'r1', result: 'free', reason: 'No link given.' },
    { id: 'missing', result: 'unconfirmed', reason: 'x' },
  ], { by: 'Claude (scheduled check)', now: Date.parse('2026-12-28T12:00:00Z') });
  assert.deepEqual(results.map((r) => r.status), ['saved', 'unusable', 'not_found']);
  assert.equal(prisma.updates.length, 1);
  assert.equal(prisma.updates[0].data.signals.rfp.freeToApply.checkedBy, 'Claude (scheduled check)');
});

test('requirement answers are saved with who ran them', async () => {
  const lead = { id: 'q1', companyName: 'Example Co', lob: 'Cloud', signals: {} };
  const prisma = fakePrisma([lead]);
  const results = await saveAnswers(prisma, 'requirement', [
    { id: 'q1', answer: { description: 'They want a new customer portal built.', service: 'Application Development' }, source: { text: 'They want a new customer portal built.', from: 'Source page' } },
    { id: 'q1', answer: { description: '' } },
  ], { by: 'Claude (scheduled check)' });
  assert.deepEqual(results.map((r) => r.status), ['saved', 'unusable']);
  assert.equal(prisma.updates[0].data.signals.requirementBrief.by, 'Claude (scheduled check)');
  assert.equal(prisma.updates[0].data.lob, 'Application Development');
});
