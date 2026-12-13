// Company growth news (user's Extended Team pointers, 2026-12-13: "company-level
// buying signals"): a company announcing that it is expanding its engineering
// or technology team, opening a tech hub, launching a product, entering a new
// market, starting a digital transformation or adopting a new technology. Such
// news only becomes an Extended Team opportunity when the company's careers
// board also shows a team's worth of IT roles (user, 2026-12-13: "until unless
// they are hiring for IT roles"), so the headline is the reason and the open
// roles are the need. Headlines come from Google News (free); see
// services/discoveryEngine.js discoverGrowthLeads.
// CommonJS so scripts and tests can use it.
const { companyBeforeVerb } = require('./fundedCompanies');

const TECH_TEAM = String.raw`(engineering|tech|technology|product|software|r&d|development|data|ai|digital|it)`;
const MARKETS = String.raw`(the\s+)?(u\.?s\.?(\s+market)?|united states|us market|america|north america|north american market|uk|u\.k\.|united kingdom|british market|europe|european market|eu|middle east|uae|gcc|saudi arabia|germany|france|canada|ireland|netherlands|new markets?)`;

// In priority order: the first that matches decides the kind. Each pattern
// starts at the space before the verb, so the words before it are the company.
const GROWTH_EVENTS = [
  {
    kind: 'team_expansion',
    label: 'Expanding its engineering / technology team',
    pattern: new RegExp(String.raw`\s+(to\s+)?(expands?|expanding|grows?|growing|doubles?|doubling|triples?|scales?|scaling|builds? out|beefs? up|bolsters?|boosts?)\s+(its\s+|their\s+)?([\w-]+\s+){0,2}${TECH_TEAM}\s+(teams?|organi[sz]ation|workforce|headcount|talent|capabilit(y|ies))\b`, 'i'),
  },
  {
    kind: 'hiring_plan',
    label: 'Plans to hire',
    pattern: /\s+(to hire|plans to hire|will hire|is hiring|aims to hire|looks to hire|to add|plans to add|will add)\s+(up to\s+|more than\s+|over\s+)?(\d[\d,]*|hundreds of|dozens of|thousands of)\s+(new\s+)?([\w-]+\s+){0,2}(engineers|developers|tech(nology)? (jobs|roles|workers|staff)|technologists|software (jobs|roles)|it (jobs|roles|staff)|data scientists|jobs|roles|employees|staff|workers)\b/i,
  },
  {
    kind: 'tech_hub',
    label: 'Opening a new technology / engineering hub',
    pattern: new RegExp(String.raw`\s+(opens|opening|launches|unveils|establishes|announces|inaugurates|sets up)\s+(a\s+|an\s+|its\s+)?(new\s+|first\s+|second\s+|global\s+)*([\w-]+\s+){0,2}${TECH_TEAM}\s+(hub|cent(er|re)|office|campus|studio|lab|labs)\b`, 'i'),
  },
  {
    kind: 'market_expansion',
    label: 'Expanding into a new market',
    pattern: new RegExp(String.raw`\s+(expands|expanding|enters|entering|launches|launching|debuts|arrives)\s+(operations\s+)?(in|into|to|on)\s+${MARKETS}\b`, 'i'),
  },
  {
    kind: 'digital_transformation',
    label: 'Digital transformation / modernisation programme',
    pattern: /\s+(launches|announces|begins|kicks off|embarks on|accelerates|unveils|ramps up|starts|plans)\s+(a\s+|an\s+|its\s+)?(\$?[\d.]+\s*(m|bn|b|million|billion)\s+)?([\w-]+\s+){0,2}(digital transformation|moderni[sz]ation|technology transformation|it transformation|cloud migration|digital strategy|tech overhaul|technology overhaul|erp (rollout|overhaul|upgrade))\b/i,
  },
  {
    kind: 'product_launch',
    label: 'Launched a new product / platform',
    pattern: /\s+(launches|unveils|debuts|introduces|rolls out|releases|announces)\s+(its\s+|a\s+|an\s+)?(new\s+|first\s+|next[- ]gen(eration)?\s+|ai[- ]powered\s+|ai[- ]native\s+|agentic\s+)*([\w-]+\s+){0,3}(platform|app|application|product|software|marketplace|portal|saas|suite)\b/i,
  },
  {
    kind: 'tech_adoption',
    label: 'Adopting new technology',
    pattern: /\s+(adopts|embraces|rolls out|deploys|bets on|invests in|turns to|doubles down on|goes all[- ]in on)\s+(\w+\s+){0,2}(ai|generative ai|genai|agentic ai|ai agents|machine learning|cloud|automation|data platform|analytics)\b/i,
  },
];

