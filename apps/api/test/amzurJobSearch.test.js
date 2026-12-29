// Amzur-job-search API (lib/amzurJobSearch.js, 2026-12-13).
const test = require('node:test');
const assert = require('node:assert/strict');
const { matchJob, nameFromSlug, rememberBoards, checkBoards, fetchAmzurJobSearch } = require('../src/lib/amzurJobSearch');

/** A stand-in for the JobBoard table. */
function fakePrisma(boards = []) {
  const rows = new Map(boards.map((b) => [b.id, { failures: 0, active: true, checkedAt: null, company: null, ...b }]));
  return {
    rows,
    lead: { findMany: async () => [] },
    jobBoard: {
      createMany: async ({ data }) => {
        let count = 0;
        for (const row of data) if (!rows.has(row.id)) (rows.set(row.id, { failures: 0, active: true, checkedAt: null, ...row }), count++);
        return { count };
      },
      findMany: async ({ take, where }) => [...rows.values()].filter((r) => !where?.id?.in || where.id.in.includes(r.id)).filter((r) => r.active).sort((a, b) => (a.checkedAt ? +a.checkedAt : 0) - (b.checkedAt ? +b.checkedAt : 0)).slice(0, take),
      update: async ({ where, data }) => Object.assign(rows.get(where.id), data),
      updateMany: async ({ where, data }) => (where.id.in.forEach((id) => Object.assign(rows.get(id), data)), { count: where.id.in.length }),
      count: async () => rows.size,
    },
  };
}

test('postings that could be an opportunity: contract IT, NetSuite, VB6 / Oracle Forms', () => {
  assert.equal(matchJob({ title: 'Senior Data Engineer (Contract)', text: '6-month contract' }), 'Staffing');
  assert.equal(matchJob({ title: 'Salesforce Developer - Contract', text: 'contract role' }), 'Staffing');
  assert.equal(matchJob({ title: 'NetSuite Administrator' }), 'ERP');
  assert.equal(matchJob({ title: 'Software Developer', text: 'support our Oracle Forms applications' }), 'Legacy Modernization');
  assert.equal(matchJob({ title: 'Senior Data Engineer', text: 'Full-time, benefits' }), null);
  assert.equal(matchJob({ title: 'Accountant (Contract)', text: 'contract' }), null);
  assert.equal(nameFromSlug('eko-health'), 'Eko Health');
});

test('boards are added once, from any Greenhouse / Lever / Ashby link', async () => {
  const prisma = fakePrisma();
  const added = await rememberBoards(prisma, [
    { url: 'https://job-boards.greenhouse.io/acme/jobs/123' },
    { url: 'https://boards.greenhouse.io/Acme/jobs/456' },
    { url: 'https://jobs.lever.co/beta/abc' },
    { url: 'https://www.linkedin.com/posts/x' },
  ], 'search');
  assert.equal(added, 2);
  assert.deepEqual([...prisma.rows.keys()].sort(), ['greenhouse:acme', 'lever:beta']);
  assert.equal(await rememberBoards(prisma, [{ url: 'https://jobs.lever.co/beta/def' }], 'search'), 0);
});

test('only postings new since the last check are returned, and the board is marked checked', async () => {
  const now = new Date('2026-12-13T12:00:00Z');
  const prisma = fakePrisma([{ id: 'lever:beta', kind: 'lever', slug: 'beta', company: 'Beta', checkedAt: new Date('2026-12-12T12:00:00Z') }]);
  const read = async () => [
    { title: 'QA Engineer (Contract)', text: 'contract', url: 'https://jobs.lever.co/beta/1', postedAt: '2026-12-13T08:00:00Z', location: 'Austin, TX' },
    { title: 'QA Engineer (Contract)', text: 'contract', url: 'https://jobs.lever.co/beta/2', postedAt: '2026-12-11T08:00:00Z' },
    { title: 'Office Manager', text: '', url: 'https://jobs.lever.co/beta/3', postedAt: '2026-12-13T08:00:00Z' },
  ];
  const { postings } = await checkBoards(prisma, { now, read });
  assert.deepEqual(postings.map((p) => p.url), ['https://jobs.lever.co/beta/1']);
  const row = prisma.rows.get('lever:beta');
  assert.equal(+row.checkedAt, +now);
  assert.equal(row.openJobs, 3);
  assert.equal(row.matches[0].title, 'QA Engineer (Contract)');
});

test('an unreadable board is dropped after 5 failed checks', async () => {
  const prisma = fakePrisma([{ id: 'ashby:gone', kind: 'ashby', slug: 'gone', failures: 4 }]);
  const { unreadable } = await checkBoards(prisma, { read: async () => null });
  assert.equal(unreadable, 1);
  assert.equal(prisma.rows.get('ashby:gone').active, false);
});

test('the scan gets the postings as search results: "Role at Company", USA-only IT Staffing', async () => {
  const prisma = fakePrisma([{ id: 'lever:beta', kind: 'lever', slug: 'beta', company: 'Beta' }]);
  const read = async () => [{ title: 'Data Engineer (Contract)', text: 'contract', url: 'https://jobs.lever.co/beta/9', postedAt: new Date().toISOString() }];
  const groups = await fetchAmzurJobSearch(prisma, { read });
  const staffing = groups.find((g) => g.search.lob === 'Staffing');
  assert.deepEqual(staffing.search.requireRegion, ['USA', 'Canada']);
  assert.equal(staffing.results[0].title, 'Data Engineer (Contract) at Beta');
  assert.equal(staffing.results[0].provider, 'amzur-job-search');
});

