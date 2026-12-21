// Web search with automatic fallback: Tavily -> Serper (Google results) -> You.com.
// Brave and Exa only serve the searches that name them.
// A provider is used when its API key is set; when one fails with a
// limit/auth error it is skipped for a while so a scan doesn't keep hitting it.
// All providers return the same shape:
//   { title, url, content, published_date, provider }
const axios = require('axios');
const { findOnAts } = require('./atsPostings');
const { reserveUsage, usageCount } = require('./usageLimit');
const { exaSearch } = require('./exaQuery');

const TIMEOUT_MS = 15000;
const COOLDOWN_MS = 30 * 60 * 1000; // skip a failing provider for 30 minutes

// provider name -> { until: timestamp, error } (per server instance)
const disabled = new Map();

// Serper allows 5 requests per second. A scan starts ~45 searches at once, so
// calls are spaced at least SERPER_GAP_MS apart, and a rate-limited call (429)
// is retried after a pause instead of switching to the next provider.
const SERPER_GAP_MS = 250;
let serperNextSlot = 0;
async function serperSlot() {
  const now = Date.now();
  const wait = Math.max(0, serperNextSlot - now);
  serperNextSlot = Math.max(now, serperNextSlot) + SERPER_GAP_MS;
  if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
}
async function withSerperRetry(call) {
  for (let attempt = 0; ; attempt++) {
    await serperSlot();
    try {
      return await call();
    } catch (error) {
      const status = error.response && error.response.status;
      if (status !== 429 || attempt >= 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
    }
  }
}

// Brave's credit plans cap requests per second (1/s on the lowest), so calls
// are spaced BRAVE_GAP_MS apart and a rate-limited call (429) is retried after
// a pause. A 429 that keeps coming back (e.g. credit used up) fails the call.
const BRAVE_GAP_MS = 1100;
let braveNextSlot = 0;

// Brave charges past its free $5 monthly credit (about 1,000 searches), so at
// most BRAVE_MONTHLY_LIMIT requests are sent per calendar month (UTC). The
// count lives in the database (lib/usageLimit.js) so all server instances share
// it, and every request is counted before it is sent, retries included. If the
// count can't be checked, Brave is not used: better no search than a charge.
const BRAVE_MONTHLY_LIMIT = Math.max(0, parseInt(process.env.BRAVE_MONTHLY_LIMIT || '1000', 10) || 0);
// Exa: searches a month, inside its free $10 monthly credit (see the provider below).
const EXA_MONTHLY_LIMIT = Math.max(0, parseInt(process.env.EXA_MONTHLY_LIMIT || '1000', 10) || 0);

class SearchLimitReached extends Error {
  constructor(message) {
    super(message);
    this.response = { status: 402, data: { message } }; // treated as "provider unavailable"
  }
}

/** Count one Brave request this month, or throw when the monthly limit is used up. */
async function reserveBraveRequest() {
  let allowed;
  try {
    allowed = await reserveUsage('brave', BRAVE_MONTHLY_LIMIT, 'month');
  } catch (error) {
    throw new SearchLimitReached(`Brave usage could not be checked (${error.message}); not using Brave`);
  }
  if (!allowed) throw new SearchLimitReached(`Brave monthly limit of ${BRAVE_MONTHLY_LIMIT} searches reached`);
}

/** Brave requests sent this calendar month (UTC) and the limit. */
async function braveUsage() {
  const { period, used } = await usageCount('brave', 'month');
  return { month: period, used, limit: BRAVE_MONTHLY_LIMIT };
}

async function withBraveRetry(call) {
  for (let attempt = 0; ; attempt++) {
    const now = Date.now();
    const wait = Math.max(0, braveNextSlot - now);
    braveNextSlot = Math.max(now, braveNextSlot) + BRAVE_GAP_MS;
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    await reserveBraveRequest();
    try {
      return await call();
    } catch (error) {
      const status = error.response && error.response.status;
      if (status !== 429 || attempt >= 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
    }
  }
}

// Serper sometimes returns Google redirect links instead of the real page.
// google.com/url?... links are followed to get the actual URL. google.com/goto?
// links are not: Google's robots.txt disallows /goto? (checked 2026-12-03), and
// they redirect by JavaScript anyway; job results then get their real link from
// the company's job board (below).
async function resolveGoogleRedirect(url) {
  if (!/^https?:\/\/(www\.)?google\.[a-z.]+\/url\?/i.test(url || '')) return url;
  try {
    const response = await axios.get(url, {
      maxRedirects: 0,
      timeout: 8000,
      responseType: 'text',
      validateStatus: (status) => status >= 200 && status < 400,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; LeadEngine/1.0)' },
    });
    if (response.headers && response.headers.location) return response.headers.location;
    const html = String(response.data || '');
    const target =
      html.match(/http-equiv=["']refresh["'][^>]*url=([^"'>]+)/i) ||
      html.match(/href=["'](https?:\/\/(?!(?:www\.)?google\.)[^"']+)["']/i);
    return target ? target[1].replace(/&amp;/g, '&') : url;
  } catch {
    return url;
  }
}

