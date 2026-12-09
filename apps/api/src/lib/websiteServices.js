// The services on amzur.com's Services menu and service pages (2026-12; the
// sitemap's pages were added 2026-12-03, except cybersecurity, Shopify and
// low-code, which Amzur no longer offers), and which one a lead
// needs, read from its text. Each belongs to a dashboard line of business
// (lead.lob); only that line's services are considered, most specific first.
// IT Staffing, Extended Team and Process Automation leads have no website
// service (but see noItTeamServices). CommonJS so scripts and tests can use it.
const { noItTeamReason } = require('./noItTeam');

/** @type {{ name: string, group: string, lob: string, pattern: RegExp }[]} */
const WEBSITE_SERVICES = [
  // Software Solutions
  { name: 'MVP Development', group: 'Software Solutions', lob: 'Application Development', pattern: /\b(mvps?|minimum viable product|first version of (our|the) (app|product|platform)|vibe[- ]cod\w*|(prototype|poc|proof of concept) (to|into) (production|a real product)|(built|made|prototyped) (it |this |our app )?(with|in|on|using) (lovable|bolt|replit|cursor|v0)|production[- ]ready (version|app|mvp))\b/i },
  // amzur.com/software-solutions/software-product-development-engineering/:
  // architecture, stack selection, development, QA, CI/CD, deployment, support.
  { name: 'Software Product Development & Engineering', group: 'Software Solutions', lob: 'Application Development', pattern: /\b(software product development|product development (and|&) engineering|software product engineering|end-to-end (software )?product development|product development (company|services|outsourcing)|(tech(nology)?|technical) stack selection|product architecture|scalable (software )?(architecture|platform)|enterprise software (product|platform|development)|software (platform|product) (build|development))\b/i },
  { name: 'Digital Product Engineering', group: 'Software Solutions', lob: 'Application Development', pattern: /\b(product engineering|digital product|saas (product|platform)|build (our|a|the) (product|platform)|product development (team|partner)|enterprise[- ]ready|enterprise readiness|security questionnaires?|multi[- ]tenant|inherited (a |the )?codebase|take over (our|the|a) codebase|re-?architect\w* (our|the) (product|platform)|product (roadmap|backlog|management) (partner|team)|build[- ]operate[- ]transfer|build\w* (an? |our |the )?iot (platform|app|solution)|iot (platform|app|solution) development|connected devices?)\b/i },
  { name: 'Custom Software Development', group: 'Software Solutions', lob: 'Application Development', pattern: /\b(custom software|bespoke software|custom[- ]built|custom [\w-]+ (dev|development) (company|firm|partner|agency|shop)|software development (company|partner|agency|firm|services)|manual workarounds|replace (our )?spreadsheets with (an? )?(app|system|tool|portal)|internal (portal|tool)s?)\b/i },
  { name: 'Application Development', group: 'Software Solutions', lob: 'Application Development', pattern: /\b(mobile apps?|web apps?|applications?|app development|ios|android|full[- ]?stack|software engineers?|developers?)\b/i },
  // Specific landing pages (2026-12-07): amzur.com/vb6-applications-modernization-lp, /lp/oracle-forms-modernization.
  { name: 'Oracle Forms Modernization', group: 'Software Solutions', lob: 'Legacy Modernization', pattern: /\boracle\s+forms\b/i },
  { name: 'VB6 Application Modernization', group: 'Software Solutions', lob: 'Legacy Modernization', pattern: /\b(vb6|vb 6(\.0)?|visual basic 6(\.0)?)\b/i },
  { name: 'Legacy Application Modernization', group: 'Software Solutions', lob: 'Legacy Modernization', pattern: /\b(legacy|moderni[sz]\w*|mainframe|cobol|vb6|visual basic|re-?platform\w*|rewrite|system replacement|as\/?400|iseries|powerbuilder|oracle forms|foxpro|classic asp|silverlight|angularjs|\.net framework|java ee|j2ee|client[- ]server|monolith\w*)\b/i },
  // Cloud
  { name: 'Managed Testing Services', group: 'Managed IT Services', lob: 'Cloud', pattern: /\b(qa|quality assurance|software testing|test automation|testing services|managed testing|sdet|automation testing|load testing|performance testing|stress testing|peak (season|traffic) (readiness|testing)|accessibility (testing|audit)|wcag|mobile (app )?testing|api testing|regression testing|test data management)\b/i },
  { name: 'Managed Application Services', group: 'Managed IT Services', lob: 'Cloud', pattern: /\b(application (support|maintenance|management services|monitoring)|managed application services?|app support)\b/i },
  { name: 'Managed Infrastructure Services', group: 'Managed IT Services', lob: 'Cloud', pattern: /\b(managed (it|infrastructure|services?|service provider)|msps?|service desk|help ?desk|it support|24 ?[x/] ?7|monitoring|noc|infrastructure management|disaster recovery|business continuity|patch(ing)? management|it asset management|capacity planning)\b/i },
  { name: 'Cloud Migration', group: 'Cloud', lob: 'Cloud', pattern: /\b(cloud migration|migrat\w+ (to|into|onto) (the )?(cloud|aws|azure|gcp|google cloud)|lift[- ]and[- ]shift|data cent(er|re) (exit|migration)|(azure|gcp|google cloud) to aws|aws to (azure|gcp)|data cent(er|re) (consolidation|closure)|colo(cation)? exit|re-?host\w*|saas version of (our|the|its)|on[- ]prem\w* (product|software|application) to (the )?cloud|convert\w* .{0,30}\bto (a )?saas)\b/i },
  { name: 'AWS Services', group: 'Cloud', lob: 'Cloud', pattern: /\b(aws|amazon web services|eks|well[- ]architected|cloud (cost|costs|spend|bill)|finops|rightsiz\w*|reserved instances|savings plans?)\b/i },
  { name: 'Cloud-native Development', group: 'Cloud', lob: 'Cloud', pattern: /\b(cloud[- ]native|serverless|kubernetes|microservices|containeri[sz]\w*|azure|gcp|google cloud)\b/i },
  // AI / ML
  { name: 'Computer Vision', group: 'AI / ML', lob: 'AI', pattern: /\b(computer vision|image recognition|object detection|video analytics|ocr|visual inspection|defect detection|quality inspection|(food|product) grading|content moderation|image (classification|analysis)|video monitoring)\b/i },
  { name: 'Machine Learning & Deep Learning', group: 'AI / ML', lob: 'AI', pattern: /\b(machine learning|deep learning|ml (engineer|model|platform|ops)|mlops|neural networks?|predictive model\w*|fraud detection|anomaly detection|demand forecasting|load forecasting|recommendation (engine|system)s?|predictive maintenance|churn prediction|risk (model\w*|scoring)|customer segmentation)\b/i },
  { name: 'AI Workflow Automation', group: 'AI / ML', lob: 'AI', pattern: /\b(ai (workflow|automation|agents?)|agentic|automat\w+ .{0,40}\b(with|using) ai|ai[- ]powered automation|chatbots?|copilots?|llm (app|integration)|document (intelligence|processing|extraction)|intelligent document processing|natural language processing|nlp|technician (dispatch|assignment|scheduling)|claims automation|automat\w+ (the )?claims)\b/i },
  { name: 'AI Strategy and Consulting', group: 'AI / ML', lob: 'AI', pattern: /\b(ai (strategy|consult\w*|roadmap|readiness|adoption|workshop)|use cases?|where (to|can we) (use|apply) ai|ai (governance|policy|data strategy|roi)|data (readiness|quality) for ai|ai data quality)\b/i },
  // NetSuite ERP Solutions
  { name: 'InvoiceSyncPortal', group: 'ERP', lob: 'ERP', pattern: /\b(invoicesyncportal|(coupa|ariba|jaggaer|vroozi) (supplier|invoic\w*|portal)|(supplier|procurement|customer) portal invoic\w*|invoic\w* (to|into|through|via) (customer |procurement |supplier )?portals?|portal invoice (uploads?|submissions?))\b/i },
  { name: 'SuiteApp Development', group: 'NetSuite ERP Solutions', lob: 'ERP', pattern: /\b(suiteapps?|suitecloud|suitescript)\b/i },
  { name: 'NetSuite Data Migration', group: 'NetSuite ERP Solutions', lob: 'ERP', pattern: /\b(data migration|migrat\w+ (our |the |all )?(data |records |history )?(from|off) (quickbooks|tally|zoho|sage|xero|spreadsheets|excel)|(data|records) from (quickbooks|tally|zoho|sage|xero)|mov(e|ing) (from|off) (quickbooks|tally|zoho|sage)|sage (50|100|200|300|intacct|x3)|(from|off) (sap|dynamics gp|great plains|dynamics nav|peachtree|ms access|access database|custom database))\b/i },
  { name: 'NetSuite Integration', group: 'NetSuite ERP Solutions', lob: 'ERP', pattern: /\b(integrat\w+|connectors?|apis?|etims|kra|m-pesa|3pl|edi|woocommerce|amazon (fba|fbm|seller central|settlement)|point[- ]of[- ]sale|pos (system|connector|integration)|cpq|configure[- ]price[- ]quote|oscu|vscu)\b/i },
  { name: 'NetSuite Customization', group: 'NetSuite ERP Solutions', lob: 'ERP', pattern: /\b(customi[sz]\w+|workflows?|approval (matrix|routing|workflow)|custom (reports?|fields?|forms?)|saved searches|upgrade[- ]safe|brittle scripts|advanced pdf|pdf (templates?|automation)|shipment tracking)\b/i },
  { name: 'NetSuite Support Services', group: 'NetSuite ERP Solutions', lob: 'ERP', pattern: /\b(netsuite (support|admin\w*|optimi[sz]\w+|health check)|ongoing support|support (partner|services)|netsuite (managed services|administration services|post[- ]go[- ]live|hypercare)|take over (our )?(netsuite )?support|(change|switch|replace) (our )?netsuite (partner|support)|netsuite admin (left|leaving|quit))\b/i },
  { name: 'ERP Advisory & Consulting', group: 'ERP', lob: 'ERP', pattern: /\b(erp (health ?check|assessment|audit|roadmap|strategy|advisory)|(on[- ]prem\w*|legacy) erp to (the )?cloud|erp cloud migration|sox (compliance|controls))\b/i },
  { name: 'Oracle NetSuite Implementation', group: 'NetSuite ERP Solutions', lob: 'ERP', pattern: /\b(implement\w*|new erp|erp (system|software|selection)|select\w* an erp|go[- ]live|outgrow\w*|replac\w+ (quickbooks|tally|zoho|our)|still (using|in|on|running on) spreadsheets|multi[- ](entity|subsidiary)|new (legal )?entit(y|ies)|oneworld)\b/i },
  { name: 'F&A Process Optimization', group: 'ERP', lob: 'ERP', pattern: /\b(month[- ]end close|financial close|close (process|cycle)|reconciliations?|f&a|finance (and|&) accounting (process|operations)|ap automation|accounts payable automation|revenue recognition|cash flow forecasting)\b/i },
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
  // NetSuite hiring signals: the service the job title maps to (lib/netsuiteHiring.js).
  const hiring = lead && lead.signals && lead.signals.netsuiteHiring;
  const mapped = hiring && WEBSITE_SERVICES.find((service) => service.name === hiring.service);
  if (mapped) return { name: mapped.name, group: mapped.group };
  const text = needText(lead);
  if (!text) return null;
  const found = WEBSITE_SERVICES.find((service) => service.lob === (lead && lead.lob) && service.pattern.test(text));
  return found ? { name: found.name, group: found.group } : null;
}

