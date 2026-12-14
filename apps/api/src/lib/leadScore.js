// Explainable lead score (0-100), recalculated every time leads are loaded so
// it follows the latest data (ICP checks, Apollo contacts, age). Every point
// has a reason the lead page can show.
//
//   Buying intent        up to 30  website enquiry / open RFP / LinkedIn ask 30, new tech /
//                                  finance leader or acquisition 15,
//                                  job post 20 with a sign of outside help (contract, rollout, partners) else 10,
//                                  Extended Team job post (teamIntent): one role for 3+ people 24,
//                                  10+ distinct IT roles 22, 5-9 20, 3-4 18; + urgent wording 3,
//                                  roles open 90+ days 3, 3+ locations 2, headcount growth 3 (max 30),
//                                  other announcement 10, review required 5
//   ICP                  up to 25  match 25, unverified 10
//   Fit with Amzur       up to 15  5 per Amzur service area named in the need
//   Recency              up to 15  15 when posted today, 0 at 20 days
//   Priority industry        5     priority industries in config/industries.json
//                                  (Healthcare, Pharma, MedTech, Insurance, Energy, Retail, Manufacturing,
//                                  Distribution, Financial Services)
//   Target region        up to 10  USA 10 (first priority); UAE, Europe or Africa tier 1 5; Africa tier 2 3
//   Contact found            5     a decision maker's email revealed
//
// IT Staffing has its own points (user, 2026-12-14: "ICP is not same for all
// the LOBs"), see staffingBreakdown: vendor intent up to 35, IT Staffing ICP 25,
// role fit 15, recency 15, USA 5, contact 5. No industry points (IT Staffing
// takes any industry) and none for service words in the job text.
// CommonJS so scripts can require it too.
const { maxAgeFor, isHiringLead } = require('../config/recency');
const { isTargetRegion, normalizeRegion, isAfricaTier2, isExtendedTeamsPriorityEurope } = require('./geography');
const { assessEnquiry } = require('./inbound');
const { icpRules } = require('./icp');
const { staffingPlatformRole, isItRole } = require('./staffing');
const { cleanJobTitle } = require('./jobIntent');
const industryConfig = require('../config/industries.json');

const PRIORITY_INDUSTRIES = new Set(industryConfig.industries.filter((i) => i.priority).map((i) => i.name));

const SERVICE_AREAS = [
  // Traceability (e.g. pharma track-and-trace rules) is ERP / supply-chain work.
  ['ERP / NetSuite', /\b(netsuite|erp|sap|s\/4 ?hana|oracle|dynamics 365|workday|business central|track[- ](and|&)[- ]trace|traceability|seriali[sz]ation|lot tracking|inventory management|supply chain|quickbooks|tally( prime)?|zoho books|ap automation|(2|3|two|three)[- ]way match(ing)?|wms|warehouse management|etims|m-pesa reconciliation|oneworld|sage (50|100|200|300|intacct|x3)|month[- ]end close|financial close|procure[- ]to[- ]pay|order[- ]to[- ]cash|(coupa|ariba|jaggaer) (supplier|invoic\w*)|cpq (for|in|with|on|and) netsuite|netsuite cpq|point[- ]of[- ]sale|demand planning)\b/i],
  ['Cloud', /\b(cloud|aws|azure|gcp|google cloud|data cent(er|re)|migration|disaster recovery|business continuity|finops|well[- ]architected)\b/i],
  ['Application development', /\b(software|application|app|portal|full[- ]?stack|front[- ]?end|back[- ]?end|mobile|api|saas (product|platform) (build|development)|mvp|prototype|marketplace|build\w* (an? |our |the )?iot (platform|app|solution)|iot (platform|app|solution) development|multi[- ]tenant|policy administration|quote[- ]to[- ]bind|claims (platform|system|portal)|patient portal|telehealth|hl7|fhir)\b/i],
  ['Legacy modernization', /\b(legacy|mainframe|cobol|moderni[sz]\w*|system replacement|core (system|banking)|as\/?400|iseries|powerbuilder|oracle forms|vb6|\.net framework|java ee|j2ee|angularjs|silverlight|client[- ]server)\b/i],
  ['Automation / AI', /\b(automation|rpa|uipath|ai|machine learning|llm|agentic|scada|computer vision|ocr|document (intelligence|processing)|predictive (maintenance|analytics)|demand forecasting|load forecasting|fraud detection|anomaly detection|defect detection|chatbots?|nlp)\b/i],
  ['Data', /\b(data (platform|engineering|warehouse|analytics|pipeline|quality)|analytics|business intelligence|snowflake|databricks|power bi|tableau|etl|esg reporting|sustainability reporting)\b/i],
  ['DevOps / platform', /\b(devops|sre|kubernetes|terraform|ci\/cd|platform engineer\w*)\b/i],
  ['IT staffing / extended team', /\b(contract[- ]to[- ]hire|\(contract\)|contract (role|position|developers?|engineers?)|it staffing|staff augmentation|team augmentation|extended team|dedicated (team|developers)|temp[- ]to[- ]perm|permanent placement|direct[- ]hire|build[- ]operate[- ]transfer|nearshore|offshore (team|development))\b/i],
  ['Integration / IT services', /\b(integrat\w+|managed services|service desk|it services|application (support|maintenance)|managed application|load testing|performance testing|accessibility (testing|audit)|wcag|test automation|qa (outsourcing|partner)|noc)\b/i],
];

