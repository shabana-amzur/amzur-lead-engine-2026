// How each search has performed (Searches page): runs and results from the
// scan history (ScanRun.sources: results per query), and the leads it saved
// (Lead.source starts with the query) with what the team did with them.
// Event searches (funding, new leaders, acquisitions, SEC filings, competitor
// news) record a fixed source label, so they are reported as groups.
// CommonJS so scripts and tests can use it.
const { shownInMainList } = require('./leadVisibility');
const { checkIcp } = require('./icp');

// Lead.source prefixes of the event searches (services/discoveryEngine.js).
const EVENT_GROUPS = [
  { id: 'event-funding', intent: 'Recently funded and hiring IT roles', prefix: 'Funding news', kind: 'events' },
  { id: 'event-leader', intent: 'New CIO / CTO / CFO appointed', prefix: 'New leader news', kind: 'events' },
  { id: 'event-acquisition', intent: 'Completed acquisition', prefix: 'Acquisition news', kind: 'events' },
  { id: 'event-competitor-client', intent: 'News of a company hiring a competitor', prefix: 'Competitor client news', kind: 'events' },
  { id: 'event-sec', intent: 'New ERP project in an SEC filing', prefix: 'SEC filing', kind: 'events' },
];
// LinkedIn posts leaving a competitor: the query changes daily (8 competitor names a day).
const COMPETITOR_SWITCH = {
  id: 'competitor-switching',
  intent: 'Switching away from a competitor (LinkedIn, 8 competitor names a day)',
  prefix: 'site:linkedin.com/posts ("alternative to" OR "moving away from" OR "switching from")',
  kind: 'linkedin',
};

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
    { ...COMPETITOR_SWITCH, lob: 'auto', schedule: 'Daily', provider: 'Serper (Google)', paid: true, filters: [], match: (source) => source.startsWith(COMPETITOR_SWITCH.prefix), queryMatch: (query) => query.startsWith(COMPETITOR_SWITCH.prefix) },
    ...EVENT_GROUPS.map((group) => ({ ...group, lob: 'auto', schedule: 'Daily', provider: 'Google News / SEC EDGAR, company lookups paid', paid: false, filters: [], match: (source) => source.startsWith(group.prefix) })),
  ].map((row) => ({ ...row, runs: 0, results: 0, emptyRuns: 0, lastRunAt: null, leads: 0, shown: 0, verified: 0, notRelevant: 0, progressed: 0, lastLeadAt: null, notRelevantReasons: {} }));

  // Runs and results, from each scan's per-query result counts.
  const byQuery = new Map(rows.flatMap((row) => (row.queries || []).map((query) => [query, row])));
  const competitorRow = rows.find((row) => row.id === COMPETITOR_SWITCH.id);
  for (const run of scanRuns) {
    for (const [query, count] of Object.entries(run.sources || {})) {
      if (query.startsWith('__') || typeof count !== 'number') continue;
      const row = byQuery.get(query) || (competitorRow.queryMatch(query) ? competitorRow : null);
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

  return rows.map(({ match, queryMatch, prefix, queries, ...row }) => row);
}

module.exports = { searchPerformance, EVENT_GROUPS, COMPETITOR_SWITCH };
