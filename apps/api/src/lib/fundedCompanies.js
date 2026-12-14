// Funded-company signal: a company that has just raised money and is hiring IT
// people has budget and a need now. The pipeline (services/discoveryEngine.js):
//   1. funding headlines from Google News (free)
//   2. the company's careers board on Greenhouse / Lever / Ashby (free)
//   3. its open IT roles, skills and platforms
//   4. the Amzur services those roles map to
// Tech stack comes from Apollo on demand (the lead page's company-profile button).
// CommonJS so scripts and tests can use it.
const { isItRole, hardwareRole } = require('./staffing');
const { matchLob } = require('./lineOfBusiness');
const { roleKey } = require('./distinctRoles');
const { mentionsSap, sapRole, otherErpsNamed } = require('./linkedinFilters');

// A lead needs at least this many open IT roles on the careers board.
const MIN_FUNDED_IT_ROLES = 2;

const FUNDING_VERB = /\s+(raises|raised|secures|secured|lands|closes|closed|bags|nabs|snags|gets|receives|completes|announces)\b/i;
// Words describing the company before its name: "Quantum software startup Q-CTRL".
const DESCRIPTOR =
  /\b(start-?up|scale-?up|spin-?out|spin-?off|company|firm|maker|platform|provider|developer|unicorn|specialist|lab|fintech|insurtech|healthtech|medtech|biotech|proptech|edtech|legaltech|regtech|cleantech|climate tech|agtech|saas|[a-z]+-tech)\b/gi;
// Investment funds raising money aren't companies hiring IT: "Acme Ventures closes $200M Fund III".
const FUND_RAISE = /\b(fund(s)? ?[IVX\d]*|vehicle|lp commitments)\b(?!ing| round)/i;
const ROUND = /\b(pre-seed|seed|(pre-)?series [a-h](\d)?|growth (round|equity|funding)|venture (round|funding)|strategic (round|investment|funding))\b/i;
// Country words before a name: "Slovenian Sunrise Robotics", "UK spinout Tagomics".
const NATIONALITY =
  /^(american|us|u\.s\.|uk|british|english|scottish|irish|european|eu|german|french|dutch|belgian|swiss|austrian|swedish|danish|norwegian|finnish|icelandic|estonian|polish|czech|slovenian|croatian|spanish|portuguese|italian|greek|israeli|emirati|uae|saudi|qatari|egyptian|nigerian|kenyan|south african|moroccan|ghanaian|indian|chinese|japanese|korean|singaporean|australian|canadian|brazilian|mexican)\s+/i;
// Lowercase words that can sit inside a company name.
const NAME_CONNECTORS = new Set(['of', 'by', 'and', 'for', 'de', 'the', 'on', 'in', 'to', 'at', 'la', 'le', 'du', 'von', 'van', 'der']);
// "raises" that isn't a funding round: "raises forecast", "raises prices".
const NOT_A_RAISE = /^\s*(its |the |a |an )?(\w+ ){0,3}(forecast|guidance|outlook|prices?|rates?|stake|awareness|concerns?|alarm|questions?|eyebrows|the bar|bar|targets?|dividend|offer|bid|synergy)\b/i;
const AMOUNT = /([$€£])\s?(\d+(?:[.,]\d+)?)\s?(million|billion|mn|m|bn|b|k)\b/i;

/** "$20M", "€1.5B", or null. */
function fundingAmount(text) {
  const match = String(text || '').match(AMOUNT);
  if (!match) return null;
  const unit = match[3].toLowerCase();
  const suffix = unit.startsWith('b') ? 'B' : unit === 'k' ? 'K' : 'M';
  return `${match[1]}${match[2].replace(',', '.')}${suffix}`;
}

/** "Series B", "Seed", or null. */
function fundingRound(text) {
  const match = String(text || '').match(ROUND);
  if (!match) return null;
  const round = match[0].toLowerCase();
  const series = round.match(/^(pre-)?series (\w+)$/);
  if (series) return `${series[1] ? 'Pre-' : ''}Series ${series[2].toUpperCase()}`;
  return round.charAt(0).toUpperCase() + round.slice(1);
}

/**
 * The company, round and amount from a funding headline, or null when the
 * headline isn't a company raising money.
 * "Quantum software startup Q-CTRL raises $50M Series B" ->
 *   { company: 'Q-CTRL', round: 'Series B', amount: '$50M' }
 * @param {string} title
 * @returns {{ company: string, round: string | null, amount: string | null } | null}
 */
function fundingFromHeadline(title) {
  const headline = String(title || '').trim();
  const verb = headline.match(FUNDING_VERB);
  if (!verb || verb.index === undefined) return null;
  const after = headline.slice(verb.index + verb[0].length);
  if (NOT_A_RAISE.test(after)) return null;
  const round = fundingRound(after);
  const amount = fundingAmount(after);
  // Must be a raise: an amount or a named round ("Acme announces new CEO" isn't).
  if (!round && !amount && !/\bfunding\b/i.test(after)) return null;
  if (FUND_RAISE.test(after) || /\b(ipo|debt|loan|credit facility|grant)\b/i.test(after)) return null;

  const name = companyBeforeVerb(headline, verb.index);
  if (!name) return null;
  return { company: name, round, amount };
}

