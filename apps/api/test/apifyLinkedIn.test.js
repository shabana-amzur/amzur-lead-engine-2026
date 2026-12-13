// LinkedIn asks within hours via Apify (lib/apifyLinkedIn.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { APIFY_SEARCHES, toResult, blockKey, fetchApifyLinkedIn } = require('../src/lib/apifyLinkedIn');

test('queries stay within LinkedIn search limits (5 AND / OR / NOT, 500 characters)', () => {
  for (const { query } of APIFY_SEARCHES) {
    assert.ok(query.length <= 500, query);
    assert.ok((query.match(/\b(AND|OR|NOT)\b/g) || []).length <= 5, query);
  }
});

test('an Apify post becomes a search result the LinkedIn path can read', () => {
  const result = toResult({
    linkedinUrl: 'https://www.linkedin.com/posts/nesrinabdelhakim_ai-activity-7533915242926473217-UgHm?utm=x',
    content: 'Looking for Recommendations (AI & Software Development Companies)',
    author: { name: 'Nesrin Abd Elhakim' },
    postedAt: { date: '2026-12-02T15:29:00.000Z' },
  });
  assert.equal(result.url, 'https://www.linkedin.com/posts/nesrinabdelhakim_ai-activity-7533915242926473217-UgHm');
  assert.equal(result.provider, 'apify');
  assert.equal(result.title, 'Nesrin Abd Elhakim');
});

test('one run per 6-hour block; nothing runs without a token', async () => {
  assert.equal(blockKey(new Date('2026-12-03T05:59:00Z')), 'apify-linkedin-run-0');
  assert.equal(blockKey(new Date('2026-12-03T06:00:00Z')), 'apify-linkedin-run-1');
  const saved = process.env.APIFY_TOKEN;
  delete process.env.APIFY_TOKEN;
  assert.deepEqual(await fetchApifyLinkedIn({ force: true }), []);
  if (saved) process.env.APIFY_TOKEN = saved;
});

test('every Apify ask also matches "looking to connect with" or "looking to partner with" (2026-12-08)', () => {
  const broad = APIFY_SEARCHES.filter(({ query }) => /"looking to (connect|partner) with"/.test(query));
  // All but the QuickBooks search, whose wording ("outgrown QuickBooks") is the ask itself.
  assert.ok(broad.length >= APIFY_SEARCHES.length - 1, `${broad.length} of ${APIFY_SEARCHES.length}`);
  const lobs = new Set(broad.map((s) => s.lob));
  for (const lob of ['Application Development', 'AI', 'ERP', 'Cloud', 'Legacy Modernization', 'Extended']) assert.ok(lobs.has(lob), lob);
});

test('"any recommendations ... for trusted ERP providers" is matched now (Mahmoud Reda, 2026-12-13)', () => {
  const erp = APIFY_SEARCHES.filter((s) => s.lob === 'ERP').map((s) => s.query).join(' ');
  assert.match(erp, /"recommendations"/);
  assert.match(erp, /"ERP providers"/);
});

test('each run gets an even share of the posts left over the 6-hour blocks left', () => {
  const { runShare } = require('../src/lib/apifyLinkedIn');
  // 13 Dec 16:00 UTC: 440 hours (74 blocks) to 1 Jan; 1,598 posts left -> 22 a run.
  assert.equal(runShare(1598, new Date('2026-12-13T16:00:00Z')), 22);
  // Last block of the month: everything left.
  assert.equal(runShare(100, new Date('2026-12-31T20:00:00Z')), 100);
  assert.equal(runShare(0, new Date('2026-12-13T16:00:00Z')), 0);
});