test('reading stops at the time limit; boards left over keep their place for the next scan', async () => {
  const prisma = fakePrisma([{ id: 'lever:a', kind: 'lever', slug: 'a' }]);
  const { boards, leftOver } = await checkBoards(prisma, { read: async () => [], timeLimitMs: -1 });
  assert.deepEqual([boards, leftOver], [0, 1]);
  assert.equal(prisma.rows.get('lever:a').checkedAt, null);
});

test("a board takes its lead's company name, so a new posting there isn't a second lead", async () => {
  const prisma = fakePrisma([{ id: 'lever:project44-inc', kind: 'lever', slug: 'project44-inc', company: null }]);
  prisma.lead.findMany = async () => [{ companyName: 'project44', signals: { tavilyUrl: 'https://jobs.lever.co/project44-inc/1' } }];
  const read = async () => [{ title: 'Data Engineer (Contract)', text: 'contract', url: 'https://jobs.lever.co/project44-inc/2', postedAt: new Date().toISOString(), location: 'Chicago, IL' }];
  const [staffing] = await fetchAmzurJobSearch(prisma, { read });
  assert.equal(prisma.rows.get('lever:project44-inc').company, 'project44');
  assert.equal(staffing.results[0].company, 'project44');
  assert.match(staffing.results[0].content, /^Location: Chicago, IL\. /);
});

test('a name guessed from the link is marked as a guess and not saved on the board', async () => {
  const prisma = fakePrisma([{ id: 'ashby:acme-labs', kind: 'ashby', slug: 'acme-labs' }]);
  const read = async () => [{ title: 'QA Engineer (Contract)', text: 'contract', url: 'https://jobs.ashbyhq.com/acme-labs/1', postedAt: new Date().toISOString() }];
  const [staffing] = await fetchAmzurJobSearch(prisma, { read });
  assert.equal(staffing.results[0].company, null);
  assert.equal(staffing.results[0].companyGuess, 'Acme Labs');
  assert.equal(prisma.rows.get('ashby:acme-labs').company, null);
});

test('hourly checks: a posting is looked at once, and one that showed up late is not missed', async () => {
  const prisma = fakePrisma([{ id: 'lever:beta', kind: 'lever', slug: 'beta', company: 'Beta', checkedAt: new Date('2026-12-13T09:00:00Z') }]);
  const job = (id, postedAt) => ({ title: 'QA Engineer (Contract)', text: 'contract', url: `https://jobs.lever.co/beta/${id}`, postedAt });
  let jobs = [job(1, '2026-12-13T09:30:00Z')];
  const at = async (time) => (await checkBoards(prisma, { now: new Date(time), read: async () => jobs })).postings.map((p) => p.url.split('/').pop());
  assert.deepEqual(await at('2026-12-13T10:00:00Z'), ['1']);
  assert.deepEqual(await at('2026-12-13T11:00:00Z'), []); // not again
  jobs = [...jobs, job(2, '2026-12-13T08:00:00Z')]; // drafted at 8, public after 11
  assert.deepEqual(await at('2026-12-13T12:00:00Z'), ['2']);
  assert.deepEqual(await at('2026-12-13T13:00:00Z'), []);
  assert.equal(prisma.rows.get('lever:beta').matches.length, 2);
  jobs = [];
  await at('2026-12-20T12:00:00Z'); // both taken down
  assert.deepEqual(prisma.rows.get('lever:beta').matches, []);
});

test('the hourly run is due an hour after the boards were last read', async () => {
  const { jobSearchDue } = require('../src/lib/amzurJobSearch');
  const { isJobSearch, jobSearchRunning } = require('../src/lib/scanRuns');
  const now = Date.parse('2026-12-14T12:00:00Z');
  const read = (minutesAgo) => ({ jobBoard: { findFirst: async () => (minutesAgo === null ? null : { checkedAt: new Date(now - minutesAgo * 60000) }) } });
  assert.equal(await jobSearchDue(read(30), now), false);
  assert.equal(await jobSearchDue(read(60), now), true);
  assert.equal(await jobSearchDue(read(null), now), true);
  assert.equal(isJobSearch({ sources: { __mode: 'jobs' } }), true);
  assert.equal(isJobSearch({ sources: { __mode: 'linkedin' } }), false);
  assert.equal(isJobSearch({ sources: null }), false);
  assert.equal(await jobSearchRunning({ scanRun: { findMany: async () => [{ sources: {} }] } }, now), false);
});

test('boards with nothing new are saved together, not one database call each', async () => {
  const now = new Date('2026-12-29T12:00:00Z');
  const prisma = fakePrisma(Array.from({ length: 400 }, (_, i) => ({ id: `lever:c${i}`, kind: 'lever', slug: `c${i}`, company: `C${i}` })));
  let calls = 0;
  for (const name of ['update', 'updateMany']) {
    const original = prisma.jobBoard[name];
    prisma.jobBoard[name] = async (args) => (calls++, original(args));
  }
  const read = async (kind, slug) => {
    if (slug === 'c0') return null; // unreadable
    const job = { title: 'QA Engineer (Contract)', text: 'contract', url: 'https://jobs.lever.co/c1/1', postedAt: '2026-12-29T08:00:00Z' };
    return slug === 'c1' ? [job] : Array.from({ length: Number(slug.slice(1)) % 7 }, () => ({ title: 'Office Manager', url: 'x', postedAt: '2026-12-01T00:00:00Z' }));
  };
  const { boards, postings } = await checkBoards(prisma, { now, read });
  assert.deepEqual([boards, postings.length], [400, 1]);
  assert.equal(calls, 3); // unreadable, unchanged, and the one with a match
  assert.ok([...prisma.rows.values()].every((row) => +row.checkedAt === +now));
  assert.equal(prisma.rows.get('lever:c0').failures, 1);
  assert.equal(prisma.rows.get('lever:c1').matches.length, 1);
});
