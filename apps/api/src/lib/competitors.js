// Amzur's competitors (config/competitors.json, from the "Competitors Digital
// Landscape" sheet, 2026-12-02). Used to:
//  - never save a competitor as a lead (with config/non-buyers.json),
//  - tag LinkedIn posts by companies switching away from one ("Switching
//    providers") and news of companies that just hired one ("Competitor
//    clients"): the dashboard's Competitors group.
// CommonJS so scripts and tests can require it.
const data = require('../config/competitors.json');

// Must match companyKey() in services/discoveryEngine.js.
const companyKey = (name) =>
  String(name || '')
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|corp|corporation|co|company|technologies|technology)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, '');

// The competitor's service in Amzur's terms (its column on the sheet).
const SERVICE_LOB = {
  'App Mod': 'Application Development',
  'Artificial Intelligence': 'AI',
  Cloud: 'Cloud',
  'Dedicated Teams': 'Extended',
  'IT Staffing': 'Staffing',
  NetSuite: 'ERP',
  'Quality Engineering': 'Cloud',
  AES: 'Solution',
};

const AMBIGUOUS = new Set((data.ambiguous || []).map(companyKey));
const LARGE_FIRMS = new Set((data.largeFirms || []).map(companyKey));
// "Svitla Systems" is also written "Svitla": the name without its last generic word.
const GENERIC_TAIL = /\s+(systems|solutions|software|consulting|consultants|group|partners|labs|infotech|infosolutions|global|services|agency|corporation)$/i;

/** key -> { name, services: string[], lobs: string[] } */
const BY_KEY = new Map();
for (const [service, names] of Object.entries(data.services || {})) {
  for (const raw of names) {
    const name = raw.replace(/\s*\(.*\)\s*$/, '').trim(); // "DMI (Digital Management, Inc.)" -> "DMI"
    const keys = new Set([companyKey(raw), companyKey(name)]);
    const short = name.replace(GENERIC_TAIL, '');
    if (short !== name && companyKey(short).length >= 5) keys.add(companyKey(short));
    for (const key of keys) {
      if (!key) continue;
      const entry = BY_KEY.get(key) || { name, services: [], lobs: [] };
      if (!entry.services.includes(service)) entry.services.push(service);
      const lob = SERVICE_LOB[service];
      if (lob && !entry.lobs.includes(lob)) entry.lobs.push(lob);
      BY_KEY.set(key, entry);
    }
  }
}

/** The competitor a company name is, or null. */
const competitorByName = (name) => BY_KEY.get(companyKey(name)) || null;

/** Every competitor name key (for the never-a-lead list). */
const competitorKeys = () => [...BY_KEY.keys()];

// Names searched for and matched in text: not ordinary words, one per competitor.
const SEARCHABLE = [...new Map([...BY_KEY.values()].map((entry) => [entry.name, entry])).values()].filter(
  (entry) => !AMBIGUOUS.has(companyKey(entry.name)) && companyKey(entry.name).length >= 3
);
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const MATCHERS = SEARCHABLE.map((entry) => ({
  entry,
  // Short or all-capital names must match exactly as written (case matters).
  pattern: new RegExp(`(^|[^A-Za-z0-9])${escape(entry.name)}(?![A-Za-z0-9])`, entry.name.length <= 4 || entry.name === entry.name.toUpperCase() ? '' : 'i'),
}));

/** The first competitor named in a text, or null. */
function competitorIn(text) {
  const value = String(text || '');
  const found = MATCHERS.find(({ pattern }) => pattern.test(value));
  return found ? found.entry : null;
}

/**
 * Competitor names in batches for searches ("A" OR "B" ...). `clientNews`
 * leaves out the large firms, whose clients are always far above the ICP.
 */
function competitorBatches(size = 10, { clientNews = false } = {}) {
  const names = SEARCHABLE.filter((entry) => !(clientNews && LARGE_FIRMS.has(companyKey(entry.name)))).map((entry) => entry.name);
  const batches = [];
  for (let i = 0; i < names.length; i += size) batches.push(names.slice(i, i + size));
  return batches;
}