// Job posts: a plain full-time hire is weak intent (they want an employee).
// These hints suggest outside help: a contract or interim role, a project with
// an end (a migration, an ERP rollout, a go-live), or working with partners.
const JOB_OUTSIDE_HELP = [
  [/\b(contract(-to-hire)?|contractor|fixed[- ]term|interim|temporary|freelance|\d+[- ]month (contract|assignment|project)|project[- ]based|statement of work)\b/i, 'contract or interim role'],
  [/\b((netsuite|sap|s\/4 ?hana|erp|salesforce|dynamics( 365)?|workday|oracle|crm) (implementation|rollout|roll-out|migration|go[- ]live|upgrade)|(implement|roll out|migrate to|move to) (a new |our new )?(netsuite|sap|erp|salesforce|dynamics|workday|crm)|(sage|quickbooks|tally|zoho books|xero|sap|oracle|jd edwards|dynamics( 365| nav| gp| ax)?|navision|epicor|infor|odoo) to netsuite|netsuite (rescue|optimi[sz]ation|re-?implementation))\b/i, 'system rollout or migration'],
  [/\b(migrat(e|ing|ion) (from|to|off|of)|moderni[sz](e|ing|ation) (of )?(our|the|a|legacy)|legacy (system|platform|application)s? (replacement|modernization|migration)|go[- ]live|greenfield|(as\/?400|iseries|powerbuilder|oracle forms|vb6|\.net framework|java ee|angularjs) (migration|modernization|modernisation|rewrite|replacement)|end[- ]of[- ](life|support) (system|platform|application|software))\b/i, 'modernization or migration project'],
  [/\b(implementation partners?|systems? integrators?|consultan(t|cy|cies) (partners?|firms?)|outsourc\w+|offshore (team|partner|vendor)s?|managed service providers?|third[- ]party (vendors?|partners?|consultants?)|build[- ]operate[- ]transfer|manag(e|ing) (external|offshore|outsourced|vendor) (teams?|vendors?|partners?|delivery)|vendor (management|oversight))\b/i, 'works with outside partners'],
];

function jobOutsideHelp(lead, signals) {
  const req = signals.requirement || {};
  const text = [
    req.headline,
    req.summary,
    ...(req.sections || []).flatMap((s) => [s.title, ...(s.bullets || [])]),
    ...(req.facts || []).map((f) => `${f.label}: ${f.value}`),
    signals.sourceTitle,
    signals.searchContext,
  ]
    .filter(Boolean)
    .join(' ');
  // Several IT roles open at once (job board count): more than one hire can cover.
  const itRoles = signals.openItRoles && signals.openItRoles.itRoles;
  if (itRoles >= 3) return `${itRoles} open IT roles`;
  const found = JOB_OUTSIDE_HELP.find(([pattern]) => pattern.test(text));
  return found ? found[1] : null;
}

