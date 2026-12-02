// US public companies that say in an SEC filing (10-K, 10-Q, 8-K) that they
// are implementing a new ERP, moving to the cloud or replacing legacy systems:
// a project with budget, stated publicly. Free (SEC EDGAR full-text search and
// XBRL data, no key). SEC asks automated clients to identify themselves in the
// User-Agent; SEC_USER_AGENT can set one (default: a generic client name).
// The exact annual revenue from the company's own filings makes the ICP size
// check certain. CommonJS so scripts and tests can require it.
const axios = require('axios');

const UA = () => process.env.SEC_USER_AGENT || 'AmzurLeadEngine/1.0 (lead research)';
const TIMEOUT_MS = 15000;

// Exact phrases a company uses about its own ongoing project, and the service each maps to.
const FILING_PHRASES = [
  { phrase: 'implementing a new ERP system', lob: 'ERP' },
  { phrase: 'implementation of a new ERP system', lob: 'ERP' },
  { phrase: 'implementing a new enterprise resource planning', lob: 'ERP' },
  { phrase: 'implementation of a new enterprise resource planning', lob: 'ERP' },
  { phrase: 'transition to a new ERP system', lob: 'ERP' },
  { phrase: 'migration to a new ERP system', lob: 'ERP' },
  { phrase: 'replace our existing ERP system', lob: 'ERP' },
  { phrase: 'migrating our infrastructure to the cloud', lob: 'Cloud' },
  { phrase: 'migration of our data center', lob: 'Cloud' },
  { phrase: 'transition to a cloud-based', lob: 'Cloud' },
  { phrase: 'modernize our legacy systems', lob: 'Legacy Modernization' },
  { phrase: 'replace our legacy systems', lob: 'Legacy Modernization' },
  { phrase: 'modernization of our legacy systems', lob: 'Legacy Modernization' },
];

const US_STATES = new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '));

const sec = (url) => axios.get(url, { headers: { 'User-Agent': UA(), 'Accept-Encoding': 'gzip, deflate' }, timeout: TIMEOUT_MS });
// SEC has no record (a filer without XBRL data): null, unlike a failed request, which throws.
const secOrNull = (url) => sec(url).catch((error) => (error?.response?.status === 404 ? { data: null } : Promise.reject(error)));

/** "ORION ENERGY SYSTEMS, INC.  (OESX)  (CIK 0001409375)" -> "ORION ENERGY SYSTEMS, INC." */
const filerName = (display) => String(display || '').replace(/\s*\(CIK[^)]*\)\s*$/, '').replace(/\s*\([A-Z0-9., -]+\)\s*$/, '').trim();

/** "ORION ENERGY SYSTEMS, INC." -> "Orion Energy Systems" (SEC names are often in capitals). */
function tidyCompanyName(name) {
  const base = String(name || '')
    .replace(/,?\s+(inc|incorporated|corp|corporation|co|company|ltd|limited|llc|plc|l\.p\.|lp|n\.v\.|s\.a\.|holdings?)\.?$/i, '')
    .replace(/,\s*$/, '')
    .trim();
  return base === base.toUpperCase()
    ? base.toLowerCase().replace(/\b([a-z])/g, (c) => c.toUpperCase()).replace(/\b(Ai|It|Us|Usa)\b/g, (w) => w.toUpperCase())
    : base;
}

/**
 * Filings from the last `days` days that contain `phrase`.
 * @returns {Promise<{ cik: string, name: string, form: string, fileDate: string, state: string|null, adsh: string, file: string, url: string }[]>}
 */
async function searchFilings(phrase, { days = 30 } = {}) {
  const end = new Date();
  const start = new Date(end.getTime() - days * 86400000);
  const day = (d) => d.toISOString().slice(0, 10);
  const { data } = await sec(
    `https://efts.sec.gov/LATEST/search-index?q=${encodeURIComponent(`"${phrase}"`)}&forms=10-K,10-Q,8-K&dateRange=custom&startdt=${day(start)}&enddt=${day(end)}`
  );
  return ((data && data.hits && data.hits.hits) || []).map((hit) => {
    const s = hit._source || {};
    const [adsh, file] = String(hit._id || '').split(':');
    const cik = String((s.ciks || [])[0] || '').replace(/^0+/, '');
    return {
      cik,
      name: filerName((s.display_names || [])[0]),
      form: s.form || s.root_forms?.[0] || null,
      fileDate: s.file_date || null,
      state: (s.biz_states || [])[0] || null,
      adsh,
      file,
      url: cik && adsh && file ? `https://www.sec.gov/Archives/edgar/data/${cik}/${adsh.replace(/-/g, '')}/${file}` : null,
    };
  });
}