// Not growth: cuts, closures, and stories about the company rather than by it.
const NOT_GROWTH = /\b(lay(s|ing)?\s+off|layoffs?|job cuts|cuts\s+\d|closes|closing|shuts?\s+down|shutting|bankrupt|insolvency|sued|lawsuit|fined|probe|investigation|data breach|hack(ed)?|recall)\b/i;

/**
 * The company and the kind of growth a headline announces, or null.
 * "Acme expands engineering team in Austin" ->
 *   { company: 'Acme', kind: 'team_expansion', label: 'Expanding its engineering / technology team' }
 * @param {string} title
 * @returns {{ company: string, kind: string, label: string } | null}
 */
function growthFromHeadline(title) {
  const headline = String(title || '').replace(/\s+/g, ' ').trim();
  if (!headline || NOT_GROWTH.test(headline)) return null;
  for (const event of GROWTH_EVENTS) {
    const match = event.pattern.exec(headline);
    if (!match || match.index === undefined) continue;
    const company = companyBeforeVerb(headline, match.index);
    if (!company) return null;
    return { company, kind: event.kind, label: event.label };
  }
  return null;
}

// LinkedIn company updates (user, 2026-12-13: "Use paid search"): the company
// writes in the first person ("We're growing our engineering team at Weiler!").
const POST_EVENTS = [
  {
    kind: 'team_expansion',
    label: 'Expanding its engineering / technology team',
    pattern: new RegExp(String.raw`\b(we('|’)re|we are|we have been|we('|’)ve been)\s+(growing|expanding|scaling|doubling|tripling|building out)\s+(our\s+)?([\w&-]+\s+){0,2}${TECH_TEAM}\s+(teams?|org|organi[sz]ation|function|department)\b|\bour\s+${TECH_TEAM}\s+team\s+is\s+(growing|expanding|scaling|doubling)\b|\bjoin\s+our\s+(growing|expanding)\s+${TECH_TEAM}\s+team\b`, 'i'),
  },
  {
    kind: 'hiring_plan',
    label: 'Plans to hire',
    pattern: /\b(we('|’)re|we are)\s+(hiring|looking for|recruiting|adding)\s+(\d{1,3}|multiple|several|a number of|many)\s+(new\s+)?([\w-]+\s+){0,2}(engineers|developers|data scientists|engineering roles|tech roles)\b/i,
  },
  {
    kind: 'tech_hub',
    label: 'Opening a new technology / engineering hub',
    pattern: new RegExp(String.raw`\b(opened|opening|launched|launching|unveiled|unveiling)\s+(our\s+)?(new\s+|first\s+)?([\w-]+\s+){0,2}${TECH_TEAM}\s+(hub|cent(er|re)|office|campus|lab)\b`, 'i'),
  },
  {
    kind: 'market_expansion',
    label: 'Expanding into a new market',
    pattern: new RegExp(String.raw`\b(expanding|expanded|launching|launched|entering|entered)\s+(operations\s+)?(in|into|to)\s+${MARKETS}\b`, 'i'),
  },
];

/** The kind of growth a company's own LinkedIn post announces, or null. */
function growthFromPost(text) {
  const value = String(text || '').replace(/\s+/g, ' ');
  if (!value || NOT_GROWTH.test(value.slice(0, 300))) return null;
  const event = POST_EVENTS.find((e) => e.pattern.test(value));
  return event ? { kind: event.kind, label: event.label } : null;
}

// A person's post naming the company: "We're expanding our engineering team at Lemma."
const TEAM_AT = /\bteam\s+(at|@)\s+([A-Z][\w&.'-]*(\s+[A-Z][\w&.'-]*){0,3})/;

/** The company a person's growth post is about, or null. */
function companyFromPost(text) {
  const match = TEAM_AT.exec(String(text || ''));
  // Stop at the end of the sentence: "at Lemma. Come build" -> "Lemma".
  return match ? match[2].split(/[.!?,;:](\s|$)/)[0].replace(/[.!?,]+$/, '').trim() || null : null;
}

module.exports = { growthFromHeadline, growthFromPost, companyFromPost, GROWTH_EVENTS };