// Extended Team job leads (user's Extended Team pointers, 2026-12-13): the
// hiring pattern decides the strength. One role for several people is strong,
// many different roles moderate to strong; urgent wording, roles left open a
// long time, hiring in several places and a growing headcount add to it.
const TEAM_LOBS = new Set(['Extended', 'Offshore']);
function teamIntent(signals) {
  const o = signals.openItRoles || {};
  const roles = o.itRoles || 0;
  const same = o.sameRole && o.sameRole.positions >= 3 ? o.sameRole : null;
  const positions = o.estimatedPositions > roles ? ` (${o.estimatedPositions} positions)` : '';
  let points;
  let why;
  if (same) [points, why] = [24, `Hiring ${same.positions} × ${same.title} (same role)${roles >= 3 ? `, ${roles} IT roles in all` : ''}`];
  else if (roles >= 10) [points, why] = [22, `${roles} distinct IT roles open${positions}`];
  else if (roles >= 5) [points, why] = [20, `${roles} distinct IT roles open${positions}`];
  else if (roles >= 3) [points, why] = [18, `${roles} distinct IT roles open${positions}`];
  else return null;
  const extras = [];
  if (o.urgentRoles > 0) extras.push([3, `urgent hiring wording ("${o.urgentWording}")`]);
  if (o.longOpenRoles > 0) extras.push([3, `${o.longOpenRoles} role${o.longOpenRoles === 1 ? '' : 's'} open ${o.longOpenDays || 90}+ days`]);
  if (o.itLocations >= 3) extras.push([2, `hiring in ${o.itLocations} locations`]);
  const growth = (signals.apollo && signals.apollo.company && signals.apollo.company.growth) || {};
  if (growth.twelveMonths >= 10) extras.push([3, `headcount up ${growth.twelveMonths}% in 12 months`]);
  else if (growth.sixMonths >= 5) extras.push([3, `headcount up ${growth.sixMonths}% in 6 months`]);
  for (const [extra] of extras) points += extra;
  return [Math.min(30, points), [why, ...extras.map(([, text]) => text)].join(' · ')];
}

function intentPoints(lead, signals) {
  // A website enquiry is someone contacting Amzur directly: whether a vendor
  // was already chosen (a check for news and announcements) doesn't apply.
  if (signals.leadType === 'inbound_form') {
    const { status, reason } = assessEnquiry(signals);
    if (status !== 'genuine') return [0, reason];
    return SERVICE_AREAS.some(([, pattern]) => pattern.test(signals.inbound?.message || ''))
      ? [30, 'Contacted Amzur about a service Amzur sells']
      : [20, 'Contacted Amzur (no specific service named)'];
  }
  // Trigger events (services/discoveryEngine.js discoverTriggerLeads).
  if (signals.leadType === 'trigger_event') {
    const trigger = signals.trigger || {};
    if (trigger.type === 'leadership') return [15, `New ${trigger.role || 'technology leader'} in post: vendor reviews and new projects are likely`];
    if (trigger.type === 'acquisition') return [15, trigger.role === 'carve-out' ? 'New owner: system upgrades are likely' : 'Completed an acquisition: systems to combine'];
  }
  // Just raised money and hiring several IT people: budget and a need now.
  if (signals.leadType === 'funded_hiring') {
    const roles = (signals.openItRoles && signals.openItRoles.itRoles) || 0;
    return roles >= 3 ? [25, `Recently funded and hiring ${roles} IT roles`] : [20, `Recently funded and hiring ${roles} IT roles`];
  }
  if (signals.vendorStatus === 'review') return [5, 'Vendor status unclear (review required)'];
  if (signals.leadType === 'linkedin_post') return [30, 'Asked publicly for a provider'];
  const text = `${lead.intentSignal || ''} ${signals.sourceTitle || ''}`;
  if (signals.vendorStatus === 'open' || /\b(rfp|rfq|rfi|tender|bids?|proposals?)\b/i.test(text)) return [30, 'Open RFP / tender: vendor not chosen'];
  // NetSuite hiring signal (lib/netsuiteHiring.js): a potential opportunity, not a
  // confirmed buyer. Several NetSuite roles or adopting NetSuite score higher.
  if (signals.netsuiteHiring) {
    const { status, netsuiteRoles = 1 } = signals.netsuiteHiring;
    const several = netsuiteRoles >= 2;
    if (status === 'adopting' && several) return [25, `Implementing NetSuite and hiring ${netsuiteRoles} NetSuite roles`];
    if (status === 'adopting') return [20, 'Hiring to implement / move to NetSuite'];
    if (several) return [20, `${netsuiteRoles} NetSuite roles open: the team is growing`];
    return jobOutsideHelp(lead, signals) ? [15, 'NetSuite hire with a sign of outside help'] : [10, 'One NetSuite hire (a potential need, not a confirmed buyer)'];
  }
  if (/greenhouse\.io|lever\.co|\/\/jobs\./i.test(signals.tavilyUrl || '') || /^hiring\b/i.test(lead.intentSignal || '')) {
    // IT Staffing: a contract job isn't by itself a staffing opportunity
    // (user, 2026-12-11): the hiring type (lib/hiringType.js) decides the intent.
    if (lead.lob === 'Staffing') {
      const type = signals.hiringType?.type;
      if (type === 'external_staffing') return [30, 'Engages staffing vendors for this role'];
      if (type === 'direct_contract') return [5, 'Direct contract hire: the company employs the contractor itself'];
      if (type === 'unclear') return [12, 'Contract IT role; vendor intent unverified'];
      return [20, 'Hiring IT roles that IT Staffing can fill'];
    }
    const team = TEAM_LOBS.has(lead.lob) && signals.leadType !== 'funded_hiring' ? teamIntent(signals) : null;
    if (team) return team;
    const hint = jobOutsideHelp(lead, signals);
    return hint ? [20, `Hiring with a sign of outside help (${hint})`] : [10, 'Hiring an employee (no sign they want outside help)'];
  }
  return [10, 'Technology announcement'];
}

