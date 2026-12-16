// Check a lead against Amzur's ideal customer profile (ICP) before it is shown:
//
//   Size      Annual revenue $10M–$200M (Amzur's existing research). When
//             revenue is unknown, headcount is used as a proxy (~50–1,000
//             employees is roughly that revenue band).
//   Maturity  An established business with existing systems, operational
//             complexity and technology investments, not an early-stage startup.
//   Role      The person to engage is a CTO, COO, CIO, VP of Technology, Head of
//             Digital Transformation or a senior operational leader. For
//             LinkedIn posts the author is the contact, so their role is checked.
//
// Each check is 'match', 'outside' or 'unknown'. Overall:
//   outside     any check is outside: hidden from the dashboard
//   match       size and maturity match (and role, for LinkedIn posts)
//   unverified  nothing fails but something couldn't be confirmed: shown, flagged
// CommonJS so scripts can require it too.
const { largeEnterpriseReason } = require('./largeEnterprise');
const { isTexasDirBuyer, DIR_CONTRACTS } = require('./texasDir');

// Minimum revenue $5M for every service (user, 2026-12-08, after Clean Power
// Alliance at $7.75M fell out under the old $10M floor).
const ICP = {
  minRevenue: 5e6,
  maxRevenue: 200e6,
  // Headcount proxy for the revenue band.
  minEmployees: 50,
  maxEmployees: 1000,
  // Clearly too small / too large when only headcount is known.
  tooFewEmployees: 20,
  tooManyEmployees: 2000,
  minYearsInBusiness: 5,
};

const ROLES_TEXT = 'CTO, COO, CIO, VP of Technology, Head of Digital Transformation or a senior operational leader';


// Senior leaders who own technology or operational change.
const ICP_ROLE =
  /\b(cto|coo|cio|cdo|ceo|chief (technology|technical|operating|operations|information|digital|executive|transformation|data|product) officer|vp,? (of )?(technology|engineering|it|information technology|operations|digital|product|transformation)|vice president,? (of )?(technology|engineering|it|information technology|operations|digital|transformation)|svp|evp|head of (digital( transformation)?|technology|it|engineering|operations|transformation|innovation)|director of (it|technology|operations|digital|engineering|information technology|business systems)|it director|managing director|founder|co-founder|business owner|company owner|president|general manager)\b/i;

// Per-service ICPs (Amzur Marketing "Key Data Points by Service Line" sheet).
// Services not listed use ICP / ICP_ROLE above.
// NetSuite ERP (decided 2026-12-01): 50-1,000 employees (up to 2,000 allowed;
// under 50 or over 2,000 ruled out), $5M-$200M revenue (floor lowered from $10M on 2026-12-08, ceiling raised
// from $100M on 2026-12-16 after DHR Global at $185M was cleaned up); buyers are finance
// leaders (CFO / VP Finance / Finance Director / Controller) with the CEO / MD
// as approver, plus COO, NetSuite admin and CTO / IT manager.
// 2026 MQL sheet: procurement officers / managers, finance managers and IT
// administrators also send NetSuite enquiries.
const FINANCE_ROLE =
  /\b(cfo|chief financial officer|vp,? (of )?finance|vice president,? (of )?finance|finance director|director of finance|head of finance|financial controller|controller|finance manager|netsuite (admin|administrator)|(head|director|manager|officer|lead)(,? of)? (procurement|purchasing)|procurement (manager|officer|lead|head|director)|purchasing manager|it administrator|it admin)\b/i;
// Talent Acquisition / Recruiting / HR leaders involved in technical hiring.
const TALENT_ROLE =
  /\b((head|director|vp|vice president|manager|lead)(,? of)? (talent( acquisition)?|recruiting|recruitment|people|hr|human resources)|talent acquisition|technical recruit(er|ing)|recruiting manager|chief people officer|chief human resources officer|chro)\b/i;
const IT_LEADER_ROLE =
  /\b((vp|vice president|head|director)(,? of)? (it|information technology|engineering|application development|applications|infrastructure|software)|it director|engineering manager|it manager)\b/i;