/**
 * The company named before a headline's verb ("AI startup Acme raises ..." ->
 * "Acme"), or null when the words before it aren't a company name.
 * @param {string} headline
 * @param {number} index where the verb starts
 */
function companyBeforeVerb(headline, index) {
  let name = String(headline || '')
    .slice(0, index)
    .replace(/^(exclusive|breaking|funding|scoop|update|report)\s*[:|-]\s*/i, '')
    .replace(/^.*?:\s+/, '') // "Funding roundup: Acme" -> "Acme"
    .replace(/\s*\([^)]*\)\s*/g, ' ') // "Acme (YC W24)" -> "Acme"
    .split(',')[0] // "Acme, a healthtech startup," -> "Acme"
    .replace(/[’']s\b/g, "'s") // possessives keep their apostrophe
    .replace(/[«»‘’“”"]|'(?!s\b)/g, '') // "Saudi «Mawj»", "‘Trella’" -> "Saudi Mawj", "Trella"
    .replace(/^[A-Z][A-Za-z.\s-]{1,30}-(based|backed)\s+/i, '') // "London-based Acme", "TELUS-Backed Taulia" -> "Acme", "Taulia"
    .replace(/^.*'s\s+/, '') // "China's Octopus Power", "Former Alibaba exec's Everful" -> "Octopus Power", "Everful"
    .replace(/'s$/, '')
    .replace(NATIONALITY, '')
    .trim();
  // Take the name after the last descriptor word: "AI startup Acme" -> "Acme".
  let last = null;
  for (const match of name.matchAll(DESCRIPTOR)) last = match;
  if (last && last.index !== undefined) {
    const rest = name.slice(last.index + last[0].length).trim();
    if (rest) name = rest;
  }
  // Lowercase description words before the name: "Online estate planner Safewill" -> "Safewill".
  const words = name.split(/\s+/);
  const lastLower = words.map((word, i) => (/^[a-z]/.test(word) && !NAME_CONNECTORS.has(word) ? i : -1)).reduce((a, b) => Math.max(a, b), -1);
  if (lastLower >= 0) name = words.slice(lastLower + 1).join(' ');
  name = name.replace(NATIONALITY, '').trim();
  if (!name || !/^[A-Z0-9]/.test(name) || name.split(/\s+/).length > 5) return null;
  // Sentences and plurals, not names: "Startups", "Three AI companies".
  if (/^(startups?|companies|firms|investors?|vcs?|the|this|these|how|why|what|\d+)\b/i.test(name)) return null;
  return name;
}

// Skills and platforms named in IT job titles / descriptions, and the Amzur
// service each points to (null: general engineering, or work Amzur doesn't do:
// its ERP work is NetSuite only, user 2026-12-14).
const SKILLS = [
  ['NetSuite', /\bnetsuite\b/i, 'ERP'],
  ['SAP', /\bsap\b/i, null],
  ['Dynamics 365', /\bdynamics( 365)?\b/i, null],
  ['Workday', /\bworkday\b/i, null],
  ['Salesforce', /\bsalesforce\b/i, null],
  ['ServiceNow', /\bservicenow\b/i, 'Cloud'],
  ['AWS', /\b(aws|amazon web services)\b/i, 'Cloud'],
  ['Azure', /\bazure\b/i, 'Cloud'],
  ['GCP', /\b(gcp|google cloud)\b/i, 'Cloud'],
  ['Kubernetes', /\b(kubernetes|k8s)\b/i, 'Cloud'],
  ['Terraform', /\bterraform\b/i, 'Cloud'],
  ['DevOps', /\b(devops|sre|site reliability)\b/i, 'Cloud'],
  ['AI / ML', /\b(machine learning|ml engineer|ai engineer|llms?|genai|generative ai|deep learning|nlp|computer vision)\b/i, 'AI'],
  ['RPA', /\b(rpa|uipath|automation anywhere|power automate)\b/i, 'Process Automation'],
  ['Mainframe / COBOL', /\b(mainframe|cobol)\b/i, 'Legacy Modernization'],
  ['Data engineering', /\b(data engineer(ing)?|snowflake|databricks|spark|airflow|dbt|etl)\b/i, null],
  ['Python', /\bpython\b/i, null],
  ['Java', /\bjava\b(?!script)/i, null],
  ['.NET / C#', /(\.net\b|\bc#)/i, null],
  ['Go', /\b(golang|go engineer|go developer)\b/i, null],
  // "Node.js" / "NodeJS", not "node" alone (Panthalassa's ocean "Node", 2026-12-08).
  ['Node.js', /\bnode\.?js\b/i, null],
  ['TypeScript', /\btypescript\b/i, null],
  ['React', /\breact\b/i, null],
  ['Angular', /\bangular\b/i, null],
  ['Ruby on Rails', /\b(ruby|rails)\b/i, null],
  ['PHP', /\bphp\b/i, null],
  ['iOS', /\b(ios|swift)\b/i, null],
  ['Android', /\b(android|kotlin)\b/i, null],
  ['QA / Test automation', /\b(qa|quality assurance|test automation|sdet|selenium|cypress|playwright)\b/i, null],
];

/**
 * Skills / platforms the IT roles ask for, most-asked first.
 * @param {{ title: string, text?: string }[]} jobs IT roles only.
 * @returns {{ name: string, roles: number, lob: string | null }[]}
 */
function skillsFromJobs(jobs) {
  return SKILLS.map(([name, pattern, lob]) => ({
    name,
    lob,
    roles: (jobs || []).filter((job) => pattern.test(`${job.title || ''} ${job.text || ''}`)).length,
  }))
    .filter((skill) => skill.roles > 0)
    .sort((a, b) => b.roles - a.roles);
}

// Specific services, in tie-break order. Application Development is the
// general case (product engineers) and Extended Team covers several hires.
const SPECIFIC_LOBS = ['ERP', 'AI', 'Legacy Modernization', 'Process Automation', 'Cloud', 'Solution'];

/**
 * A role on an ERP system other than NetSuite (SAP Engineer, Workday Analyst,
 * or an "ERP Manager" whose posting names only such systems): not Amzur work.
 */
function otherErpRole(job) {
  const title = job.title || '';
  if (/\bnetsuite\b/i.test(title)) return false;
  if (sapRole(title) || otherErpsNamed(title).length) return true;
  const text = job.text || '';
  return /\berp\b/i.test(title) && !/\bnetsuite\b/i.test(text) && (mentionsSap(text) || otherErpsNamed(text).length > 0);
}

/**
 * The Amzur services the open IT roles map to. Roles on other ERP systems map
 * to none (Conduct was filed under ERP for its SAP jobs, 2026-12-14).
 * @param {{ title: string, text?: string }[]} jobs IT roles only.
 * @returns {{ lob: string | null, services: { lob: string, roles: number }[] }} `lob`: the lead's service, null when none fits.
 */
function servicesForRoles(jobs) {
  const counts = new Map();
  const add = (lob, n = 1) => counts.set(lob, (counts.get(lob) || 0) + n);
  const suited = (jobs || []).filter((job) => !otherErpRole(job));
  if (!suited.length) return { lob: null, services: [] };
  for (const job of suited) {
    // The title says what the role is; the skills it lists can name a platform.
    const lob = matchLob(job.title) || SKILLS.find(([, pattern, skillLob]) => skillLob && pattern.test(job.title || ''))?.[2] || 'Application Development';
    add(lob === 'Staffing' || lob === 'Offshore' || lob === 'Extended' ? 'Application Development' : lob);
  }
  const itRoles = suited.length;
  // Several engineers at once: an extended team can cover them (no offshore
  // preference is stated in a job board, so Extended Team, not Offshore).
  if (itRoles >= 3) add('Extended', itRoles);
  const services = [...counts.entries()].map(([lob, roles]) => ({ lob, roles })).sort((a, b) => b.roles - a.roles);
  // A specific service wins when at least two roles (or half of them) need it.
  const specific = SPECIFIC_LOBS.map((lob) => ({ lob, roles: counts.get(lob) || 0 }))
    .filter(({ roles }) => roles >= 2 || (roles >= 1 && roles * 2 >= itRoles))
    .sort((a, b) => b.roles - a.roles)[0];
  const lob = specific ? specific.lob : itRoles >= 3 ? 'Extended' : 'Application Development';
  return { lob, services };
}

/**
 * IT roles among a careers board's jobs (internships and non-IT roles dropped),
 * one per distinct title: the same role posted in several cities is one role
 * (user, 2026-12-08). Each kept job carries `postings` and `locations`;
 * `{ distinct: false }` gives every posting.
 * @param {{ title: string, text?: string, location?: string }[]} jobs
 */
function itJobs(jobs, { distinct = true } = {}) {
  const it = (jobs || []).filter((job) => isItRole(job.title) && !hardwareRole(job.title, job.text));
  if (!distinct) return it;
  const byRole = new Map();
  for (const job of it) {
    const key = roleKey(job.title, job.location);
    const role = byRole.get(key);
    if (!role) byRole.set(key, { ...job, postings: 1, locations: job.location ? [job.location] : [] });
    else {
      role.postings++;
      if (job.location && !role.locations.includes(job.location)) role.locations.push(job.location);
    }
  }
  return [...byRole.values()];
}

module.exports = {
  MIN_FUNDED_IT_ROLES,
  fundingFromHeadline,
  companyBeforeVerb,
  fundingAmount,
  fundingRound,
  skillsFromJobs,
  servicesForRoles,
  itJobs,
};
