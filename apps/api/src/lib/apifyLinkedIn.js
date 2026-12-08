// LinkedIn asks within hours (decided 2026-12-03): Google (Serper) only finds a
// LinkedIn post once it has indexed it, hours to weeks later; by then a genuine
// ask has dozens of vendor replies. Apify's "LinkedIn Post Search Scraper (No
// Cookies)" (harvestapi/linkedin-post-search) searches LinkedIn's own post
// search, newest first, for posts from the last 24 hours. It uses no LinkedIn
// account. It is a third-party scraper (LinkedIn's terms don't allow scraping),
// so the feed may stop working; the Serper searches stay in place regardless.
//
// The results go through the same filters and confirmation on LinkedIn as every
// other LinkedIn post (saveLinkedInLead in services/discoveryEngine.js).
//
// Cost: pay per post returned (about $2 per 1,000). At most one run per 6-hour
// block (UTC 0-6, 6-12, 12-18, 18-24), with the 2-hourly LinkedIn refresh, and
// at most APIFY_MONTHLY_BUDGET_USD (default $4.50, inside Apify's free $5
// credit) a month: posts are counted in the database (SearchUsage) and each run
// is capped at what is left. Without APIFY_TOKEN nothing runs.
// CommonJS so scripts and tests can use it.
const axios = require('axios');
const { reserveUsage, usageCount, addUsage } = require('./usageLimit');

const ACTOR = process.env.APIFY_LINKEDIN_ACTOR || 'harvestapi~linkedin-post-search';
const PRICE_PER_POST = 0.002;
const MONTHLY_BUDGET_USD = Math.max(0, parseFloat(process.env.APIFY_MONTHLY_BUDGET_USD || '4.5') || 0);
const MONTHLY_POSTS = Math.floor(MONTHLY_BUDGET_USD / PRICE_PER_POST);
const RUN_EVERY_HOURS = 6;
// Newest first, so a few per query cover a day; broad wording mostly returns noise.
const MAX_POSTS_PER_QUERY = 6;
const RUNS_PER_MONTH = 31 * (24 / RUN_EVERY_HOURS);
const POSTS_KEY = 'apify-linkedin-posts';
// Lead.source starts with this (Searches page report: lib/searchPerformance.js).
const SOURCE_PREFIX = 'Apify LinkedIn search';

// "looking to connect with" / "looking to partner with" added to each query (user,
// 2026-12-08: Michael Pettit's "Factor4 is looking to connect with a software
// development company" was missed); added inside the queries with OR, not as new
// queries, so the per-run post cap still covers every query.
// Precise asks only: broad wording ("looking for" AND "MVP") returned job ads,
// self-promotion and unrelated posts in the 2026-12-03 tests ("we are looking
// for" is how a buyer writes; "looking for" alone matched recruiters). LinkedIn search
// allows at most 5 AND / OR / NOT per query.
const APIFY_SEARCHES = [
  { query: '("looking for recommendations" OR "looking to connect with") AND ("software development company" OR "development agency" OR "AI development")', lob: 'Application Development', intent: 'Asked on LinkedIn for a development company' },
  { query: '("can anyone recommend" OR "looking to connect with") AND ("development company" OR "app developer" OR "dev team" OR "software company")', lob: 'Application Development', intent: 'Asked on LinkedIn for a development company' },
  { query: '("we are looking for" OR "looking to partner with") AND ("software development partner" OR "technology partner" OR "MVP development")', lob: 'Application Development', intent: 'Asked on LinkedIn for a development partner' },
  { query: '("looking for recommendations" OR "looking to connect with") AND ("AI company" OR "AI agency" OR "AI consultant" OR "automation partner")', lob: 'AI', intent: 'Asked on LinkedIn for an AI partner' },
  { query: '("can anyone recommend" OR "looking to connect with") AND (NetSuite OR "ERP partner" OR "ERP consultant" OR "ERP implementation")', lob: 'ERP', intent: 'Asked on LinkedIn for a NetSuite / ERP partner' },
  { query: '("we are looking for" OR "looking to partner with") AND ("NetSuite partner" OR "NetSuite consultant" OR "NetSuite implementation partner")', lob: 'ERP', intent: 'Asked on LinkedIn for a NetSuite partner' },
  { query: '"recommend" AND ("outgrown QuickBooks" OR "replace QuickBooks" OR "moving off QuickBooks")', lob: 'ERP', intent: 'Asked on LinkedIn for help moving off QuickBooks' },
  { query: '("can anyone recommend" OR "looking to connect with") AND ("AWS partner" OR "cloud migration" OR "Azure partner" OR "managed services provider")', lob: 'Cloud', intent: 'Asked on LinkedIn for a cloud partner' },
  { query: '("we are looking for" OR "looking to partner with") AND ("modernize our" OR "legacy system replacement" OR "application modernization partner")', lob: 'Legacy Modernization', intent: 'Asked on LinkedIn for a modernization partner' },
  { query: '("looking for recommendations" OR "looking to connect with") AND ("offshore development team" OR "dedicated development team" OR "nearshore team")', lob: 'Extended', intent: 'Asked on LinkedIn for a dedicated development team' },
];