// The ICP that applied, by name: each service has its own (lib/icp.js).
// LinkedIn asks use one size rule for every service, so they aren't named.
function icpName(lead, signals) {
  const label = signals.leadType === 'linkedin_post' ? null : icpRules(lead.lob, signals.geography).label;
  return label ? `${label} ICP` : 'ICP';
}

function recencyItem(lead, signals) {
  const days = signals.postedAt ? (Date.now() - new Date(signals.postedAt).getTime()) / 86400000 : null;
  return {
    label: days === null ? 'Posting date unknown' : `Posted ${Math.max(0, Math.floor(days))} day${Math.floor(days) === 1 ? '' : 's'} ago`,
    points: days === null ? 0 : Math.max(0, Math.round(15 * (1 - Math.max(0, days) / maxAgeFor(lead.lob, isHiringLead(lead))))),
    max: 15,
  };
}

function contactItem(signals) {
  const contact = (signals.apollo?.contacts || []).some((c) => c.email);
  return { label: contact ? 'Decision maker’s email revealed' : 'No contact revealed yet', points: contact ? 5 : 0, max: 5 };
}

// IT Staffing's priority skill families (the IT Staffing slide, 2026-12-11):
// Fabric / Databricks and Salesforce / ServiceNow (staffingPlatformRole), and
// full-stack and AI-enabled engineering.
const PRIORITY_STAFFING_TITLE = /\b(full[- ]?stack|ai|ml|machine learning|llm|gen ?ai|generative ai|agentic)\b/i;

function staffingRoleItem(lead, signals) {
  const req = signals.requirement || {};
  const title = cleanJobTitle(req.headline || signals.sourceTitle || '', lead.companyName || '');
  const text = [req.summary, ...(req.sections || []).flatMap((s) => s.bullets || []), signals.searchContext].filter(Boolean).join(' ');
  if (staffingPlatformRole({ title, text }) || PRIORITY_STAFFING_TITLE.test(title)) return { label: `Priority IT Staffing skill: ${title}`, points: 15, max: 15 };
  if (isItRole(title)) return { label: `Core IT role: ${title}`, points: 10, max: 15 };
  return { label: 'Role not matched to an IT Staffing skill', points: 5, max: 15 };
}

// IT Staffing (2026-12-14): whether they use staffing vendors matters most, then
// the IT Staffing ICP. A size known only from headcount isn't a full match.
function staffingBreakdown(lead, signals, icp) {
  const [intent, label] = intentPoints(lead, signals);
  const status = icp?.status || 'unverified';
  const name = icpName(lead, signals);
  const revenue = lead.revenue ?? signals.company?.revenue;
  const revenueKnown = typeof revenue === 'number' && revenue > 0;
  return [
    // Confirmed vendor use (30 of 30 elsewhere) is the full 35 here.
    { label, points: intent === 30 ? 35 : intent, max: 35 },
    {
      label:
        status === 'match'
          ? `Matches the ${name}${revenueKnown ? '' : ' by headcount (revenue not confirmed)'}`
          : status === 'outside'
            ? `Outside the ${name}`
            : `${name} not verified yet`,
      points: status === 'match' ? (revenueKnown ? 25 : 20) : status === 'outside' ? 0 : 10,
      max: 25,
    },
    staffingRoleItem(lead, signals),
    recencyItem(lead, signals),
    normalizeRegion(signals.geography) === 'USA' ? { label: 'In the USA (IT Staffing is USA only)', points: 5, max: 5 } : { label: 'Not confirmed in the USA', points: 0, max: 5 },
    contactItem(signals),
  ];
}