const PRODUCT_LEADER_ROLE = /\b((vp|vice president|head|director)(,? of)? product|chief product officer|cpo)\b/i;

// Solutions / Software (ICP sheet, 2026-12-01): Solution Engineering,
// Application Development and Legacy Modernization. 50-1,000 employees,
// $5M-$500M (floor $5M since 2026-12-08), small IT team that can't absorb a new build or modernization;
// buyers are technology / engineering / product leaders and the CIO, the
// CEO / Founder at smaller companies; funded startups fit (MVP work).
const SOLUTIONS_ICP = {
  label: 'Solutions / Software',
  rolesShort: 'Technology, Engineering or Product leaders',
  minRevenue: 5e6,
  maxRevenue: 500e6,
  minEmployees: 50,
  maxEmployees: 1000,
  tooFewEmployees: 50,
  tooManyEmployees: 2000,
  allowFundedStartups: true,
  role: new RegExp(`${IT_LEADER_ROLE.source}|${PRODUCT_LEADER_ROLE.source}|${ICP_ROLE.source}`, 'i'),
  rolesText: 'CTO / CIO, VP / Head / Director of Engineering, Product, Software or IT, Head of Product, or the CEO / Founder at smaller companies',
};

// Cloud & Managed Services (ICP sheet "Managed Services", 2026-12-01):
// 100-2,000 employees, $5M-$500M (floor $5M since 2026-12-08), a small IT team (under ~10) stretched by
// run work; buyers are IT operations / infrastructure / QA leaders, the CTO /
// Head of Engineering, and the CEO / COO at smaller firms.
const OPS_LEADER_ROLE =
  /\b((vp|vice president|head|director)(,? of)? (it operations|it ops|infrastructure|operations|qa|quality assurance|quality engineering|cloud|devops|platform)|qa director|head of qa|it director|engineering manager|ciso|head of security)\b/i;

// Extended Teams (ICP sheet, 2026-12-01).
const EXTENDED_TEAMS_ICP = {
    label: 'Extended Teams',
    rolesShort: 'Engineering, Product or IT leaders, Talent Acquisition',
    allowFundedStartups: true,
    minRevenue: 5e6,
    maxRevenue: 500e6,
    minEmployees: 50,
    maxEmployees: 1000,
    tooFewEmployees: 50,
    tooManyEmployees: 2000,
    role: new RegExp(`${IT_LEADER_ROLE.source}|${PRODUCT_LEADER_ROLE.source}|${TALENT_ROLE.source}|${ICP_ROLE.source}`, 'i'),
    rolesText: 'CTO / CIO, VP / Head / Director of Engineering, Product, Software or IT, Engineering Manager, Talent Acquisition, or the CEO / Founder / COO at smaller companies',
};