/** The 6-hour block (UTC) this run belongs to: one Apify run per block. */
const blockKey = (date = new Date()) => `apify-linkedin-run-${Math.floor(date.getUTCHours() / RUN_EVERY_HOURS)}`;

/** An Apify post as a search result (the shape every provider returns). */
function toResult(item) {
  return {
    title: (item.author && item.author.name) || '',
    url: String(item.linkedinUrl || '').replace(/[?#].*$/, ''),
    content: String(item.content || '').slice(0, 3000),
    published_date: (item.postedAt && item.postedAt.date) || null,
    provider: 'apify',
  };
}

/**
 * Run the Apify searches when due and within budget.
 * @returns {Promise<{ search: object, results: object[] }[]>} grouped like the scan's own searches
 */
async function fetchApifyLinkedIn({ force = false } = {}) {
  const token = process.env.APIFY_TOKEN;
  if (!token || !MONTHLY_POSTS) return [];
  if (!force && !(await reserveUsage(blockKey(), 1, 'day').catch(() => false))) return [];
  const { used } = await usageCount(POSTS_KEY, 'month').catch(() => ({ used: Infinity }));
  const remaining = MONTHLY_POSTS - used;
  if (!(remaining > 0)) {
    console.log(`🔗 Apify LinkedIn search skipped: monthly budget used (${used} posts, about $${(used * PRICE_PER_POST).toFixed(2)})`);
    return [];
  }
  // Paced so the monthly budget lasts the month: each run gets its share (about 19 posts).
  const maxItems = Math.min(remaining, APIFY_SEARCHES.length * MAX_POSTS_PER_QUERY, Math.ceil(MONTHLY_POSTS / RUNS_PER_MONTH));
  const { data } = await axios.post(
    `https://api.apify.com/v2/acts/${ACTOR}/run-sync-get-dataset-items`,
    { searchQueries: APIFY_SEARCHES.map((s) => s.query), maxPosts: MAX_POSTS_PER_QUERY, postedLimit: '24h', sortBy: 'date' },
    // maxItems caps what a pay-per-result actor can charge for this run.
    { params: { maxItems, timeout: 150 }, headers: { Authorization: `Bearer ${token}` }, timeout: 170000 }
  );
  const items = Array.isArray(data) ? data.filter((item) => item && item.type !== 'error') : [];
  await addUsage(POSTS_KEY, items.length, 'month').catch(() => {});
  console.log(`🔗 Apify LinkedIn search: ${items.length} posts from the last 24 hours (about $${(items.length * PRICE_PER_POST).toFixed(2)}; ${used + items.length} of ${MONTHLY_POSTS} posts this month)`);
  const byQuery = new Map(APIFY_SEARCHES.map((s) => [s.query, []]));
  for (const item of items) {
    const query = item.query && item.query.search;
    if (byQuery.has(query) && item.linkedinUrl) byQuery.get(query).push(toResult(item));
  }
  return APIFY_SEARCHES.map((s) => ({
    search: { kind: 'linkedin', lob: s.lob, intent: s.intent, query: `${SOURCE_PREFIX}: ${s.query}` },
    results: byQuery.get(s.query),
  }));
}

module.exports = { fetchApifyLinkedIn, APIFY_SEARCHES, SOURCE_PREFIX, toResult, blockKey };