// Secondary services (decided 2026-12-03): other amzur.com services the same
// need also calls for ("rebuild our old order system and connect it to
// NetSuite": Legacy Application Modernization, also NetSuite Integration).
// Not for job postings or hiring leads (NetSuite and IT hiring stay apart),
// never the catch-all services, and a service from another line only when the
// text names that line's own subject, so a passing "integration" or
// "monitoring" doesn't add NetSuite or managed services.
const CATCH_ALL = new Set(['Application Development', 'NetSuite Consulting']);
const LINE_CONTEXT = {
  ERP: /\b(netsuite|erp|suite(script|app|cloud)|quickbooks|sage|tally|xero|accounting system|finance system)\b/i,
  Cloud: /\b(cloud|aws|azure|gcp|google cloud|managed (it|services?|infrastructure)|msp|help ?desk|service desk|qa|quality assurance|software testing|test automation)\b/i,
  AI: /\b(ai|artificial intelligence|machine learning|ml|llms?|gen ?ai|generative|computer vision|chatbots?|agentic)\b/i,
  'Legacy Modernization': /\b(legacy|mainframe|cobol|vb6|visual basic|as\/?400|iseries|monolith\w*|outdated|end[- ]of[- ](life|support)|old (system|application|platform)|rewrite|re-?architect\w*)\b/i,
  'Application Development': /\b(mvp|minimum viable product|software|app|application|portal|platform|product)\b/i,
};
const HIRING_LINES = new Set(['Staffing', 'Extended', 'Offshore']);
const MAX_SECONDARY = 2;

