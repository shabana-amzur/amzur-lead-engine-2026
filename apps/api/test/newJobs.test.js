// "New job posted" on companies already on the dashboard, and deleting from Not relevant (user, 2026-12-14).
const test = require('node:test');
const assert = require('node:assert/strict');
const { noteNewJobs, worthNoting } = require('../src/lib/newJobs');
const { fetchAmzurJobSearch } = require('../src/lib/amzurJobSearch');
const { deleteNotRelevant } = require('../src/lib/deleteNotRelevant');

const job = (extra) => ({ lob: 'Staffing', title: 'Java Developer (Contract)', url: 'https://jobs.lever.co/acme/2', boardId: 'lever:acme', company: 'Acme', companyKnown: true, location: 'Austin, TX', postedAt: '2026-12-14T08:00:00Z', ...extra });
const acme = (signals) => ({ id: 'a', companyName: 'Acme', signals: { tavilyUrl: 'https://jobs.lever.co/acme/1', sourceTitle: 'QA Engineer', openItRoles: { roles: [{ title: 'Data Engineer' }] }, ...signals } });
function db(leads) {
  const rows = new Map(leads.map((l) => [l.id, l]));
  return { rows, lead: { findMany: async () => [...rows.values()], findUnique: async ({ where }) => rows.get(where.id) || null, update: async ({ where, data }) => Object.assign(rows.get(where.id), data) } };
}
const open = (...urls) => new Map([['lever:acme', new Set(urls)]]);

test('a new job at a listed company is noted once, with an activity entry', async () => {
  const prisma = db([acme()]);
  const checked = { postings: [job(), job({ url: 'https://jobs.lever.co/acme/3', location: 'Remote - US' })], openUrls: open('https://jobs.lever.co/acme/2', 'https://jobs.lever.co/acme/3') };
  assert.equal(await noteNewJobs(prisma, checked), 1);
  const s = prisma.rows.get('a').signals;
  assert.equal(s.newJobs.length, 1);
  assert.equal(s.newJobs[0].location, 'Austin, TX; Remote - US');
  assert.match(s.activity[0].detail, /New job posted: Java Developer/);
  assert.equal(await noteNewJobs(prisma, checked), 0);
  assert.equal(s.tavilyUrl, 'https://jobs.lever.co/acme/1');
});

test('roles already shown, Not relevant companies and other companies get no note', async () => {
  const prisma = db([acme(), { ...acme({ workflow: { status: 'not_relevant' } }), id: 'b' }, { id: 'c', companyName: 'Other', signals: {} }]);
  const postings = [job({ title: 'Data Engineer' }), job({ title: 'QA Engineer' }), job({ url: 'https://jobs.lever.co/acme/1' })];
  assert.equal(await noteNewJobs(prisma, { postings, openUrls: open() }), 0);
  assert.ok([...prisma.rows.values()].every((l) => !l.signals.newJobs));
});

test('the rules for a new lead apply to the note', () => {
  assert.equal(worthNoting(job()), true);
  assert.equal(worthNoting(job({ directContract: true })), false);
  assert.equal(worthNoting(job({ location: 'Bengaluru, India' })), false);
  assert.equal(worthNoting(job({ location: 'London, UK' })), false); // IT Staffing: USA only
  assert.equal(worthNoting(job({ lob: 'ERP', title: 'NetSuite Administrator', location: 'London, UK' })), true);
  assert.equal(worthNoting(job({ title: 'SAP Developer (Contract)' })), false);
});

test('a note goes when its posting is taken down, and stays when the board was not read', async () => {
  const noted = { title: 'Java Developer (Contract)', url: 'https://jobs.lever.co/acme/2', foundAt: '2026-12-13T00:00:00Z' };
  const prisma = db([acme({ newJobs: [noted] })]);
  await noteNewJobs(prisma, { postings: [], openUrls: new Map() });
  assert.equal(prisma.rows.get('a').signals.newJobs.length, 1);
  await noteNewJobs(prisma, { postings: [], openUrls: open('https://jobs.lever.co/acme/1') });
  assert.deepEqual(prisma.rows.get('a').signals.newJobs, []);
});

test('the job search notes the posting itself, reading the whole text for benefits', async () => {
  const run = async (text) => {
    const prisma = db([acme()]);
    const board = { id: 'lever:acme', kind: 'lever', slug: 'acme', company: 'Acme', failures: 0, active: true, checkedAt: null };
    prisma.jobBoard = { findMany: async ({ where }) => (where?.id ? [] : [board]), createMany: async () => ({ count: 0 }), update: async () => ({}), count: async () => 1 };
    await fetchAmzurJobSearch(prisma, { read: async () => [{ title: 'Java Developer (Contract)', text, url: 'https://jobs.lever.co/acme/2', location: 'Austin, TX', postedAt: new Date().toISOString() }] });
    return prisma.rows.get('a').signals.newJobs || [];
  };
  assert.equal((await run('6-month contract')).length, 1);
  assert.equal((await run(`6-month contract. ${'About us. '.repeat(400)} Benefits: medical, dental and vision insurance, 401(k) match and paid time off. You will be a W-2 employee of Acme.`)).length, 0);
});

test('deleting: only Not relevant leads, on the skip list first, never if that fails', async () => {
  const lead = (id, status) => ({ id, companyName: `Co ${id}`, signals: { tavilyUrl: `https://x.com/${id}`, workflow: { status } } });
  const make = (fail) => {
    const rows = new Map([lead('1', 'not_relevant'), lead('2', 'not_relevant'), lead('3', 'new')].map((l) => [l.id, l]));
    const log = [];
    const match = (where) => [...rows.values()].filter((l) => where.id.in.includes(l.id) && l.signals.workflow.status === where.signals.equals);
    return { rows, log, signalCheck: { createMany: async ({ data }) => { if (fail) throw new Error('down'); log.push(...data); return { count: data.length }; } },
      leadSnapshot: { deleteMany: async () => ({ count: 0 }) }, webVisit: { updateMany: async () => ({ count: 0 }) }, $transaction: (list) => Promise.all(list),
      lead: { findMany: async ({ where }) => match(where), deleteMany: async ({ where }) => { const hit = match(where); hit.forEach((l) => rows.delete(l.id)); return { count: hit.length }; } } };
  };
  const prisma = make();
  const result = await deleteNotRelevant(prisma, ['1', '3', '1', 5, null], 'Asha');
  assert.equal(result.deleted, 1);
  assert.equal(result.skipped, 1);
  assert.deepEqual([...prisma.rows.keys()], ['2', '3']);
  assert.ok(prisma.log.some((row) => row.key === 'dismissed:1' || /^dismissed:/.test(row.key)));
  assert.match(prisma.log[0].outcome, /by Asha$/);
  assert.match((await deleteNotRelevant(prisma, [], 'Asha')).error, /Select/);
  assert.match((await deleteNotRelevant(prisma, 'all', 'Asha')).error, /Select/);
  const broken = make(true);
  await assert.rejects(deleteNotRelevant(broken, ['1'], 'Asha'));
  assert.equal(broken.rows.size, 3);
});
