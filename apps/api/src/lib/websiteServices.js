// The services on amzur.com's Services menu (2026-12), and which one a lead
// needs, read from its text. Each belongs to a dashboard line of business
// (lead.lob); only that line's services are considered, most specific first.
// IT Staffing, Extended Team and Process Automation leads have no website
// service. CommonJS so scripts and tests can use it.

/** @type {{ name: string, group: string, lob: string, pattern: RegExp }[]} */
const WEBSITE_SERVICES = [
  // Software Solutions
  { name: 'MVP Development', group: 'Software Solutions', lob: 'Application Development', pattern: /\b(mvps?|minimum viable product|first version of (our|the) (app|product|platform))\b/i },
  { name: 'Digital Product Engineering', group: 'Software Solutions', lob: 'Application Development', pattern: /\b(product engineering|digital product|saas (product|platform)|build (our|a|the) (product|platform)|product development (team|partner))\b/i },
  { name: 'Custom Software Development', group: 'Software Solutions', lob: 'Application Development', pattern: /\b(custom software|bespoke software|custom[- ]built|software development (company|partner|agency|firm|services))\b/i },
  { name: 'Application Development', group: 'Software Solutions', lob: 'Application Development', pattern: /\b(mobile apps?|web apps?|applications?|app development|ios|android|full[- ]?stack|software engineers?|developers?)\b/i },
  { name: 'Legacy Application Modernization', group: 'Software Solutions', lob: 'Legacy Modernization', pattern: /\b(legacy|moderni[sz]\w*|mainframe|cobol|vb6|visual basic|re-?platform\w*|rewrite|system replacement)\b/i },
  // Cloud
  { name: 'Managed Testing Services', group: 'Managed IT Services', lob: 'Cloud', pattern: /\b(qa|quality assurance|software testing|test automation|testing services|managed testing|sdet|automation testing)\b/i },
  { name: 'Managed Infrastructure Services', group: 'Managed IT Services', lob: 'Cloud', pattern: /\b(managed (it|infrastructure|services?|service provider)|msps?|service desk|help ?desk|it support|24 ?[x/] ?7|monitoring|noc|infrastructure management)\b/i },
  { name: 'Cloud Migration', group: 'Cloud', lob: 'Cloud', pattern: /\b(cloud migration|migrat\w+ (to|into|onto) (the )?(cloud|aws|azure|gcp|google cloud)|lift[- ]and[- ]shift|data cent(er|re) (exit|migration))\b/i },
  { name: 'AWS Services', group: 'Cloud', lob: 'Cloud', pattern: /\b(aws|amazon web services)\b/i },
  { name: 'Cloud-native Development', group: 'Cloud', lob: 'Cloud', pattern: /\b(cloud[- ]native|serverless|kubernetes|microservices|containeri[sz]\w*|azure|gcp|google cloud)\b/i },
  // AI / ML
  { name: 'Computer Vision', group: 'AI / ML', lob: 'AI', pattern: /\b(computer vision|image recognition|object detection|video analytics|ocr|visual inspection)\b/i },
  { name: 'Machine Learning & Deep Learning', group: 'AI / ML', lob: 'AI', pattern: /\b(machine learning|deep learning|ml (engineer|model|platform|ops)|mlops|neural networks?|predictive model\w*)\b/i },
  { name: 'AI Workflow Automation', group: 'AI / ML', lob: 'AI', pattern: /\b(ai (workflow|automation|agents?)|agentic|automat\w+ .{0,40}\b(with|using) ai|ai[- ]powered automation|chatbots?|copilots?|llm (app|integration))\b/i },
  { name: 'AI Strategy and Consulting', group: 'AI / ML', lob: 'AI', pattern: /\b(ai (strategy|consult\w*|roadmap|readiness|adoption|workshop)|use cases?|where (to|can we) (use|apply) ai)\b/i },
  // NetSuite ERP Solutions
  { name: 'SuiteApp Development', group: 'NetSuite ERP Solutions', lob: 'ERP', pattern: /\b(suiteapps?|suitecloud|suitescript)\b/i },
  { name: 'NetSuite Data Migration', group: 'NetSuite ERP Solutions', lob: 'ERP', pattern: /\b(data migration|migrat\w+ (our |the |all )?(data |records |history )?(from|off) (quickbooks|tally|zoho|sage|xero|spreadsheets|excel)|(data|records) from (quickbooks|tally|zoho|sage|xero)|mov(e|ing) (from|off) (quickbooks|tally|zoho|sage))\b/i },
  { name: 'NetSuite Integration', group: 'NetSuite ERP Solutions', lob: 'ERP', pattern: /\b(integrat\w+|connectors?|apis?|etims|kra|m-pesa|3pl|edi)\b/i },
  { name: 'NetSuite Customization', group: 'NetSuite ERP Solutions', lob: 'ERP', pattern: /\b(customi[sz]\w+|workflows?|approval (matrix|routing|workflow)|custom (reports?|fields?|forms?)|saved searches)\b/i },
  { name: 'NetSuite Support Services', group: 'NetSuite ERP Solutions', lob: 'ERP', pattern: /\b(netsuite (support|admin\w*|optimi[sz]\w+|health check)|ongoing support|support (partner|services))\b/i },
  { name: 'Oracle NetSuite Implementation', group: 'NetSuite ERP Solutions', lob: 'ERP', pattern: /\b(implement\w*|new erp|erp (system|software|selection)|select\w* an erp|go[- ]live|outgrow\w*|replac\w+ (quickbooks|tally|zoho|our))\b/i },
  { name: 'NetSuite Consulting', group: 'NetSuite ERP Solutions', lob: 'ERP', pattern: /\b(netsuite|erp)\b/i },
];

/** The text a lead's need is described in. */
function needText(lead) {
  const s = (lead && lead.signals) || {};
  const req = s.requirement || {};
  // Job postings: the job title says what the need is; descriptions mention
  // integrations, monitoring, AWS... in passing.
  const jobPosting = req.kind === 'job' || /greenhouse\.io|lever\.co|ashbyhq\.com|\/\/jobs\./i.test(s.tavilyUrl || '');
  if (jobPosting) return [lead && lead.intentSignal, s.sourceTitle, req.headline].filter(Boolean).join(' ');
  return [
    lead && lead.intentSignal,
    s.sourceTitle,
    req.headline,
    req.summary,
    ...(req.sections || []).flatMap((section) => section.bullets || []),
    s.inbound && s.inbound.message,
    s.linkedinPost && s.linkedinPost.text,
    s.searchContext,
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * The amzur.com service a lead needs, or null.
 * @param {{ lob?: string, intentSignal?: string, signals?: any }} lead
 * @returns {{ name: string, group: string } | null}
 */
function websiteServiceOf(lead) {
  const text = needText(lead);
  if (!text) return null;
  const found = WEBSITE_SERVICES.find((service) => service.lob === (lead && lead.lob) && service.pattern.test(text));
  return found ? { name: found.name, group: found.group } : null;
}

module.exports = { WEBSITE_SERVICES, websiteServiceOf };