/** Latest full-year revenue (USD) from the company's XBRL filings, or null. */
async function annualRevenue(cik) {
  const { data } = await secOrNull(`https://data.sec.gov/api/xbrl/companyfacts/CIK${String(cik).padStart(10, '0')}.json`);
  const gaap = (data && data.facts && data.facts['us-gaap']) || {};
  let best = null;
  for (const tag of ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'RevenueFromContractWithCustomerIncludingAssessedTax', 'SalesRevenueNet']) {
    for (const fact of (gaap[tag] && gaap[tag].units && gaap[tag].units.USD) || []) {
      // Full fiscal years only (frame "CY2025"), from annual reports.
      if (fact.form !== '10-K' || fact.fp !== 'FY' || !/^CY\d{4}$/.test(fact.frame || '')) continue;
      if (!best || fact.end > best.end) best = { value: fact.val, end: fact.end };
    }
  }
  return best;
}

// Revenue older than this isn't treated as confirmed (a company's size changes).
const MAX_REVENUE_AGE_MONTHS = 21;
const isFreshRevenue = (revenue) =>
  !!revenue && !!revenue.end && Date.now() - new Date(revenue.end).getTime() <= MAX_REVENUE_AGE_MONTHS * 30.5 * 86400000;

// Every SEC filer with a ticker (name -> CIK), loaded once per server instance.
let tickerIndex = null;
const nameKey = (name) =>
  String(name || '')
    .toLowerCase()
    .replace(/\s*\/[a-z]{2,3}\/?\s*$/, '') // "DAKTRONICS INC /SD/" -> state-of-incorporation suffix
    .replace(/&/g, ' and ')
    .replace(/\b(inc|incorporated|corp|corporation|co|company|ltd|limited|llc|plc|lp|holdings?|group|the)\b\.?/g, ' ')
    .replace(/[^a-z0-9]/g, '');

/** The SEC CIK of a listed company by its name (exact name match only), or null. Free. */
async function findCik(name) {
  if (!tickerIndex) {
    const { data } = await sec('https://www.sec.gov/files/company_tickers.json');
    tickerIndex = new Map();
    for (const row of Object.values(data || {})) {
      const key = nameKey(row.title);
      if (key && !tickerIndex.has(key)) tickerIndex.set(key, String(row.cik_str));
    }
  }
  const key = nameKey(name);
  return (key.length >= 3 && tickerIndex.get(key)) || null;
}

/** Company details SEC keeps: website (often blank), industry (SIC) and business address. */
async function companyDetails(cik) {
  const { data } = await secOrNull(`https://data.sec.gov/submissions/CIK${String(cik).padStart(10, '0')}.json`);
  if (!data) return null;
  const address = (data && data.addresses && data.addresses.business) || {};
  return {
    name: data?.name || null,
    website: data?.website || null,
    sic: data?.sic || null,
    sicDescription: data?.sicDescription || null,
    tickers: data?.tickers || [],
    city: address.city || null,
    state: address.stateOrCountry || null,
  };
}

const stripHtml = (html) =>
  String(html || '')
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#8217;|&rsquo;/gi, '’')
    .replace(/&#\d+;|&[a-z]+;/gi, ' ')
    .replace(/\s+/g, ' ');

/** The sentence of the filing that contains the phrase (the lead's evidence). */
async function filingSentence(url, phrase) {
  if (!url) return null;
  const { data } = await sec(url);
  const text = stripHtml(data);
  const at = text.toLowerCase().indexOf(phrase.toLowerCase());
  if (at < 0) return null;
  // The clause around it: from the previous sentence or list break to the next one.
  const before = Math.max(text.lastIndexOf('. ', at), text.lastIndexOf('; ', at), text.lastIndexOf('• ', at));
  const start = Math.max(before >= 0 ? before + 2 : 0, at - 300);
  const after = [text.indexOf('. ', at + phrase.length), text.indexOf('; ', at + phrase.length)].filter((i) => i >= 0);
  const end = Math.min(after.length ? Math.min(...after) + 1 : text.length, at + phrase.length + 300);
  return text
    .slice(start, end)
    .replace(/^\(?[ivx]+\)\s*/i, '')
    .replace(/^\d{1,3}\s+(?=[A-Z])/, '') // a page number before the text
    .replace(/[;,]$/, '.')
    .trim();
}

// The sentence describes a project that is done (not a need now), or one the
// company only might do some day.
const DONE_OR_HYPOTHETICAL = /\b(completed|successfully implemented|went live|was implemented|have implemented|finished)\b(?![^.]*\b(phase|continue|next|remaining|additional)\b)|\b(if we (were to|decide)|may in the future|could decide)\b/i;
const isCurrentProject = (sentence) => !!sentence && !DONE_OR_HYPOTHETICAL.test(sentence);

// IT services and software companies (SIC 7370-7379) sell what Amzur sells.
const isItServicesSic = (sic) => /^737\d$/.test(String(sic || ''));

module.exports = {
  findCik,
  isFreshRevenue,
  FILING_PHRASES,
  US_STATES,
  searchFilings,
  annualRevenue,
  companyDetails,
  filingSentence,
  isCurrentProject,
  isItServicesSic,
  tidyCompanyName,
  filerName,
};