// Hiring leads at a company with no IT team of its own (decided 2026-12-04):
// besides Extended Team, the service the role points to (most
// specific first; managed IT when nothing else fits). Not for IT Staffing
// (2026-12-09): it is pitched on its own.
const ROLE_SERVICES = [
  ['NetSuite Support Services', /\b(netsuite|erp)\b/i],
  ['Managed Testing Services', /\b(qa|quality assurance|test(ers?|ing)?|sdet)\b/i],
  ['Managed Application Services', /\b(application support|app support|production support)\b/i],
  ['Machine Learning & Deep Learning', /\b(machine learning|ml engineer|data scien\w+|ai engineer)\b/i],
  ['Managed Infrastructure Services', /\b(help ?desk|service desk|it support|desktop support|support technician|it technician|it (specialist|generalist|administrator|manager|coordinator|director)|sys(tems?)? ?admin\w*|network|infrastructure|devops|cloud|aws|azure|security)\b/i],
  ['Custom Software Development', /\b(developers?|programmers?|software|full[- ]?stack|front[- ]?end|back[- ]?end|web|mobile|ios|android|\.net|java|python|react)\b/i],
];
const FALLBACK_ROLE_SERVICE = 'Managed Infrastructure Services';

function noItTeamServices(lead) {
  const text = needText(lead);
  const name = (ROLE_SERVICES.find(([, pattern]) => pattern.test(text)) || [FALLBACK_ROLE_SERVICE])[0];
  const service = WEBSITE_SERVICES.find((candidate) => candidate.name === name);
  return [{ name: service.name, group: service.group }];
}