// When a Google redirect can't be followed (it uses JavaScript), find the job
// on the company's public job board instead: Serper's display link names the
// board (e.g. "job-boards.greenhouse.io › addepar1 › jobs"), and the board's job
// list gives the real URL for the posting with the same title. Free.
const boardCache = new Map(); // board url -> Promise<[{ title, url }]>

const normalizeTitle = (title) =>
  (title || '')
    .toLowerCase()
    .replace(/^job application for\s+/, '')
    .replace(/\s+(at|@)\s+[^-|]+$/, '') // "... at Addepar"
    .replace(/^[^-|]{2,40}\s+[-|]\s+/, (prefix) => (/(engineer|developer|manager|analyst|architect)/i.test(prefix) ? prefix : '')) // "1inch - Senior ..." -> "Senior ..."
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

function boardJobs(kind, board) {
  const key = `${kind}:${board}`;
  if (!boardCache.has(key)) {
    const request =
      kind === 'greenhouse'
        ? axios
            .get(`https://boards-api.greenhouse.io/v1/boards/${board}/jobs`, { timeout: 10000 })
            // Standard Greenhouse link (not the company's own careers-page URL) so job
            // details, posting date and open-status lookups recognise it.
            .then(({ data }) => (data.jobs || []).map((job) => ({ title: job.title, url: `https://job-boards.greenhouse.io/${board}/jobs/${job.id}` })))
        : kind === 'ashby'
          ? axios
              .get(`https://api.ashbyhq.com/posting-api/job-board/${board}`, { timeout: 10000 })
              .then(({ data }) => ((data && data.jobs) || []).map((job) => ({ title: job.title, url: job.jobUrl })))
          : axios
              .get(`https://api.lever.co/v0/postings/${board}?mode=json`, { timeout: 10000 })
              .then(({ data }) => (Array.isArray(data) ? data : []).map((job) => ({ title: job.text, url: job.hostedUrl })));
    boardCache.set(key, request.catch(() => []));
  }
  return boardCache.get(key);
}