const SERVICE_ICP = {
  Cloud: {
    label: 'Cloud & Managed Services',
    rolesShort: 'IT Operations, Infrastructure or QA leaders',
    minRevenue: 5e6,
    maxRevenue: 500e6,
    minEmployees: 100,
    maxEmployees: 2000,
    tooFewEmployees: 100,
    tooManyEmployees: 2000,
    role: new RegExp(`${OPS_LEADER_ROLE.source}|${IT_LEADER_ROLE.source}|${ICP_ROLE.source}`, 'i'),
    rolesText: 'CIO / IT Director / Head of IT / VP IT Operations or Infrastructure, CTO / Head of Engineering, Head of QA, or the CEO / COO at smaller firms',
  },
  Solution: SOLUTIONS_ICP,
  'Application Development': SOLUTIONS_ICP,
  'Legacy Modernization': SOLUTIONS_ICP,
  // Extended Teams (ICP sheet, 2026-12-01): growing
  // companies of 50-1,000 employees and $5M-$500M (floor $5M since 2026-12-08) with a lean IT team;
  // buyers are technology / engineering / product leaders, Talent Acquisition
  // and, at small companies, the CEO / Founder or COO.
  Extended: EXTENDED_TEAMS_ICP,
  // Offshore Extended Team: same buyers and size band, delivered from offshore.
  Offshore: { ...EXTENDED_TEAMS_ICP, label: 'Offshore Extended Teams' },
  // USA IT Staffing (ICP sheet + discussion, 2026-12-01): end-client US
  // companies with live IT hiring; small / mid-sized first (50-3,000
  // employees, $5M-$100M, floor $5M since 2026-12-08); large enterprises are secondary, not excluded;
  // buyers are IT leaders and Talent Acquisition / Recruiting / HR leaders.
  Staffing: {
    label: 'IT Staffing',
    rolesShort: 'IT leaders, Talent Acquisition or HR',
    minRevenue: 5e6,
    maxRevenue: 100e6,
    minEmployees: 50,
    maxEmployees: 3000,
    tooFewEmployees: 50,
    tooManyEmployees: 10000,
    largeIsSecondary: true,
    role: new RegExp(`${TALENT_ROLE.source}|${IT_LEADER_ROLE.source}|${ICP_ROLE.source}`, 'i'),
    rolesText: 'CTO / CIO, VP / Head / Director of IT, Engineering or Application Development, or a Talent Acquisition / Recruiting / HR leader',
  },
  ERP: {
    label: 'NetSuite ERP',
    rolesShort: 'CFO / Finance leaders, CEO approves',
    minRevenue: 5e6,
    maxRevenue: 200e6,
    minEmployees: 50,
    maxEmployees: 1000,
    allowEmployeesUpTo: 2000,
    tooFewEmployees: 50,
    tooManyEmployees: 2000,
    role: new RegExp(`${FINANCE_ROLE.source}|${ICP_ROLE.source}`, 'i'),
    rolesText: 'CFO, VP Finance, Finance Director / Manager or Controller (CEO / MD approves), COO, Procurement Manager, NetSuite / IT admin or CTO / IT manager',
  },
};

// NetSuite ERP in Africa (2026 MQL sheet, decided 2026-12-02): the Kenyan
// leads that reached a demo or opportunity had ~$5M-$20M revenue and 40-150
// staff; under ~$5M and 20 staff they stalled on the ~$15K entry price.
const REGION_ICP = {
  'ERP:Africa': { label: 'NetSuite ERP (Africa)', minRevenue: 5e6, minEmployees: 30, tooFewEmployees: 20 },
};

/** The ICP rules for a lead's service (lob) and region, falling back to the general ICP. */
function icpRules(lob, region) {
  const service = SERVICE_ICP[lob] || {};
  const regional = REGION_ICP[`${lob}:${region}`] || {};
  return { ...ICP, role: ICP_ROLE, rolesText: ROLES_TEXT, rolesShort: 'CTO / COO / CIO / VP Tech / Head of DT', label: null, allowEmployeesUpTo: null, largeIsSecondary: false, allowFundedStartups: false, ...service, ...regional };
}

const STARTUP =
  /\b(stealth|pre-seed|seed (round|stage|funding)|series a\b|early[- ]stage|startup|start-up|founded (in )?(this|last) year|just launched|newly (formed|founded|launched))\b/i;
// Too early for any service even where funded startups fit.
const TOO_EARLY = /\b(stealth|pre-seed|seed (round|stage|funding)|founded (in )?(this|last) year|just launched|newly (formed|founded|launched))\b/i;
// Funded: Series A or later, or a named funding round.
const FUNDED = /\b(series [a-e]\b|raised \$?\d|funding round|venture[- ]backed|backed by)\b/i;

// Signs of existing systems / operational complexity worth modernizing.
const EXISTING_SYSTEMS =
  /\b(legacy|existing (system|platform|erp|crm|infrastructure)|current (system|platform|erp)|replace|replacement|migrat\w+|moderni[sz]\w*|upgrade|integrat\w+|erp|netsuite|sap|oracle|mainframe|on-?prem\w*|data cent(er|re)|multiple (sites|locations|systems|entities)|subsidiaries|operations across)\b/i;