/**
 * Other services the need calls for, besides its main one.
 * @returns {{ name: string, group: string }[]}
 */
function secondaryServicesOf(lead) {
  const s = (lead && lead.signals) || {};
  const req = s.requirement || {};
  // IT Staffing pitches contract developers only: no secondary service (user,
  // 2026-12-09: "For IT staffing roles dont suggest secondary service").
  if (lead && lead.lob === 'Staffing') return [];
  if (lead && HIRING_LINES.has(lead.lob)) return noItTeamReason(lead) ? noItTeamServices(lead) : [];
  if (!lead || !lead.lob) return [];
  if (req.kind === 'job' || /greenhouse\.io|lever\.co|ashbyhq\.com|\/\/jobs\./i.test(s.tavilyUrl || '') || s.netsuiteHiring) return [];
  const text = needText(lead);
  if (!text) return [];
  const primary = websiteServiceOf(lead);
  const found = [];
  for (const service of WEBSITE_SERVICES) {
    if (found.length >= MAX_SECONDARY) break;
    if (CATCH_ALL.has(service.name) || (primary && primary.name === service.name)) continue;
    if (service.lob !== lead.lob && !(LINE_CONTEXT[service.lob] && LINE_CONTEXT[service.lob].test(text))) continue;
    if (service.pattern.test(text) && !found.some((f) => f.name === service.name)) found.push({ name: service.name, group: service.group });
  }
  return found;
}

module.exports = { WEBSITE_SERVICES, websiteServiceOf, secondaryServicesOf };