// Board addresses to try when Google cut the address short ("jobs.ashbyhq.com
// › ..."): from the company the title names ("Senior FullStack Engineer @ G2i
// Inc." -> g2i, g2iinc, g2i-inc). The posting must be listed there, so a wrong
// guess finds nothing (2026-12-15).
const COMPANY_SUFFIX = /\s*,?\s+(inc|llc|ltd|limited|corp|corporation|co|company|gmbh|plc|technologies|technology|labs)\.?$/i;
function boardGuesses(title) {
  const named = String(title || '').match(/\s(?:@|at)\s+([^|–-]+?)\s*(?:\s[-–|]\s.*)?$/i);
  if (!named) return [];
  const full = named[1].trim().toLowerCase();
  const short = full.replace(COMPANY_SUFFIX, '').trim();
  const slugs = [short, full].flatMap((name) => [name.replace(/[^a-z0-9]+/g, ''), name.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')]);
  return [...new Set(slugs)].filter((slug) => slug.length >= 2).slice(0, 4);
}

const CUT = /^(\.{3}|…)$|(\.{3}|…)$/;

async function findOnJobBoard(displayedLink, title) {
  const greenhouse = (displayedLink || '').match(/greenhouse\.io\s*›\s*([^\s›]+)/i);
  const lever = (displayedLink || '').match(/lever\.co\s*›\s*([^\s›]+)/i);
  // Ashby: "jobs.ashbyhq.com › coderabbit".
  const ashby = (displayedLink || '').match(/ashbyhq\.com\s*›\s*([^\s›]+)/i);
  if (!greenhouse && !lever && !ashby) return null;
  const kind = greenhouse ? 'greenhouse' : lever ? 'lever' : 'ashby';
  const shown = (greenhouse || lever || ashby)[1];
  const wanted = normalizeTitle(title);
  if (!wanted) return null;
  const find = (jobs) =>
    jobs.find((job) => normalizeTitle(job.title) === wanted) ||
    jobs.find((job) => wanted.includes(normalizeTitle(job.title)) && normalizeTitle(job.title).length > 8) ||
    jobs.find((job) => normalizeTitle(job.title).includes(wanted) && wanted.length > 8);
  for (const board of CUT.test(shown) ? boardGuesses(title) : [shown]) {
    const match = find(await boardJobs(kind, board));
    if (match) return match.url;
  }
  return null;
}

// LinkedIn searches ("site:linkedin.com/posts (...)") -> "linkedin.com", else
// null. Only LinkedIn: other searches name several sites ("site:greenhouse.io
// OR site:lever.co") and keep Tavily's own reading of the query.
function siteDomain(query) {
  return /^\s*site:(www\.)?linkedin\.com\//i.test(String(query || '')) ? 'linkedin.com' : null;
}

const PROVIDERS = [
  {
    name: 'tavily',
    key: () => process.env.TAVILY_API_KEY,
    async search(query, { depth = 'basic', maxResults = 10, recentDays } = {}) {
      const { data } = await axios.post(
        'https://api.tavily.com/search',
        {
          api_key: process.env.TAVILY_API_KEY,
          query,
          search_depth: depth,
          max_results: maxResults,
          // Tavily reads "site:" loosely: limit a site search to that site's domain.
          ...(siteDomain(query) ? { include_domains: [siteDomain(query)] } : {}),
          // Tavily supports day/week/month/year windows; results are filtered by exact age afterwards.
          ...(recentDays ? { time_range: recentDays <= 1 ? 'day' : recentDays <= 7 ? 'week' : 'month' } : {}),
        },
        { timeout: TIMEOUT_MS }
      );
      return (data.results || []).map((r) => ({
        title: r.title,
        url: r.url,
        content: r.content,
        published_date: r.published_date || null,
      }));
    },
  },
  {
    name: 'serper',
    key: () => process.env.SERPER_API_KEY,
    async search(query, { maxResults = 10, recentDays } = {}) {
      const { data } = await withSerperRetry(() => axios.post(
        'https://google.serper.dev/search',
        {
          q: query,
          // Serper's free plan rejects more than 10 results per search
          // ("Query pattern not allowed for free accounts").
          num: Math.min(maxResults, 10),
          // Google's "past day/week/month" filter; results are filtered by exact age afterwards.
          ...(recentDays ? { tbs: recentDays <= 1 ? 'qdr:d' : recentDays <= 7 ? 'qdr:w' : 'qdr:m' } : {}),
        },
        { headers: { 'X-API-KEY': process.env.SERPER_API_KEY, 'Content-Type': 'application/json' }, timeout: TIMEOUT_MS }
      ));
      const results = (data.organic || []).map((r) => ({
        title: r.title,
        url: r.link,
        content: r.snippet || '',
        published_date: r.date || null,
        displayedLink: r.displayedLink || '',
      }));
      return Promise.all(
        results.map(async ({ displayedLink, ...r }) => {
          let url = await resolveGoogleRedirect(r.url);
          if (/google\.[a-z.]+\/(goto|url)\?/i.test(url)) url = (await findOnJobBoard(displayedLink, r.title)) || (await findOnAts(displayedLink, r.title)) || url;
          return { ...r, url };
        })
      );
    },
  },
  {
    // You.com Search API: POST https://ydc-index.io/v1/search, key in X-API-Key.
    name: 'you',
    key: () => process.env.YOU_API_KEY,
    async search(query, { maxResults = 10, recentDays } = {}) {
      const { data } = await axios.post(
        'https://ydc-index.io/v1/search',
        {
          query,
          count: Math.min(maxResults, 100),
          // You.com supports day/week/month/year; results are filtered by exact age afterwards.
          ...(recentDays ? { freshness: recentDays <= 1 ? 'day' : recentDays <= 7 ? 'week' : 'month' } : {}),
        },
        { headers: { 'X-API-Key': process.env.YOU_API_KEY, 'Content-Type': 'application/json' }, timeout: TIMEOUT_MS }
      );
      const web = (data.results && data.results.web) || [];
      return web.map((r) => ({
        title: r.title,
        url: r.url,
        content: [r.description, ...(r.snippets || [])].filter(Boolean).join(' '),
        published_date: r.page_age || null,
      }));
    },
  },
  {
    // Brave Search API: GET https://api.search.brave.com/res/v1/web/search, key in
    // X-Subscription-Token. About 1,000 searches a month are free ($5 monthly credit).
    // Finds the publisher's article behind a news lead (lib/newsArticle.js,
    // `only: 'brave'`) and is the last resort for company look-ups
    // (lib/companyProfile.js, `backup: 'brave'`). It never found a lead as the
    // fallback of the lead searches, so that was removed (user, 2026-12-21).
    name: 'brave',
    explicit: true,
    key: () => process.env.BRAVE_API_KEY,
    async search(query, { maxResults = 10, recentDays } = {}) {
      const { data } = await withBraveRetry(() => axios.get('https://api.search.brave.com/res/v1/web/search', {
        params: {
          q: query,
          count: Math.min(maxResults, 20), // Brave returns at most 20 web results per request
          extra_snippets: true,
          // Brave's past day/week/month filter; results are filtered by exact age afterwards.
          ...(recentDays ? { freshness: recentDays <= 1 ? 'pd' : recentDays <= 7 ? 'pw' : 'pm' } : {}),
        },
        headers: { 'X-Subscription-Token': process.env.BRAVE_API_KEY, Accept: 'application/json' },
        timeout: TIMEOUT_MS,
      }));
      const web = (data.web && data.web.results) || [];
      return web.map((r) => ({
        title: r.title,
        url: r.url,
        content: [r.description, ...(r.extra_snippets || [])].filter(Boolean).join(' ').replace(/<\/?strong>/g, ''),
        published_date: r.page_age || r.age || null,
      }));
    },
  },
  {
    // Exa (user, 2026-12-10): a search engine that reads plain-English queries
    // by meaning. Tested the same day: very good at current RFPs on bid sites
    // (Starbridge, BidNet, TechBids, Bidscope, LightRFP) and newspaper public
    // notices; useless for "company looking for an agency" (it returns agency
    // adverts and "best companies" lists). Used only by searches that ask for it
    // (`only: 'exa'` or `prefer: 'exa'`), never as a fallback for other searches.
    // Since 2026-12-13 the job-board searches prefer Exa (direct, readable links;
    // Serper the fallback) and a daily set of LinkedIn asks runs on Exa only.
    // The free plan gives $10 of credit a month (reset on the 1st); a search with
    // page text costs about $0.007, so at most EXA_MONTHLY_LIMIT (default 1,000,
    // about $7) are sent a month: ~13 job-board + 10 LinkedIn searches a day fit.
    name: 'exa',
    explicit: true,
    key: () => process.env.EXA_API_KEY,
    async search(googleQuery, { maxResults = 10, recentDays } = {}) {
      // Google-style queries (site: / intitle: / OR) become plain English plus a
      // domain list (lib/exaQuery.js, 2026-12-13: job-board searches moved to Exa).
      const { query, includeDomains, postsOnly } = exaSearch(googleQuery);
      let allowed = false;
      try {
        allowed = await reserveUsage('exa', EXA_MONTHLY_LIMIT, 'month');
      } catch (error) {
        throw new SearchLimitReached(`Exa usage could not be checked (${error.message}); not using Exa`);
      }
      if (!allowed) throw new SearchLimitReached(`Exa monthly limit of ${EXA_MONTHLY_LIMIT} searches reached`);
      const { data } = await axios.post(
        'https://api.exa.ai/search',
        {
          query,
          type: 'auto',
          numResults: Math.min(maxResults, 10),
          ...(includeDomains ? { includeDomains } : {}),
          ...(recentDays ? { startPublishedDate: new Date(Date.now() - recentDays * 86400000).toISOString() } : {}),
          contents: { text: { maxCharacters: 1500 } },
        },
        { headers: { 'x-api-key': process.env.EXA_API_KEY, 'Content-Type': 'application/json' }, timeout: TIMEOUT_MS * 2 }
      );
      // LinkedIn: posts only (Exa returns mostly profile pages otherwise).
      return (data.results || []).filter((r) => !postsOnly || /linkedin\.com\/posts\//i.test(r.url || '')).map((r) => ({
        title: r.title || '',
        url: r.url,
        content: String(r.text || '').replace(/\s+/g, ' ').trim(),
        published_date: r.publishedDate || null,
      }));
    },
  },
];

