// Checks for a search added or edited on the Searches page, before it is
// saved. Errors block saving; warnings are shown but allowed. Each source reads
// queries differently: Serper (Google) for LinkedIn and job boards honours
// quotes, OR, -exclusions and site:; Google News honours quotes and OR; Tavily
// (web searches) reads them loosely. CommonJS so scripts and tests can use it.

const KINDS = ['jobs', 'linkedin', 'web', 'news'];
// A job posting is a hiring signal, not a requirement for a service
// (2026-12-03): job searches are IT Staffing or Extended Team searches only.
const { HIRING_LOBS } = require('../config/recency');
const LOBS = ['auto', 'Cloud', 'ERP', 'Solution', 'Application Development', 'Legacy Modernization', 'Process Automation', 'AI', 'Extended', 'Offshore', 'Staffing'];

// Paid search requests a month: added LinkedIn searches run in the daily scan
// only (not the 2-hourly refresh), like the other added searches.
// Paid requests a month: web / job searches run in every full scan (3 a day since
// 2026-12-17); LinkedIn searches 4 times a day (lib/linkedinTurns.js).
const RUNS_PER_MONTH = { jobs: 90, linkedin: 120, web: 90, news: 0 };

/**
 * @param {{ kind: string, lob: string, intent: string, query: string }} search
 * @returns {{ errors: string[], warnings: string[], paidRunsPerMonth: number }}
 */
function validateSearch({ kind, lob, intent, query }) {
  const errors = [];
  const warnings = [];
  const q = String(query || '').trim();
  const name = String(intent || '').trim();

  if (!KINDS.includes(kind)) errors.push('Pick where to search: job boards, LinkedIn, RFP web search or news.');
  if (!LOBS.includes(lob)) errors.push('Pick a service, or "Service from the text".');
  if (name.length < 3 || name.length > 120) errors.push('Say what the search looks for (3–120 characters).');
  if (q.length < 3) errors.push('The query is empty.');
  if (q.length > 500) errors.push('The query is too long (500 characters at most).');

  if ((q.match(/"/g) || []).length % 2) errors.push('A quotation mark is not closed.');
  let depth = 0;
  for (const char of q) {
    depth += char === '(' ? 1 : char === ')' ? -1 : 0;
    if (depth < 0) break;
  }
  if (depth !== 0) errors.push('Brackets don’t match: every "(" needs a ")".');

  if (kind === 'linkedin' && !/\bsite:linkedin\.com\/posts\b/i.test(q)) errors.push('LinkedIn searches must start with site:linkedin.com/posts.');
  if (kind === 'jobs' && !/\bsite:(job-boards\.|boards\.)?(greenhouse\.io|lever\.co)\b/i.test(q)) {
    errors.push('Job board searches must include site:greenhouse.io or site:lever.co (the boards whose job links the tool can read).');
  }
  // NetSuite hiring signals (lib/netsuiteHiring.js) are the one exception.
  const netsuiteJobs = kind === 'jobs' && lob === 'ERP' && /\b(net ?suite|suitescript|suitecloud)\b/i.test(q);
  if (kind === 'jobs' && !HIRING_LOBS.has(lob) && !netsuiteJobs) {
    errors.push('A job posting is a hiring signal, not a requirement: job board searches must be for IT Staffing, Extended Team or Offshore Extended Team (or NetSuite ERP, for NetSuite job titles).');
  }
  if (netsuiteJobs) warnings.push('Only jobs whose title names NetSuite, SuiteScript or SuiteCloud are kept, labelled as a NetSuite hiring signal.');
  if (kind === 'news' && /\bsite:/i.test(q)) warnings.push('Google News reads site: filters loosely; results may come from other sites.');
  if (/\b(and|or|not)\b/.test(q.replace(/"[^"]*"/g, ''))) warnings.push('Write OR and AND in capitals; lower-case "or" is searched as a word.');

  // Google ignores words past the 32nd.
  const words = q.replace(/"[^"]*"/g, (phrase) => phrase.replace(/\s+/g, '_')).split(/\s+/).filter((word) => word && !/^(OR|AND)$/.test(word));
  if (kind !== 'web' && words.length > 32) warnings.push(`Google reads only the first 32 terms; this query has ${words.length}.`);
  if (kind === 'web' && /\bOR\b/.test(q)) warnings.push('Web searches run on Tavily first, which reads OR and quotes loosely; keep the query short and specific.');

  return { errors, warnings, paidRunsPerMonth: RUNS_PER_MONTH[kind] ?? 0 };
}

module.exports = { validateSearch, KINDS, LOBS, RUNS_PER_MONTH, HIRING_LOBS };