// National / federal bodies: far larger than the ICP even though revenue doesn't apply.
const LARGE_PUBLIC_BODY =
  // "national" alone is too broad: a National Park Authority is a small local body.
  /\b(department of|ministry|federal|national (government|security|guard|health service|police)|central bank|army|navy|air force|marine corps|space force|pentagon|dod|dhs|nga|nasa|nhs england|\bva\b|veterans affairs|u\.?s\.? government|european commission|eu commission|government of|home office|cabinet office|hm treasury|hmrc|hm revenue)\b/i;
const PUBLIC_BODY =
  /\b(city of|county|municipal\w*|municipality|council|borough|state of|province|public works|pwd|nagar (palika|nigam)|panchayat|authority|commission|agency|school district|university|college|government|govt|port of|transit)\b/i;

// LinkedIn asks (user, 2026-12-03): no revenue band, from $1M up; this applies
// to LinkedIn search leads only. Headcount stands in when revenue is unknown.
const LINKEDIN_MIN_REVENUE = 1e6;
const LINKEDIN_MIN_EMPLOYEES = 10;
const LINKEDIN_TOO_FEW_EMPLOYEES = 5;
const LINKEDIN_BAND = '$1M+ revenue (LinkedIn asks)';
function linkedInSize(revenue, employees) {
  if (typeof revenue === 'number' && revenue > 0) {
    return revenue >= LINKEDIN_MIN_REVENUE
      ? { status: 'match', reason: `Revenue ${money(revenue)}: LinkedIn asks qualify from $1M, with no upper limit` }
      : { status: 'unknown', reason: `Revenue ${money(revenue)} is below $1M: team to validate` };
  }
  if (typeof employees === 'number' && employees > 0) {
    const count = employees.toLocaleString('en-US');
    if (employees >= LINKEDIN_MIN_EMPLOYEES) return { status: 'match', reason: `${count} employees: likely $1M+ revenue (LinkedIn asks have no upper limit)` };
    if (employees < LINKEDIN_TOO_FEW_EMPLOYEES) return { status: 'outside', reason: `${count} employees: likely under $1M revenue` };
    return { status: 'unknown', reason: `${count} employees: confirm revenue is $1M or more` };
  }
  return { status: 'unknown', reason: 'Company not identified yet, so size is unknown' };
}

const money = (value) =>
  value >= 1e9 ? `$${(value / 1e9).toFixed(1)}B` : value >= 1e6 ? `$${Math.round(value / 1e6)}M` : `$${Math.round(value / 1e3)}K`;

/**
 * @param {object} lead A lead row (companyName, employees, revenue, industry, signals).
 * @returns {{ status: 'match'|'outside'|'unverified', checks: { size: object, maturity: object, role: object }, summary: string }}
 */