/** Today's share of the batches: every batch is searched once every `days` days. */
function batchesForToday(batches, days = 7, date = new Date()) {
  const day = Math.floor(date.getTime() / 86400000);
  return batches.filter((_, i) => i % days === day % days);
}

// A post about leaving a provider: "new NetSuite partner", "moving away from
// our current vendor", "project rescue", "alternative to <competitor>".
const SWITCHING =
  /\b(new (netsuite|erp|implementation|development|software|technology|tech|it|dev) (partner|vendor|provider|team|agency)|(switch|switching|change|changing|replace|replacing|moving away from|move away from|leave|leaving) (from )?(our |my )?(current |existing |previous )?(netsuite |erp |implementation |development |software |it |tech |dev )?(partner|vendor|provider|agency|developers?|team|consultants?)|alternatives? to [A-Z0-9][\w.&-]*|(rescue|take over|takeover of) (our|a|an|the|my) (project|implementation|app|application|codebase|netsuite|erp)|(project|implementation|netsuite|erp|app) rescue|failed (netsuite |erp |software )?implementation|implementation (went wrong|failed)|(previous|current) (developer|vendor|agency|partner|provider) (left|disappeared|stopped|is not|isn't|has not|hasn't|went))\b/i;
const isSwitching = (text) => SWITCHING.test(String(text || ''));

// "Acme selects Chetu", "Chetu partners with Acme to ...", "Acme launches X built with BairesDev".
const NAME = '([A-Z0-9][^,;:|]{1,68}?)';
function competitorClientFromHeadline(title) {
  const text = String(title || '').replace(/\s+/g, ' ').trim();
  const competitor = competitorIn(text);
  if (!competitor) return null;
  const c = escape(competitor.name).replace(/\\ /g, '\\s+');
  const patterns = [
    new RegExp(`^${NAME}\\s+(?:selects|chooses|taps|engages|hires|partners with|teams up with|signs with|expands (?:its )?partnership with|works with)\\s+${c}\\b`, 'i'),
    new RegExp(`^${NAME}\\s+(?:launches|unveils|rolls out|goes live with|debuts|introduces|releases|builds)\\b.*\\b(?:built with|powered by|developed with|developed by|built by|in partnership with|with help from|with)\\s+${c}\\b`, 'i'),
    // "Competitor partners with X" is usually a technology alliance (X a vendor),
    // so only wording that makes X the customer counts.
    new RegExp(`^${c}(?:,?\\s+(?:Inc|LLC|Ltd)\\.?)?\\s+(?:selected by|chosen by|helps|to help|powers|builds .{0,40}? for|delivers .{0,40}? for|wins .{0,40}? (?:from|with))\\s+(.+)$`, 'i'),
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match) continue;
    const client = cleanClientName(leadingName(match[1]));
    if (client && !competitorByName(client)) return { company: client, competitor: competitor.name, services: competitor.services, lobs: competitor.lobs };
  }
  return null;
}

// The client's name is the run of capitalised words at the start ("Orbit Health
// modernize its platform" -> "Orbit Health"); "of", "and", "&" may join them.
function leadingName(text) {
  const out = [];
  for (const word of String(text || '').split(/\s+/)) {
    if (/^[A-Z0-9]/.test(word) || (out.length && /^(of|and|&|the|de|la)$/.test(word))) out.push(word);
    else break;
  }
  while (out.length && /^(of|and|&|the|de|la)$/.test(out[out.length - 1])) out.pop();
  return out.join(' ');
}

function cleanClientName(raw) {
  const { cleanName } = require('./triggerEvents');
  return cleanName(String(raw || '').replace(/\s+(Inc|LLC|Ltd)\.?$/i, ''));
}

module.exports = {
  competitorByName,
  competitorKeys,
  competitorIn,
  competitorBatches,
  batchesForToday,
  isSwitching,
  competitorClientFromHeadline,
  SERVICE_LOB,
};