// Pages that are never a lead, dropped from every provider's results. Brave in
// particular reads "site:greenhouse.io" loosely and returns them; a scan then
// saved e.g. "Greenhouse AI features" (a help article) or "Latest Cloud" (a
// tender directory's listing page) as if they were companies.
//  - Job-board sites other than their job postings: Greenhouse / Lever / Ashby
//    help centres, blogs and marketing pages.
//  - Tender directories that list many buyers' RFPs on one page.
const JOB_POSTING_HOSTS = /^(job-boards|boards)(\.eu)?\.greenhouse\.io$|^jobs(\.eu)?\.lever\.co$|^jobs\.ashbyhq\.com$/;
const JOB_BOARD_SITES = /(^|\.)(greenhouse\.io|greenhouse\.com|lever\.co|ashbyhq\.com)$/;
const TENDER_DIRECTORIES = /(^|\.)(globaltenders\.com|tenderbulletins\.co\.za|tendersinfo\.com|tendersontime\.com|tenderimpulse\.com|tendertiger\.com)$/;

function isNotALeadPage(url) {
  let host;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return false;
  }
  if (JOB_BOARD_SITES.test(host) && !JOB_POSTING_HOSTS.test(host)) return true;
  return TENDER_DIRECTORIES.test(host);
}

// Errors that mean "this provider can't serve us right now" (limits, bad key).
function isProviderUnavailable(error) {
  const status = error.response && error.response.status;
  return [401, 402, 403, 429, 432, 433].includes(status) || (status >= 500 && status < 600);
}

