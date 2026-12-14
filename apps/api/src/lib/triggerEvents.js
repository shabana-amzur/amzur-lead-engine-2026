// Trigger events in news headlines that often start an IT project:
//  - a new technology or finance leader (new CIOs / CTOs / CFOs review vendors
//    and start projects in their first months),
//  - an acquisition (systems to combine, or a carve-out that needs its own).
// Only the parsing lives here (tested in test/triggerEvents.test.js); the scan
// (services/discoveryEngine.js discoverTriggerLeads) checks every company's
// real size, location and industry before anything becomes a lead.
// CommonJS so scripts and tests can require it.

// Leadership roles worth a lead, and the Amzur service each one usually buys.
// Long titles match in any case; acronyms only in capitals ("cto" isn't one).
// A bare "CIO" can also mean Chief Investment Officer, so it is marked
// `ambiguous` and the scan drops it at investment firms and real estate.
const LEADER_ROLES = [
  { pattern: /\bchief information officer\b/i, role: 'CIO', lob: 'Cloud' },
  { pattern: /\bCIO\b/, role: 'CIO', lob: 'Cloud', ambiguous: true },
  { pattern: /\bchief technology officer\b|\bCTO\b/i, role: 'CTO', lob: 'Application Development' },
  { pattern: /\bchief digital (and technology )?officer\b/i, role: 'Chief Digital Officer', lob: 'Application Development' },
  { pattern: /\bchief (ai|artificial intelligence) officer\b|\bCAIO\b/i, role: 'Chief AI Officer', lob: 'AI' },
  { pattern: /\bchief financial officer\b/i, role: 'CFO', lob: 'ERP' },
  { pattern: /\bCFO\b/, role: 'CFO', lob: 'ERP' },
  { pattern: /\b(vp|vice president),? (of )?(information technology|IT)\b|\bhead of (information technology|IT)\b/i, role: 'Head of IT', lob: 'Cloud' },
];

// Not an operating role at the company: board seats, interim cover, investment
// officers, or a leader moving into the CEO job.
const NOT_A_NEW_LEADER =
  /\b(board of directors|to (its|the) board|board member|advisory board|board chair|chairman|chief investment officer|interim|acting|fractional|retires?|retirement|steps down|departs?|resigns?|exits?|as (new )?(ceo|chief executive|president))\b/i;

const INVESTOR_NAME = /\b(foundation|fund|funds|capital|investments?|investors?|pension|endowment|asset management|advisors|partners|trust)\b/i;

const APPOINT_VERBS = '(?:appoints|names|hires|taps|welcomes|promotes|elevates|adds|announces (?:the )?appointment of|announces new)';

const NAME_CONNECTORS = new Set(['of', 'for', 'and', 'the', 'de', 'du', 'la', 'le', 'van', 'von', 'at', 'in', 'on', '&']);

