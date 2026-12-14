// How each search has performed (Searches page): runs and results from the
// scan history (ScanRun.sources: results per query), and the leads it saved
// (Lead.source starts with the query) with what the team did with them.
// Event searches (funding, new leaders, acquisitions) record a
// fixed source label, so they are reported as groups.
// CommonJS so scripts and tests can use it.
const { shownInMainList } = require('./leadVisibility');
const { checkIcp } = require('./icp');

// Lead.source prefixes of the event searches (services/discoveryEngine.js).
const EVENT_GROUPS = [
  { id: 'event-funding', intent: 'Recently funded and hiring IT roles', prefix: 'Funding news', kind: 'events' },
  { id: 'event-leader', intent: 'New CIO / CTO / CFO appointed', prefix: 'New leader news', kind: 'events' },
  { id: 'event-acquisition', intent: 'Completed acquisition', prefix: 'Acquisition news', kind: 'events' },
  // LinkedIn asks from the last 24 hours (lib/apifyLinkedIn.js).
  { id: 'apify-linkedin', intent: 'LinkedIn asks within hours (Apify)', prefix: 'Apify LinkedIn search', kind: 'linkedin', schedule: 'Every 6 hours', provider: 'Apify (about $2 per 1,000 posts, capped monthly)', paid: true },
  // New postings on the watched job boards (lib/amzurJobSearch.js).
  { id: 'amzur-job-search', intent: 'New postings on watched job boards (Amzur-job-search API)', prefix: 'Amzur-job-search API', kind: 'events', provider: 'Free: the job boards’ public feeds', paid: false },
];

const PROGRESSED = new Set(['contacted', 'replied', 'meeting', 'won']);

/**
 * @param {{ catalog: object[], scanRuns: { startedAt: Date, sources: object }[], leads: object[] }} data
 * @returns {object[]} one row per search, with its numbers
 */
function searchPerformance({ catalog, scanRuns, leads }) {
  const rows = [
    // An edited search keeps the leads and runs of its original query.
    ...catalog.map((search) => {
      const queries = [...new Set([search.query, search.defaultQuery].filter(Boolean))];
      return { ...search, queries, match: (source) => queries.some((query) => source.startsWith(`${query} (`)) };
    }),
    ...EVENT_GROUPS.map((group) => ({ lob: 'auto', schedule: 'Daily', provider: 'Google News, company lookups paid', paid: false, filters: [], ...group, match: (source) => source.startsWith(group.prefix) })),
  ].map((row) => ({ ...row, runs: 0, results: 0, emptyRuns: 0, lastRunAt: null, leads: 0, shown: 0, verified: 0, notRelevant: 0, progressed: 0, lastLeadAt: null, notRelevantReasons: {} }));

  // Runs and results, from each scan's per-query result counts.
  const byQuery = new Map(rows.flatMap((row) => (row.queries || []).map((query) => [query, row])));
  for (const run of scanRuns) {
    for (const [query, count] of Object.entries(run.sources || {})) {
      if (query.startsWith('__') || typeof count !== 'number') continue;
      const row = byQuery.get(query);
      if (!row) continue;
      row.runs += 1;
      row.results += count;
      if (!count) row.emptyRuns += 1;
      if (!row.lastRunAt || run.startedAt > row.lastRunAt) row.lastRunAt = run.startedAt;
    }
  }

  // Leads, and what the team did with them.
  for (const lead of leads) {
    const source = lead.source || '';
    const row = rows.find((candidate) => candidate.match(source));
    if (!row) continue;
    const workflow = (lead.signals && lead.signals.workflow) || {};
    row.leads += 1;
    if (shownInMainList(lead, checkIcp(lead))) row.shown += 1;
    if (workflow.verified) row.verified += 1;
    if (workflow.status === 'not_relevant') {
      row.notRelevant += 1;
      const reason = String(workflow.notRelevantReason || 'No reason given').slice(0, 80);
      row.notRelevantReasons[reason] = (row.notRelevantReasons[reason] || 0) + 1;
    }
    if (PROGRESSED.has(workflow.status)) row.progressed += 1;
    if (!row.lastLeadAt || lead.discoveredAt > row.lastLeadAt) row.lastLeadAt = lead.discoveredAt;
  }

  return rows.map(({ match, prefix, queries, ...row }) => row);
}

module.exports = { searchPerformance, EVENT_GROUPS };