const total = (breakdown) => Math.min(100, breakdown.reduce((sum, item) => sum + item.points, 0));

/**
 * @param {object} lead Lead row; `icp` (from checkIcp) when already computed.
 * @returns {{ score: number, breakdown: { label: string, points: number, max: number }[] }}
 */
function scoreLead(lead, icp) {
  const signals = lead.signals && typeof lead.signals === 'object' ? lead.signals : {};
  const breakdown = [];

  // Internal tests, junk and sales pitches sent through the website form score 0.
  if (signals.leadType === 'inbound_form') {
    const { status, reason } = assessEnquiry(signals);
    if (status !== 'genuine') return { score: 0, breakdown: [{ label: reason, points: 0, max: 100 }] };
  }

  if (lead.lob === 'Staffing' && signals.leadType !== 'inbound_form') {
    const items = staffingBreakdown(lead, signals, icp);
    return { score: total(items), breakdown: items };
  }

  const [intent, intentLabel] = intentPoints(lead, signals);
  breakdown.push({ label: intentLabel, points: intent, max: 30 });

  const icpStatus = icp?.status || 'unverified';
  breakdown.push({
    label: icpStatus === 'match' ? `Matches the ${icpName(lead, signals)}` : icpStatus === 'outside' ? `Outside the ${icpName(lead, signals)}` : `${icpName(lead, signals)} not verified yet`,
    points: icpStatus === 'match' ? 25 : icpStatus === 'outside' ? 0 : 10,
    max: 25,
  });

  const req = signals.requirement || {};
  // A website enquiry is judged on the person's own message, not the page they sent it from.
  const needText =
    signals.leadType === 'inbound_form'
      ? signals.inbound?.message || ''
      : [req.headline, req.summary, ...(req.sections || []).flatMap((s) => s.bullets || []), signals.sourceTitle, signals.searchContext]
          .filter(Boolean)
          .join(' ');
  const areas = SERVICE_AREAS.filter(([, pattern]) => pattern.test(needText)).map(([name]) => name);
  breakdown.push({
    label: areas.length ? `Need matches Amzur services: ${areas.slice(0, 3).join(', ')}` : 'No specific Amzur service named',
    points: Math.min(15, areas.length * 5),
    max: 15,
  });

  breakdown.push(recencyItem(lead, signals));

  const priority = PRIORITY_INDUSTRIES.has(lead.industry);
  breakdown.push({ label: priority ? `${lead.industry}: priority industry` : 'Not a priority industry', points: priority ? 5 : 0, max: 5 });

  // The USA is the first-priority region.
  const region = normalizeRegion(signals.geography);
  const inRegion = isTargetRegion(region);
  const africaTier2 = region === 'Africa' && isAfricaTier2(signals.location);
  // Extended Teams: UK, Nordics, Benelux (and Iceland) come first in Europe.
  const etPriorityEurope = (lead.lob === 'Offshore' || lead.lob === 'Extended') && region === 'Europe' && isExtendedTeamsPriorityEurope(`${signals.location || ''} ${lead.hq || ''}`);
  // Solutions / Software: UAE is a secondary region.
  const uaeSecondary = region === 'UAE' && ['Solution', 'Application Development', 'Legacy Modernization', 'Cloud'].includes(lead.lob);
  breakdown.push({
    label:
      region === 'USA'
        ? 'In the USA (first-priority region)'
        : africaTier2
          ? 'In Africa, tier 2 (NetSuite ERP)'
          : etPriorityEurope
            ? 'In UK / Nordics / Benelux (Extended Teams priority)'
            : uaeSecondary
              ? 'In the UAE (secondary region for this service)'
              : inRegion
              ? `In a target region (${region})`
              : 'Region not confirmed',
    points: region === 'USA' ? 10 : africaTier2 || uaeSecondary ? 3 : etPriorityEurope ? 8 : inRegion ? 5 : 0,
    max: 10,
  });

  breakdown.push(contactItem(signals));

  return { score: total(breakdown), breakdown };
}

module.exports = { scoreLead, jobOutsideHelp };