// A headline can tell two things: "MultiDyne Completes SlideKamera Acquisition,
// Names Robert Szabo-Rowe CTO", "Aptos Puts Post-Quantum Signatures on Testnet,
// Names New CTO". The company is what comes before the first of these verbs.
const OTHER_NEWS = /\s+(?:completes|closes|acquires|acquired|buys|puts|launches|unveils|raises|secures|reports|opens|expands|wins|signs|merges|rebrands|strengthens|reorgani[sz]es|restructures)\s+.*$/i;
// "JFLCO-backed Trident", "PE-backed RE3DTECH", "Lee Equity-backed Axis Insurance".
const BACKER = /^(?:[A-Z][\w.&'’]*\s+){0,3}[A-Z][\w.&'’]*-(?:backed|owned|led|controlled)\s+(?=[A-Z0-9])/;
// What the headline calls the company: "Insurtech Martin", "Fintech startup Acme".
const KIND = /^(?:(?:insurtech|fintech|healthtech|medtech|proptech|edtech|legaltech|regtech|cleantech|biotech|insurer|retailer|manufacturer|distributor|start-?up|scale-?up|unicorn)\s+)+(?=[A-Z0-9])/i;
// "Fintech Group" is a name, not a fintech called Group.
const NAME_TAIL = /^(?:group|holdings?|solutions|partners|labs?|inc|corp|ltd|llc|capital|ventures|international|systems|technologies|services|association|alliance)\b/i;

/**
 * A company name taken from the start (or end) of a headline, or null when the
 * text is a fragment, a sentence or a generic word rather than a name.
 */
function cleanName(raw) {
  let name = String(raw || '')
    .replace(/^.*?:\s+/, '') // "People moves: Acme" -> "Acme"
    .replace(/^(UK|US|U\.S\.|UAE|Dutch|German|French|Irish|British|European)['’]s\s+/i, '')
    .replace(/^[A-Z][A-Za-z.\s-]{1,30}-based\s+/, '')
    .replace(BACKER, '')
    .replace(OTHER_NEWS, '')
    .replace(/^.*\bsubsidiary\s+(?=[A-Z])/i, '') // "Intellistake (CN:ISTK) Subsidiary NanoAi" -> "NanoAi"
    .replace(/\s*\([^)]*\)\s*$/, '') // "Johnson Controls (JCI)" -> "Johnson Controls"
    .replace(/['’]s\s+(?:supervisory\s+|executive\s+|management\s+)?board$/i, '') // "Vonovia's Supervisory Board" -> "Vonovia"
    .replace(/^([A-Z][\w.&-]*)['’]s\s+/, '$1 ') // "Leonardo's DRS" -> "Leonardo DRS"
    .replace(/\s+\+\s+.*$/, '') // "RE3DTECH + GoProto" -> "RE3DTECH"
    .replace(/[,;]+$/, '')
    .trim();
  const bare = name.replace(KIND, '');
  if (!NAME_TAIL.test(bare)) name = bare;
  if (!name || name.includes(',') || name.split(/\s+/).length > 7) return null;
  if (!/^[A-Z0-9]/.test(name)) return null;
  const lowercase = name.split(/\s+/).filter((word) => /^[a-z]/.test(word) && !NAME_CONNECTORS.has(word));
  if (lowercase.length >= 1) return null;
  if (/^\d/.test(name)) return null;
  if (/-based$/i.test(name)) return null; // "New York-based" alone is a place, not a name
  if (/^(new|the|a|an|people moves?|business people|appointments?|exclusive|breaking|report|watch)$/i.test(name)) return null;
  return name;
}

/**
 * "Intellicheck Appoints Jim Ducharme Chief Technology Officer"
 *   -> { company: 'Intellicheck', role: 'CTO', lob: 'Application Development' }
 * Also "Jane Doe Joins Acme as CIO" and "Jane Doe named CFO of Acme".
 * @returns {{ company: string, role: string, lob: string } | null}
 */
function appointmentFromHeadline(title) {
  const text = String(title || '').replace(/\s+/g, ' ').trim();
  if (!text || NOT_A_NEW_LEADER.test(text)) return null;
  const leader = LEADER_ROLES.find((r) => r.pattern.test(text));
  if (!leader) return null;

  let company = null;
  const appoints = text.match(new RegExp(`^(.{2,70}?)\\s+${APPOINT_VERBS}\\b(.*)$`, 'i'));
  if (appoints && leader.pattern.test(appoints[2])) company = cleanName(appoints[1]);
  if (!company) {
    const joins = text.match(/^.{2,60}?\s+(?:joins|has joined|rejoins)\s+(.{2,60}?)\s+as\s+(.*)$/i);
    if (joins && leader.pattern.test(joins[2])) company = cleanName(joins[1]);
  }
  if (!company) {
    const named = text.match(/\b(?:named|appointed|promoted to)\s+(?:as\s+)?(?:the\s+)?(?:new\s+)?(?:.{2,50}?)\s+(?:of|at)\s+([A-Z][^,;:|–-]{1,60})$/);
    if (named && leader.pattern.test(text)) company = cleanName(named[1]);
  }
  if (!company) return null;
  // Funds, foundations and investment companies: a "CIO" there invests money.
  if (leader.ambiguous && INVESTOR_NAME.test(company)) return null;
  return { company, role: leader.role, lob: leader.lob, ambiguous: !!leader.ambiguous };
}

// Investors buy companies; their acquisitions are carve-outs (the bought
// company needs its own systems), so the bought company is the prospect.
const INVESTOR = /\b(capital|partners|equity|investments?|investors?|ventures|fund|funds|private equity|holdings|group llc|advisors)\b/i;

// Bought things that aren't companies: buildings, ships, plants, shares. No
// company there needs its own systems after the deal.
const NOT_A_COMPANY =
  /\b(apartments?|apartment community|housing( community)?|residences|newbuildings?|vessels?|ships|tankers?|office (building|tower|park)|shopping (cent(er|re)|mall)|real estate portfolio|portfolio|propert(y|ies)|assets|stake|interest|acres|land|campus|royalt(y|ies)|patents?|rights)\b/i;

/**
 * "Martignetti Companies Completes Acquisition of Girardi Distributors"
 *   -> { company: 'Martignetti Companies', acquirer: ..., acquired: 'Girardi Distributors', role: 'acquirer' }
 * "Platinum Equity Completes Acquisition of EDP" -> the prospect is EDP (carve-out).
 * Announced-only deals ("to acquire", "agrees to") are left out: systems work starts at closing.
 * @returns {{ company: string, acquirer: string, acquired: string, role: 'acquirer' | 'carve-out' } | null}
 */
function acquisitionFromHeadline(title) {
  const text = String(title || '').replace(/\s+/g, ' ').trim();
  if (/\b(to acquire|agrees? to|plans? to|in talks|bid for|offer for|rumou?r|considering|explor(es|ing))\b/i.test(text)) return null;
  const match =
    text.match(/^(.{2,70}?)\s+(?:completes|completed|closes|closed|finalizes|finalises|finalized|finalised)\s+(?:its\s+|the\s+)?acquisition of\s+(.{2,90})$/i) ||
    text.match(/^(.{2,70}?)\s+(?:acquires|has acquired|acquired)\s+(.{2,90})$/i);
  if (!match) return null;
  const acquirer = cleanName(match[1]);
  const acquired = cleanName(
    match[2]
      .replace(/^(?:the\s+)?(?:maritime|leading|global|u\.s\.|us|uk|streaming|specialty|software|technology)?\s*(?:[a-z-]+\s+){0,3}?(?:developer|provider|maker|manufacturer|company|firm|business|platform|giant|specialist)\s+/i, '')
      .replace(/\s+(?:in|for|from|to|with|to expand|to strengthen|to boost|,|–|-|\|).*$/i, '')
      .replace(/\s*\(.*\)\s*$/, '')
      .trim()
  );
  if (!acquirer || !acquired) return null;
  if (INVESTOR.test(acquirer) && NOT_A_COMPANY.test(match[2])) return null;
  return INVESTOR.test(acquirer)
    ? { company: acquired, acquirer, acquired, role: 'carve-out' }
    : { company: acquirer, acquirer, acquired, role: 'acquirer' };
}

// "CIO" is also "Chief Investment Officer" at investment firms.
const INVESTMENT_FIRM = /\b(investment management|asset management|venture capital|private equity|capital markets|investment banking|pension|endowment|hedge fund|wealth management|family office|real estate|philanthropy|non-?profit)\b/i;

// How long a company that didn't become a lead is left alone before it is looked
// up again (1 search credit each time).
const RECHECK_DAYS = 30;
// "Not found" and "location unknown" are often the search's fault, not the
// company's: from 9 to 13 December 2026 the backup search, which gives no
// locations, stood in for Tavily and 75 companies were put aside for a month.
const RETRY_DAYS = 4;
const INCOMPLETE = 'details incomplete';

/** Days to wait before looking a company up again, from why it was skipped. */
const recheckAfterDays = (outcome) =>
  /^(location unknown|company profile not found)\b/.test(outcome || '') || String(outcome || '').includes(INCOMPLETE) ? RETRY_DAYS : RECHECK_DAYS;

/** Whether a remembered company (SignalCheck row) is still to be left alone. */
const stillRemembered = (row, now = Date.now()) => now - new Date(row.checkedAt).getTime() < recheckAfterDays(row.outcome) * 86400000;

/** The reason to remember: a size the backup search didn't give is not a final "no". */
const rememberedReason = (reason, profile) =>
  /^size not confirmed/.test(reason) && !/via tavily/.test(profile?.source || '') ? `${reason} (${INCOMPLETE})` : reason;

module.exports = {
  RECHECK_DAYS,
  recheckAfterDays,
  stillRemembered,
  rememberedReason,
  appointmentFromHeadline,
  acquisitionFromHeadline,
  LEADER_ROLES,
  INVESTMENT_FIRM,
  cleanName,
};