function describeError(error) {
  const status = error.response && error.response.status;
  const data = error.response && error.response.data;
  const detail = (data && (data.detail?.error || data.detail || data.message || data.error)) || error.message;
  return { status: status || null, message: typeof detail === 'string' ? detail : error.message };
}

/**
 * Search the web, falling back to the next configured provider on failure.
 * @returns {Promise<{ results: object[], provider: string|null, errors: object[] }>}
 */
async function searchWeb(query, options = {}) {
  const errors = [];
  // options.prefer: try that provider first (e.g. 'serper' for LinkedIn, since
  // Google honours quotes, OR and -exclusions; Tavily treats them loosely).
  // options.only: that provider and no other (no fallback onto paid ones).
  // options.backup: an explicit provider to try last, when all the others fail.
  // Explicit providers (Exa, Brave) only serve searches that name them.
  const general = PROVIDERS.filter((p) => !p.explicit);
  const ordered = options.only
    ? PROVIDERS.filter((p) => p.name === options.only)
    : options.prefer
    ? [...PROVIDERS.filter((p) => p.name === options.prefer), ...general.filter((p) => p.name !== options.prefer)]
    : general;
  if (options.backup) ordered.push(...PROVIDERS.filter((p) => p.name === options.backup && !ordered.includes(p)));
  for (const provider of ordered) {
    if (!provider.key()) continue;
    const off = disabled.get(provider.name);
    if (off && off.until > Date.now()) {
      errors.push({ provider: provider.name, ...off.error, skipped: true });
      continue;
    }
    try {
      const results = (await provider.search(query, options)).filter((r) => !isNotALeadPage(r.url));
      return { results: results.map((r) => ({ ...r, provider: provider.name })), provider: provider.name, errors };
    } catch (error) {
      const info = describeError(error);
      errors.push({ provider: provider.name, ...info });
      if (isProviderUnavailable(error)) {
        disabled.set(provider.name, { until: Date.now() + COOLDOWN_MS, error: info });
        console.error(`Search provider ${provider.name} unavailable (${info.status}): ${info.message}. Trying the next one.`);
        continue;
      }
      // Other errors (timeout, bad query) are specific to this request: try the next provider too.
      console.error(`Search provider ${provider.name} error: ${info.message}`);
    }
  }
  return { results: [], provider: null, errors };
}

const configuredProviders = () => PROVIDERS.filter((p) => p.key()).map((p) => p.name);

module.exports = { boardGuesses, findOnJobBoard, searchWeb, configuredProviders, braveUsage, isNotALeadPage };
