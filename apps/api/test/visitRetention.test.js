// Website visits are kept for 30 days (lib/visitRetention.js, 2026-12-29).
const test = require('node:test');
const assert = require('node:assert/strict');
const { deleteOldVisits } = require('../src/lib/visitRetention');

test('only website visits older than 30 days are deleted', async () => {
  const now = Date.parse('2026-12-29T12:00:00Z');
  let visits = ['2026-11-25T00:00:00Z', '2026-11-29T11:59:00Z', '2026-11-29T12:01:00Z', '2026-12-29T00:00:00Z'].map((at) => new Date(at));
  const prisma = {
    webVisit: {
      deleteMany: async ({ where }) => {
        const before = visits.length;
        visits = visits.filter((at) => !(at < where.createdAt.lt));
        return { count: before - visits.length };
      },
    },
  };
  assert.equal(await deleteOldVisits(prisma, now), 2);
  assert.deepEqual(visits.map((at) => at.toISOString().slice(0, 16)), ['2026-11-29T12:01', '2026-12-29T00:00']);
});