function checkIcp(lead) {
  const signals = lead.signals && typeof lead.signals === 'object' ? lead.signals : {};
  const profile = signals.company || {};
  const name = lead.companyName || '';
  const linkedIn = signals.leadType === 'linkedin_post';
  const revenue = lead.revenue ?? profile.revenue ?? null;
  const employees = lead.employees ?? profile.employees ?? null;
  const sourceText = `${signals.sourceTitle || ''} ${signals.searchContext || ''} ${signals.requirement?.summary || ''}`;
  const profileText = `${profile.description || ''} ${profile.linkedinIndustry || ''}`;
  // Required here, not at the top: lib/publicSector.js requires this file.
  const { isUsPublicBody, publicSectorIndustry } = require('./publicSector');
  const publicSector =
    publicSectorIndustry({ name, industry: lead.industry, linkedinIndustry: profile.linkedinIndustry, tender: !!signals.tender }) ||
    PUBLIC_BODY.test(name) ||
    LARGE_PUBLIC_BODY.test(name);

  // ---- size ----
  // The lead's service decides the band (NetSuite ERP: $5M–$200M, 50–1,000
  // employees up to 2,000); other services use the general ICP.
  const rules = icpRules(lead.lob, lead.region || signals.geography);
  const band = `${money(rules.minRevenue)}–${money(rules.maxRevenue)}`;
  const forService = rules.label ? ` for ${rules.label}` : '';
  let size;
  const tooLarge = largeEnterpriseReason(name);
  // US public bodies are buyers whatever their size (user, 2026-12-08); Texas ones
  // can also buy directly through Amzur's Texas DIR contracts.
  const bodyFields = {
    name,
    industry: lead.industry,
    linkedinIndustry: profile.linkedinIndustry,
    aiIndustry: profile.aiIndustry,
    description: profile.description || '',
    website: profile.website || lead.website || null,
    title: signals.sourceTitle || '',
    location: `${signals.location || ''} ${lead.hq || ''}`,
    region: signals.geography || null,
    url: signals.tavilyUrl || null,
    leadType: signals.leadType,
  };
  const usPublic = isUsPublicBody(bodyFields);
  const texasDir = usPublic && isTexasDirBuyer(bodyFields);
  if (linkedIn) size = linkedInSize(revenue, employees);
  else if (tooLarge) size = { status: 'outside', reason: `Large enterprise, well above ${money(rules.maxRevenue)} revenue` };
  else if (texasDir) size = { status: 'match', reason: `Texas public body: can buy from Amzur directly through its Texas DIR contracts (${DIR_CONTRACTS})` };
  else if (usPublic) size = { status: 'match', reason: 'US public body: company-size bands don’t apply, so check the budget and contract size' };
  else if (LARGE_PUBLIC_BODY.test(name)) size = { status: 'outside', reason: 'National / federal public body, far larger than the ICP' };
  else if (typeof revenue === 'number' && revenue > 0) {
    // A revenue figure outside the band no longer hides the lead or sends it to
    // Not relevant: the team validates it (user, 2026-12-16: "Dont do revenue
    // check cleanup the leads, let them be in the live dashboard").
    if (revenue < rules.minRevenue) size = { status: 'unknown', reason: `Revenue ${money(revenue)} is below ${money(rules.minRevenue)}${forService}: team to validate` };
    else if (revenue > rules.maxRevenue)
      size = rules.largeIsSecondary
        ? { status: 'unknown', reason: `Revenue ${money(revenue)}: a larger company, secondary${forService} (approved-vendor lists slow entry)` }
        : { status: 'unknown', reason: `Revenue ${money(revenue)} is above ${money(rules.maxRevenue)}${forService}: team to validate` };
    else size = { status: 'match', reason: `Revenue ${money(revenue)} is within ${band}${forService}` };
  } else if (typeof employees === 'number' && employees > 0) {
    const count = employees.toLocaleString('en-US');
    const people = `${rules.minEmployees.toLocaleString('en-US')}–${rules.maxEmployees.toLocaleString('en-US')} employees`;
    if (employees < rules.tooFewEmployees) size = { status: 'outside', reason: `${count} employees: too small${forService || ` (likely under ${money(rules.minRevenue)} revenue)`}` };
    else if (employees > rules.tooManyEmployees) size = { status: 'outside', reason: `${count} employees: too large${forService || ` (likely over ${money(rules.maxRevenue)} revenue)`}` };
    else if (employees >= rules.minEmployees && employees <= rules.maxEmployees)
      size = { status: 'match', reason: `${count} employees: within ${people}${forService} (revenue not confirmed)` };
    else if (rules.largeIsSecondary && employees > rules.maxEmployees)
      size = { status: 'unknown', reason: `${count} employees: a larger company, secondary${forService} (approved-vendor lists slow entry)` };
    else if (rules.allowEmployeesUpTo && employees > rules.maxEmployees && employees <= rules.allowEmployeesUpTo)
      size = { status: 'match', reason: `${count} employees: above the ${people} core band but within ${rules.allowEmployeesUpTo.toLocaleString('en-US')}${forService}` };
    else size = { status: 'unknown', reason: `${count} employees: borderline for ${band}, so confirm revenue` };
  } else if (signals.leadType === 'inbound_form' && !signals.inbound?.businessEmail && !signals.inbound?.company)
    size = { status: 'unknown', reason: 'Used a personal email address, so the company isn’t known yet' };
  else if (publicSector) size = { status: 'unknown', reason: 'Public body: revenue doesn’t apply, so check budget and contract size' };
  else size = { status: 'unknown', reason: `Revenue and headcount not found, so confirm ${band} revenue${forService}` };

  // ---- maturity ----
  let maturity;
  const year = new Date().getFullYear();
  const founded = parseInt(profile.founded, 10);
  const startupText = STARTUP.test(profileText) || STARTUP.test(sourceText);
  const fundedStartup =
    startupText && rules.allowFundedStartups && !TOO_EARLY.test(`${profileText} ${sourceText}`) && FUNDED.test(`${profileText} ${sourceText}`);
  if (fundedStartup) maturity = { status: 'match', reason: `Funded startup: fits ${/Extended Teams/.test(rules.label || '') ? 'a dedicated pod' : 'MVP / product build work'}` };
  else if (startupText) maturity = { status: 'outside', reason: 'Early-stage startup, not an established business' };
  else if (founded && year - founded < ICP.minYearsInBusiness)
    maturity = { status: 'outside', reason: `Founded ${founded}: under ${ICP.minYearsInBusiness} years in business` };
  else if (founded) {
    const systems = EXISTING_SYSTEMS.test(sourceText);
    maturity = { status: 'match', reason: `Founded ${founded} (${year - founded} years)${systems ? ', with existing systems to change' : ''}` };
  } else if (publicSector) maturity = { status: 'match', reason: 'Established public body with existing systems' };
  else if (typeof employees === 'number' && employees >= ICP.minEmployees)
    maturity = { status: 'match', reason: `${employees.toLocaleString('en-US')} employees: established operations` };
  else if (EXISTING_SYSTEMS.test(sourceText))
    maturity = { status: 'unknown', reason: 'Mentions existing systems, but company age not confirmed' };
  else maturity = { status: 'unknown', reason: 'Company age and maturity not confirmed' };

  // ---- role ----
  let role;
  if (linkedIn) {
    // The author's headline, or the snippet text before the post body starts
    // ("Jane Doe – CTO at Acme | 12 comments ..."), never the ask itself.
    const head = (signals.searchContext || '').split(/\b(looking for|seeking|can anyone|could anyone|any recommendations|does anyone|i'?m|we'?re|hi|hello)\b/i)[0].slice(0, 160);
    // Title from Apollo once the author is revealed, else the snippet's headline area.
    const author = `${signals.apollo?.author?.title || ''} ${signals.authorTitle || ''} ${head}`;
    const title = author.match(rules.role);
    role = title
      ? { status: 'match', reason: `Author appears to be ${title[0]}` }
      : { status: 'unknown', reason: `Author’s role not confirmed. ICP contacts are a ${rules.rolesText}` };
  } else if (signals.leadType === 'inbound_form') {
    // The person who filled in the form: their title, if they gave one or Apollo found it.
    const given = `${signals.inbound?.jobTitle || ''} ${(signals.apollo?.contacts || []).find((c) => c.email && c.email === signals.inbound?.email)?.title || ''}`;
    const title = given.match(rules.role);
    role = title
      ? { status: 'match', reason: `Contact is ${title[0]}` }
      : { status: 'unknown', reason: `Contact’s role not confirmed. ICP contacts are a ${rules.rolesText}` };
  } else {
    role = { status: 'match', reason: `Engage the ${rules.rolesText}` };
  }

  const checks = { size, maturity, role };
  const values = Object.values(checks);
  const status = values.some((c) => c.status === 'outside')
    ? 'outside'
    : values.every((c) => c.status === 'match')
      ? 'match'
      : 'unverified';
  const summary =
    status === 'outside'
      ? values.find((c) => c.status === 'outside').reason
      : status === 'match'
        ? 'Matches the ICP'
        : values.filter((c) => c.status === 'unknown').map((c) => c.reason).join(' · ');
  // The size band that applied, for the lead page ("$5M–$200M revenue").
  const sizeBand = linkedIn ? LINKEDIN_BAND : `${band} revenue${forService}`;
  // The people to engage for this service, for the lead page.
  return { status, checks, summary, sizeBand, roleBand: rules.rolesShort };
}

module.exports = { checkIcp, icpRules, ICP, ICP_ROLE, ROLES_TEXT, PUBLIC_BODY, LARGE_PUBLIC_BODY };
