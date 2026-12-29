// Reading every lead while downloading only the changed ones (lib/allLeads.js, 2026-12-29).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { allLeads, highestScoreFirst } = require('../src/lib/allLeads');

/** A stand-in for the database that counts the leads downloaded. */
function fakeDb(count) {
  const rows = new Map(Array.from({ length: count }, (_, i) => [`l${i}`, { version: '1', lead: { id: `l${i}`, companyName: `C${i}`, signals: { n: 0 } } }]));
  const db = {
    rows,
    downloaded: 0,
    $queryRawUnsafe: async () => [...rows].map(([id, { version }]) => ({ id, version })),
    lead: {
      findMany: async (args) => {
        const found = [...rows.values()].map(({ lead }) => structuredClone(lead)).filter((lead) => !args?.where || args.where.id.in.includes(lead.id));
        db.downloaded += found.length;
        return found;
      },
    },
    write: (id, lead) => rows.set(id, { version: String(Number(rows.get(id)?.version || 0) + 1), lead: { id, ...lead } }),
  };
  return db;
}

test('only changed, new and deleted leads cost a download, and the list is always current', async () => {
  const db = fakeDb(10);
  assert.equal((await allLeads(db)).length, 10);
  assert.equal(db.downloaded, 10);
  await allLeads(db);
  assert.equal(db.downloaded, 10); // nothing changed
  db.write('l3', { companyName: 'Renamed', signals: { n: 1 } });
  db.write('new', { companyName: 'New', signals: {} });
  db.rows.delete('l5');
  const leads = await allLeads(db);
  assert.equal(db.downloaded, 12);
  assert.deepEqual(leads, [...db.rows.values()].map(({ lead }) => lead));
});

test('changing a returned lead does not change the next answer', async () => {
  const db = fakeDb(2);
  (await allLeads(db))[0].signals.n = 99;
  assert.equal((await allLeads(db))[0].signals.n, 0);
});

test('calls at the same time, with a write in between, each return every lead', async () => {
  const db = fakeDb(20);
  await allLeads(db);
  const first = allLeads(db);
  db.write('l1', { companyName: 'A', signals: {} });
  const second = allLeads(db);
  db.write('l1', { companyName: 'B', signals: {} });
  const third = allLeads(db);
  for (const leads of await Promise.all([first, second, third])) assert.equal(leads.length, 20);
  assert.equal((await allLeads(db)).find((lead) => lead.id === 'l1').companyName, 'B');
});

test('when the stamps cannot be read, all leads are read as before', async () => {
  const db = fakeDb(3);
  db.$queryRawUnsafe = async () => { throw new Error('not allowed'); };
  assert.equal((await allLeads(db)).length, 3);
});

test('the deploy scripts share what they read through a file', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'leads-test-'));
  process.env.LEADS_CACHE_FILE = path.join(folder, 'leads');
  try {
    await allLeads(fakeDb(10));
    const nextScript = fakeDb(10);
    nextScript.write('l2', { companyName: 'Changed', signals: {} });
    const leads = await allLeads(nextScript);
    assert.equal(nextScript.downloaded, 1);
    assert.equal(leads.find((lead) => lead.id === 'l2').companyName, 'Changed');
  } finally {
    delete process.env.LEADS_CACHE_FILE;
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test('highest score first, leads without a score before them (as the database orders)', () => {
  const order = [{ leadScore: 5 }, { leadScore: null }, { leadScore: 90 }].sort(highestScoreFirst).map((lead) => lead.leadScore);
  assert.deepEqual(order, [null, 90, 5]);
});
