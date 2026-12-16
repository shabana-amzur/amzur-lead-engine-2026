// Builds a lead-specific "Amzur fit & approach" brief from what the source
// actually says (requirement text, technologies, industry, region, size,
// signal type, vendor status), so two leads in the same service line get
// different, evidence-backed recommendations.
//
// AMZUR_CAPABILITIES describes what Amzur offers for each theme. Keep it in
// line with Amzur's real offerings; it is the only place the brief makes
// claims about Amzur.
import { lobLabel } from '@/lib/lobs';
import { isPriorityIndustry } from '@/lib/industries';
import { isInboundLead, isLinkedInLead } from '@/lib/sources';

// ---------------------------------------------------------------- themes ----

type Theme = {
  id: string;
  label: string; // what they need, in their terms
  short?: string; // the same, for use mid-sentence
  pattern: RegExp;
  capability: string; // how Amzur covers it
  service: string;
  question: string; // a discovery question for this theme
};

const AMZUR_CAPABILITIES: Theme[] = [
  {
    id: 'netsuite',
    short: 'NetSuite',
    label: 'NetSuite',
    pattern: /\b(netsuite|suitescript|suiteflow|suitetalk|suitecommerce)\b/i,
    capability: 'NetSuite implementation, SuiteScript / workflow customization, integrations and ongoing managed administration.',
    service: 'NetSuite & ERP Services',
    question: 'Which NetSuite modules are live today, and what is sitting in the customization / integration backlog?',
  },
  {
    id: 'erp',
    short: 'ERP',
    label: 'ERP platform',
    pattern: /\b(erp|sap|s\/4 ?hana|oracle (fusion|ebs|e-business|financials|cloud erp)|dynamics 365|business central|workday|financial system|accounting system|sage (50|100|200|300|intacct|x3)|month[- ]end close|financial close|procure[- ]to[- ]pay|order[- ]to[- ]cash|(coupa|ariba|jaggaer) (supplier|invoic\w*))\b/i,
    capability: 'ERP selection support, implementation, data migration, integrations and post-go-live support.',
    service: 'NetSuite & ERP Services',
    question: 'Is this a replacement of an existing ERP, a first implementation, or an extension of a live system?',
  },
  {
    id: 'crm',
    short: 'CRM',
    label: 'CRM',
    pattern: /\b(crm|salesforce|hubspot|customer relationship)\b/i,
    capability: 'CRM implementation and integration with ERP, billing and customer-facing apps.',
    service: 'Application Development',
    question: 'Which systems does the CRM need to stay in sync with (ERP, billing, marketing, support)?',
  },
  {
    id: 'cloud',
    short: 'cloud infrastructure',
    label: 'Cloud infrastructure / migration',
    pattern: /\b(aws|azure|gcp|google cloud|cloud (migration|infrastructure|platform|services|native|engineer)|landing zone|data cent(er|re)|hosting|lift and shift|re-?platform)\b/i,
    capability: 'Cloud & Managed Services: cloud readiness, migration (rehost / re-platform / refactor) and landing zones, then managed infrastructure for on-prem and AWS / Azure environments (24x7 monitoring, optimization, FinOps). Message: reliability, security, predictable service agreements, focus on your core business.',
    service: 'Cloud & Managed Services',
    question: 'Which workloads are in scope first, and what is driving the timeline (data-centre exit, cost, scale)?',
  },
  {
    id: 'devops',
    short: 'DevOps',
    label: 'DevOps / platform engineering',
    pattern: /\b(devops|sre|site reliability|kubernetes|k8s|terraform|ansible|ci\/cd|pipelines?|infrastructure as code|observability|platform engineer\w*|docker|helm)\b/i,
    capability: 'Platform engineering pods: CI/CD, infrastructure as code, Kubernetes, observability and on-call support.',
    service: 'Solution Engineering',
    question: 'Where does delivery slow down today: environments, releases, reliability or cloud cost?',
  },
  {
    id: 'data',
    short: 'data engineering',
    label: 'Data engineering / analytics',
    pattern: /\b(data (pipeline|platform|warehouse|lake|engineer\w*|analytics|integration|migration|model\w*)|etl|elt|snowflake|databricks|bigquery|redshift|power bi|tableau|business intelligence|analytics|reporting)\b/i,
    capability: 'Data engineering: pipelines, warehouse / lakehouse build-out, reporting and BI dashboards.',
    service: 'Solution Engineering',
    question: 'What decisions are blocked by data today, and where does that data live?',
  },
  {
    id: 'ai',
    short: 'AI/ML',
    label: 'AI implementation, integration, automation & support',
    pattern: /\b(ai|artificial intelligence|machine learning|ml|llms?|gen ?ai|generative|agentic|ai agents?|nlp|computer vision|asr|conversational|defect detection|quality inspection|fraud detection|anomaly detection|demand forecasting|load forecasting|predictive maintenance|document (intelligence|processing|extraction)|ocr)\b/i,
    capability: 'AI Services: AI implementation and integration into existing systems, AI automation and agents, LLM and ML solutions in production, and ongoing AI support.',
    service: 'AI Services',
    question: 'Which use case has a clear owner and measurable outcome, and what data can it use?',
  },
  {
    id: 'realtime',
    short: 'real-time distributed systems',
    label: 'Distributed / real-time systems',
    pattern: /\b(distributed systems?|grpc|streaming|real-?time|latency|low-latency|event-driven|kafka|microservices?|high availability|scal(e|ing) (our|the) infrastructure)\b/i,
    capability: 'Senior backend engineers experienced in microservices, event streaming and latency-sensitive systems.',
    service: 'Application Development',
    question: 'Which services are on the critical path, and what are the latency / uptime targets?',
  },
  {
    id: 'apps',
    short: 'software development',
    label: 'Software / application development',
    pattern: /\b(software (development|engineer\w*)|application development|full[- ]?stack|front[- ]?end|back[- ]?end|web (app|application|portal)|portal|react|angular|node\.?js|typescript|java\b|\.net|c#|python|apis?\b|saas product|new product)\b/i,
    capability: 'Dedicated product engineering squads (full-stack, API, QA) that ship alongside the in-house team.',
    service: 'Application Development',
    question: 'What is on the roadmap for the next two quarters that the current team can’t staff?',
  },
  {
    id: 'mobile',
    short: 'mobile apps',
    label: 'Mobile apps',
    pattern: /\b(mobile (app|application|engineer\w*|development)|ios|android|react native|flutter|swift|kotlin)\b/i,
    capability: 'Native and cross-platform mobile development, from design through app-store release and support.',
    service: 'Application Development',
    question: 'Is this a new app or an existing one, and which platforms and integrations are required?',
  },
  {
    id: 'legacy',
    short: 'legacy modernization',
    label: 'Legacy modernization',
    pattern: /\b(legacy|mainframe|cobol|as\/?400|rpg|vb6|visual basic|vb\.net|ruby on rails|oracle forms|on-?prem(ise)? monolith|modernis\w*|moderniz\w*|system replacement|replace (its|their|the) (system|platform)|core (system|platform|banking)|end[- ]of[- ]life|technical debt|iseries|powerbuilder|foxpro|classic asp|silverlight|angularjs|\.net framework|java ee|j2ee|client[- ]server|jda)\b/i,
    capability: 'Legacy modernization: assessment, API enablement, re-platforming and phased migration of VB6, Ruby on Rails, Oracle Forms or on-prem monoliths to modern, cloud-based architecture, keeping the business running. Message: tailored software, faster time-to-market, modernized legacy systems.',
    service: 'Legacy Modernization',
    question: 'Which legacy systems carry the most risk (skills, support end dates, cost), and what must stay running during the move?',
  },
  {
    id: 'automation',
    short: 'process automation',
    label: 'Process / workflow automation',
    pattern: /\b(rpa|uipath|automation anywhere|blue prism|power automate|process automation|workflow automation|automat(e|ion) (of|the|their|our|manual)|intelligent automation|scada|plc|pump automation)\b/i,
    capability: 'Process discovery, RPA / workflow builds and AI-assisted automation, measured process by process.',
    service: 'Process Automation',
    question: 'Which processes are most manual today, and how are volumes and error rates measured?',
  },
  {
    id: 'integration',
    short: 'systems integration',
    label: 'Systems integration',
    pattern: /\b(integrat\w+|middleware|systems? integrator|interoperab\w+|hl7|fhir|edi|third-party (platforms?|systems?)|connectors?)\b/i,
    capability: 'Integration engineering across ERP, CRM, contact-centre and line-of-business systems (APIs, middleware, EDI / HL7 / FHIR).',
    service: 'Solution Engineering',
    question: 'Which systems need to talk to each other, and which integrations break most often?',
  },
  {
    id: 'managed',
    short: 'managed IT support',
    label: 'Managed IT services / service desk',
    pattern: /\b(managed services?|service desk|help ?desk|it support|it operations|itsm|servicenow|application support|l1|l2|l3|application maintenance|managed application services?|load testing|performance testing|accessibility (testing|audit)|wcag|disaster recovery|business continuity|noc)\b/i,
    capability: 'Managed Services: managed application support for business-critical apps, managed infrastructure and managed testing (release test coverage), with defined SLAs and predictable service agreements, run from Amzur delivery teams.',
    service: 'Cloud & Managed Services',
    question: 'What are the current SLAs, ticket volumes and support hours required?',
  },
  {
    id: 'extended',
    short: 'extended teams',
    label: 'Extended team',
    pattern: /\b(dedicated (team|developers|engineers|pod)|extended team|team augmentation|extension of (our|the|your) (in-house )?team|\d+ open it roles)\b/i,
    capability: 'Extended Teams: a dedicated pod that works on your project as part of your team (on-site, remote or hybrid), using your tools and workflows, scaling up or down as needed, with one accountable delivery lead. Fits lean IT teams hiring several roles at once and roles open for a long time.',
    service: 'Extended Team',
    question: 'Which open roles or projects would a dedicated pod take on first, and should the team work on-site, remotely or hybrid?',
  },
  {
    id: 'offshore',
    short: 'offshore teams',
    label: 'Offshore extended team',
    pattern: /\b(offshore|nearshore|global capability cent(er|re)|gcc|team in india|offshore development cent(er|re)|odc)\b/i,
    capability: 'Offshore Extended Teams: a dedicated team in Amzur\'s offshore delivery centre that works as an extension of your team, with time-zone overlap, access to hard-to-find skills (legacy VB, Ruby on Rails, Oracle Forms, AI) and lower cost, without setting up your own offshore office.',
    service: 'Offshore Extended Team',
    question: 'How many hours of time-zone overlap does the team need, and which work would move offshore first?',
  },
  {
    id: 'staffing',
    short: 'IT staffing',
    label: 'IT staffing (contract / contract-to-hire)',
    pattern: /\b(contract(-to-hire)? (role|position|developers?|engineers?|resources)|\(contract\)|contractors?|c2h|it staffing|staff augmentation|staffing (partner|vendor|agency)|temporary (it )?staff)\b/i,
    capability: 'IT Staffing (USA): vetted Salesforce, ServiceNow and Microsoft Fabric professionals (developers, admins, data engineers, architects, consultants, BAs) and other technical contractors on Amzur’s stack (Java, .NET, Python, React, Next.js, Node.js, mobile, AI / LLM / RAG, data, QA / Playwright test automation, DevOps, AWS / Azure / Kubernetes, PostgreSQL / MongoDB, BA / PM) for contract or contract-to-hire roles, submitted quickly against the open requirement. Say which of their open roles Amzur can fill, why Amzur (speed, pre-vetted candidates, one accountable partner) and why now (the role is open today).',
    service: 'IT Staffing',
    question: 'Which open roles can Amzur fill first, how many people, and is it contract or contract-to-hire?',
  },
];

// Cybersecurity was removed (2026-12-03): Amzur no longer offers it.

// Hiring leads: the service supplies people, not a project.
const HIRING_LOBS = new Set(['Staffing', 'Extended', 'Offshore']);
// NetSuite / ERP themes belong to the ERP line only: a NetSuite job is an ERP
// lead, and other IT jobs never get NetSuite rows (decided 2026-12-03).
const ERP_THEMES = new Set(['netsuite', 'erp']);
const ERP_JOB_THEMES = new Set(['netsuite', 'erp', 'integration']);
const HIRING_CAPABILITY: Record<string, (skill: string) => string> = {
  Staffing: (skill) => `IT Staffing: vetted professionals with ${skill} experience, submitted against this role (contract or contract-to-hire).`,
  Extended: (skill) => `Extended Team: a dedicated pod with ${skill} skills that works as part of their team, scaling up or down as needed.`,
  Offshore: (skill) => `Offshore Extended Team: a dedicated ${skill} team in Amzur's offshore delivery centre with time-zone overlap.`,
};

// ---------------------------------------------------------------- context ---

const INDUSTRY_NOTES: Record<string, { angle: string; watch: string }> = {
  Healthcare: {
    angle: 'Healthcare buyers weigh patient-data handling and clinical integrations above speed. Lead with HIPAA-aware delivery and EHR / HL7 / FHIR integration experience.',
    watch: 'Expect security and compliance questionnaires (HIPAA, BAAs) before any engagement.',
  },
  'Pharma & Life Sciences': {
    angle: 'Pharma and biotech buyers live under GxP and FDA / EMA scrutiny. Lead with validated delivery (21 CFR Part 11, CSV / CSA), audit-ready documentation, and experience with clinical, quality and regulatory data.',
    watch: 'Expect computer-system validation, quality-agreement and data-integrity (ALCOA+) questions; quality and regulatory teams sign off, not only IT.',
  },
  'Medical Devices & Diagnostics': {
    angle: 'MedTech and diagnostics buyers care about design controls, traceability and device / lab data. Frame the work around ISO 13485 / FDA QMSR-ready processes, UDI traceability and connected-device or LIS integrations.',
    watch: 'Changes that touch a regulated product or QMS need validation and change control, which lengthens timelines.',
  },
  Energy: {
    angle: 'Energy and utility buyers care about uptime, field operations and OT / IT boundaries. Frame the work around reliability and asset data.',
    watch: 'Regulated utilities often buy through formal procurement and approved-vendor lists.',
  },
  Insurance: {
    angle: 'Insurance buyers (carriers, MGAs, brokers, insurtechs) care about policy administration, claims and underwriting systems (often Guidewire or Duck Creek), data security and compliance. Lead with claims / process automation, legacy modernization and SOC 2-aware delivery.',
    watch: 'Expect vendor-risk and security reviews (SOC 2, data residency); regulatory change and renewal seasons drive timing.',
  },
  'Financial Services': {
    angle: 'Financial-services buyers (banks, credit unions, lenders, payments and wealth / fintech companies) prioritise risk, auditability and data security. Lead with core-system integration, legacy modernization, data platforms and automation of manual back-office work, delivered with access management and audit trails.',
    watch: 'Vendor risk assessments (SOC 2, data residency) are usually required.',
  },
  Manufacturing: {
    angle: 'Manufacturers (food & beverage, chemicals, packaging, metals, machinery, electronics, automotive and other plants) respond to plant-floor and supply-chain outcomes: inventory accuracy, production visibility, lot traceability and quality. Lead with ERP / MES and ERP-to-shop-floor integration that makes audits, recalls and month-end fast.',
    watch: 'Plant shutdown windows, fiscal-year budgets, seasonal peaks and quality / food-safety audits drive timing; involve operations and quality, not only IT.',
  },
  'Distribution & Wholesale': {
    angle: 'Distributors and wholesalers live on inventory accuracy, unit-of-measure conversions (cartons, kilos, pieces), pick-pack-ship speed, route / van-sales reconciliation and multi-branch or multi-country stock. Lead with NetSuite inventory, WMS (bins, barcode scanning, cycle counts) and finance automation.',
    watch: 'Margins are thin, so expect price sensitivity: show quick wins (stock visibility, fewer manual pick lists) and a phased rollout. Peak seasons and stock takes drive timing.',
  },
  'Retail & Consumer': {
    angle: 'Retail buyers think in seasons and customer experience. Tie the work to peak-season readiness and omnichannel data.',
    watch: 'Change freezes around peak trading periods can delay starts.',
  },
  Technology: {
    angle: 'Technology companies buy engineering capacity and speed. Lead with senior engineers who can join their stack and rituals quickly.',
    watch: 'They will compare you with hiring directly: be clear on ramp-up time and seniority.',
  },
};

const REGION_NOTES: Record<string, string> = {
  USA: 'US buyer: offer US-hours coverage with India-based delivery for cost efficiency.',
  Canada: 'Canadian buyer: same time zones as US clients, so offer the same North American-hours coverage with India-based delivery. Quote in CAD if asked, and expect questions on data residency in Canada.',
  UAE: 'UAE buyer: India delivery is only 1.5 hours ahead, so the team can work a nearly full shared day.',
  Europe: 'European buyer: India time gives a good working-day overlap. Address GDPR and data residency up front.',
  Africa: 'African buyer (South Africa, Nigeria, Kenya, Egypt; Morocco, Ghana, Mauritius, Cote d\'Ivoire): India is 1.5–3.5 hours ahead, so most of the working day overlaps. Lead with NetSuite / ERP experience and local tax and currency compliance (e.g. KRA eTIMS in Kenya, SARS VAT in South Africa).',
  Kenya: 'Kenyan buyer: India is only 2.5 hours ahead of Nairobi, so most of the working day overlaps. Lead with NetSuite / ERP experience and local-currency (KES) and KRA eTIMS tax compliance.',
  India: 'India-based buyer: teams can be on-site and meet in person, which helps for public-sector and enterprise buyers.',
};

// ---------------------------------------------------------------- helpers ---

const clean = (text: string) => (text || '').replace(/\s+/g, ' ').trim();

// Sentences / bullets from the source, used as evidence, with a weight:
// the headline says most about the need, role bullets next, snippets least.
function weightedEvidence(lead: any): { text: string; weight: number }[] {
  const s = lead.signals || {};
  const req = s.requirement || {};
  const head = [req.headline, s.sourceTitle].filter(Boolean).map((text: string) => ({ text: clean(text), weight: 3 }));
  const bullets = (req.sections || []).flatMap((section: any) => section.bullets || []).map((text: string) => ({ text: clean(text), weight: 2 }));
  const rest = evidenceSnippets(lead).slice(head.length + bullets.length).map((text) => ({ text, weight: 1 }));
  return [...head, ...bullets, ...rest];
}

function evidenceSnippets(lead: any): string[] {
  const s = lead.signals || {};
  const req = s.requirement || {};
  const bullets: string[] = (req.sections || []).flatMap((section: any) => section.bullets || []);
  const sentences = clean([req.summary, s.searchContext].filter(Boolean).join(' '))
    .split(/(?<=[.!?])\s+|\s+\.\.\.\s*|…/)
    .map((part: string) => part.trim())
    .filter((part: string) => part.length > 25);
  return [req.headline, s.sourceTitle, ...bullets, ...sentences].filter(Boolean).map(clean);
}

const clip = (text: string, max = 180) => (text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, '')}…` : text);

// ------------------------------------------------- personalising messages ----
// (user, 2026-12-09: "make approach section engagement plan messages very
// personalised", after Tony Grillo's message read "NetSuite & ERP Services for
// Tony Grillo" and quoted his post cut off mid-sentence.)

// "Looking for recommendations for", "We're seeking", "Need help with" ...
const LEAD_IN =
  /^(hi( all| everyone| folks| network)?[,!.]?\s*)?((i'?m|i am|we'?re|we are|currently|anyone)\s+)?(looking for|seeking|searching for|in search of|need(ing)?|hoping to find|trying to find|recommend)\s+((some |any )?(recommendations?|suggestions?|advice|referrals?|help)\s+(for|on|about|with)\s+)?/i;
const TRAILING_WORD = /\s+(to|for|and|or|the|a|an|of|with|that|which|used|in|on|by|from|at|as|its|their|our|is|are|would|will)$/i;
// Words a phrase can start with that read lower-case mid-sentence.
const COMMON_START = /^(A|An|The|Some|Any|Help|Support|Someone|Somebody|Partner|Partners|Developers?|Team|Teams|Software|Tool|Tools|System|Systems|Platform|Solution|Solutions|Ways?)\b/;

/**
 * A need as a short phrase for the middle of a sentence, in the person's own
 * words: first sentence, lead-in removed, cut at a whole word, no ellipsis.
 * "Looking for recommendations for a software that would manage inventory for
 * maintenance equipment and components used to support the equipment." ->
 * "a software that would manage inventory for maintenance equipment and components"
 */
export function needPhrase(text: string, max = 90): string {
  let body = clean(text).replace(/^(hi|hello|hey)( all| everyone| folks| network| linkedin)?\s*[,!.]+\s*/i, '');
  // "LinkedIn family - Looking for Recommendations for ...": start at the ask.
  const ask = body.search(/\b(looking for|seeking|searching for|in search of)\b/i);
  if (ask > 0 && ask <= 40) body = body.slice(ask);
  let phrase = body.split(/(?<=[.!?])\s+/)[0].replace(/[.!?:;]+$/, '').replace(LEAD_IN, '');
  // A Title Case headline reads lower-case mid-sentence; acronyms (EMR, ERP) stay.
  const words = phrase.split(' ');
  const capitalised = words.filter((word) => word.length > 3 && /^[A-Z][a-z]/.test(word)).length;
  if (capitalised >= 2 && capitalised >= words.filter((word) => word.length > 3).length * 0.6) {
    phrase = words.map((word) => (/^[A-Z][a-z]+$/.test(word) && !/^(NetSuite|Oracle|Salesforce|Microsoft|Google|Amazon|Azure|Shopify)$/.test(word) ? word.toLowerCase() : word)).join(' ');
  }
  if (phrase.length > max) {
    phrase = phrase.slice(0, max).replace(/\s+\S*$/, '').replace(/[,;:–-]+$/, '');
    while (TRAILING_WORD.test(phrase)) phrase = phrase.replace(TRAILING_WORD, '');
  }
  return COMMON_START.test(phrase) ? phrase[0].toLowerCase() + phrase.slice(1) : phrase;
}

// The business system they say they run ("We use Oracle as our ERP system").
const CURRENT_SYSTEM =
  /\b(?:we (?:use|run|are on|have|currently use)|our (?:current|existing) (?:erp|system)(?: is)?|currently (?:on|using|running)|running on|we'?re on)\b[^.]{0,30}?\b(Oracle(?: Fusion| E-Business Suite| EBS| Cloud ERP| JD Edwards)?|JD Edwards|SAP(?: Business One| S\/4HANA| ECC| B1)?|Microsoft Dynamics(?: 365| GP| NAV| AX)?|Dynamics 365|Business Central|Sage(?: Intacct| 100| 300| X3| 50)?|QuickBooks(?: Online| Enterprise| Desktop)?|Epicor|Infor|Acumatica|NetSuite|Xero|Odoo|Workday|Salesforce)\b/i;

export function currentSystem(text: string): string | null {
  return clean(text).match(CURRENT_SYSTEM)?.[1] || null;
}

// What they listed it must do ("would allow for creating purchase orders,
// establish order and usage history, barcoding functionality, etc.").
const MUST_HAVES = /\b(?:allows? for|should (?:allow for|have|support|include|handle)|must (?:have|support|include|handle)|needs? to (?:support|have|handle|include)|including|such as|with features like)\s+(.+?)(?:,?\s*(?:etc|and so on|and more)\.?)?\s*[.!]?$/i;

export function mustHaves(lines: string[]): string | null {
  for (const line of lines) {
    const found = clean(line).match(MUST_HAVES)?.[1];
    if (found && found.length >= 8) return clip(found.replace(/[.;:]+$/, ''), 140).replace(/…$/, '');
  }
  return null;
}

// Amzur's service lines as words for the middle of a sentence.
const SERVICE_WORDS: Record<string, string> = {
  'Application Development': 'application development',
  'Cloud & Managed Services': 'cloud and managed services',
  'NetSuite & ERP Services': 'NetSuite and ERP work',
  'AI Services': 'AI and machine learning',
  'Legacy Modernization': 'modernizing legacy systems',
  'Process Automation': 'process automation',
  'Solution Engineering': 'data and solution engineering',
  'IT Staffing': 'IT staffing',
  'Extended Team': 'extended engineering teams',
  'Offshore Extended Team': 'offshore engineering teams',
};
export const serviceWords = (service: string) => SERVICE_WORDS[service] || service;
// The same, in the formal register used for new C-level leaders ("NetSuite and ERP initiatives").
const formalServiceWords = (service: string) => serviceWords(service).replace(/ work$/, ' initiatives');

// "BitGo Appoints Lee Hansen as Chief Financial Officer" -> "Lee Hansen".
export function appointee(headline: string): string | null {
  // Verbs and descriptors lower-case, so only names stay capitalised ("Appoints FIS Veteran Randy Guy as").
  const text = clean(headline).replace(
    /\b(appoints|names|hires|taps|welcomes|promotes|elevates|announces|joins|named|appointed|veteran|executive|former|industry|new)\b/gi,
    (word) => word.toLowerCase()
  );
  // A run of capitalised words, accents included ("Björn Källén", "Erik R. Watson").
  const W = "\\p{Lu}[\\p{L}.'’-]*";
  const run = `(${W}(?:\\s+${W}){1,5}?)`;
  const verb = '(?:appoints|names|hires|taps|welcomes|promotes|elevates)';
  const role = '(?:[Cc]hief|C[A-Z]{1,3}O\\b|[Pp]resident)';
  const patterns = [
    // "Wallbox appoints Javier Pujol as New Chief Financial Officer", "appoints Claus Österbauer to ..."
    new RegExp(`\\b${verb}\\s+${run}\\s+(?:as|to)\\b`, 'u'),
    // "Rent the Runway appoints Chris Teufel Chief Technology Officer"
    new RegExp(`\\b${verb}\\s+${run}\\s+${role}`, 'u'),
    // "Jane Smith joins Acme as CIO", "Gabriel Dalmau has been appointed as CFO"
    new RegExp(`^${run}\\s+(?:joins|named|appointed|has been appointed|is appointed|to lead|takes the helm)\\b`, 'u'),
    // The name right before "as Chief ...": "... Gilead Sciences executive Robert Mecca as Chief Financial Officer"
    new RegExp(`${run}\\s+as\\s+(?:its\\s+|the\\s+|new\\s+)*${role}`, 'u'),
  ];
  for (const [i, pattern] of patterns.entries()) {
    if (i === 3 && !new RegExp(`\\b${verb}\\b`).test(text)) break;
    const match = text.match(pattern);
    if (!match) continue;
    let words = match[1].split(/\s+/).filter((w) => !/^(Mr|Ms|Mrs|Dr|Prof)\.?$/.test(w));
    // A company or old title before the name ("FIS", "Dave & Buster's CIO").
    while (words.length > 2 && /^[\p{Lu}\d&]+$/u.test(words[0])) words.shift();
    if (words.length > 3) words = words.slice(-2);
    if (words.length >= 2 && !words.some((w) => /^C[A-Z]{1,3}O$/.test(w))) return words.join(' ');
  }
  return null;
}

// ---------------------------------------------------------------- the brief -

export type FitRow = { need: string; evidence: string | null; amzur: string };
export type Brief = {
  fit: { level: 'Strong fit' | 'Good fit' | 'Needs qualification'; reasons: string[] };
  summary: string;
  primaryService: string;
  rows: FitRow[];
  angles: string[];
  steps: { title: string; detail: string; when: string }[];
  questions: string[];
  risks: string[];
  contacts: { role: string; why: string }[];
  message: { subject: string; body: string };
  sequence: SequenceStep[];
  incumbent: string | null;
  context: BriefContext;
};

export type SequenceStep = { day: number; channel: 'Email' | 'LinkedIn' | 'Call'; title: string; subject?: string; body: string };
export type BriefContext = {
  kind: SignalKind;
  company: string;
  need: string;
  themes: string[];
  service: string;
  role: string | null;
  hook: string;
  // Who the messages are addressed to, when known (LinkedIn author, enquirer, new leader).
  firstName: string | null;
  // The need as a short phrase in their words, the system they run (not NetSuite) and what they listed.
  needShort: string;
  system: string | null;
  listed: string | null;
  // LinkedIn: asking for a company to do the work rather than a product; what Amzur does for it.
  providerAsk: boolean;
  does: string;
  // A newly appointed C-level leader (CFO, CTO, CIO...): the first email to
  // them is a congratulations, not a pitch (user, 2026-12-16). newsHook is the
  // same news told to someone else at the company.
  newRole: string | null;
  // Its full title ("Chief Financial Officer"), and who Amzur works with in that seat.
  newRoleTitle: string | null;
  newRoleAudience: string;
  newsHook: string;
};

// Messages to a new C-level leader are formal (user, 2026-12-16: "It should be
// very professional"): full titles, "Dear ...", no casual phrasing.
const ROLE_TITLES: Record<string, string> = {
  CFO: 'Chief Financial Officer',
  CTO: 'Chief Technology Officer',
  CIO: 'Chief Information Officer',
  CEO: 'Chief Executive Officer',
  COO: 'Chief Operating Officer',
  CDO: 'Chief Digital Officer',
  CPO: 'Chief Product Officer',
};
export const fullRoleTitle = (role: string) => ROLE_TITLES[role.toUpperCase()] || role;
const roleAudience = (role: string) =>
  /financ|\bcfo\b/i.test(role) ? 'finance leaders' : /operat|\bcoo\b/i.test(role) ? 'operations leaders' : /executive|\bceo\b/i.test(role) ? 'business leaders' : 'technology leaders';
const FORMAL_SIGNATURE = '[Your name]\n[Your title]\nAmzur Technologies';

type SignalKind = 'inbound' | 'rfp' | 'job' | 'linkedin' | 'announcement';

function signalKind(lead: any): SignalKind {
  const s = lead.signals || {};
  if (isInboundLead(lead)) return 'inbound';
  if (isLinkedInLead(lead)) return 'linkedin';
  if (/greenhouse\.io|lever\.co|\/\/jobs\./i.test(s.tavilyUrl || '') || s.requirement?.kind === 'job') return 'job';
  const text = `${lead.intentSignal || ''} ${s.sourceTitle || ''} ${s.requirement?.headline || ''}`;
  if (s.vendorStatus === 'open' || /\b(rfp|rfq|rfi|tender|bids?|proposals?|procurement|solicitation|eoi)\b/i.test(text)) return 'rfp';
  return 'announcement';
}

function roleFromJob(lead: any): string | null {
  const headline = clean(lead.signals?.requirement?.headline || '');
  if (headline) return headline.replace(/\s*[-–|(].*$/, '').replace(/[\s,;:]+$/, '').trim() || headline;
  const match = (lead.intentSignal || '').match(/^Hiring (.+)$/i);
  return match ? match[1] : null;
}

const sizeLabel = (employees?: number | null) =>
  !employees ? null : employees < 50 ? 'small' : employees < 500 ? 'mid-sized' : employees < 5000 ? 'large' : 'enterprise-scale';

// ICP decision makers (Amzur research): CTO, COO, CIO, VP of Technology, Head
// of Digital Transformation or a senior operational leader delivering change.
// Ordered by who usually owns each kind of work.
const CTO = { role: 'CTO', why: 'Owns the technology roadmap and engineering capacity.' };
const CIO = { role: 'CIO', why: 'Owns business systems, IT budget and vendor decisions.' };
const COO = { role: 'COO', why: 'Owns the operations the change has to improve.' };
const VP_TECH = { role: 'VP of Technology', why: 'Runs delivery day to day and feels the capacity gap.' };
const HEAD_DT = { role: 'Head of Digital Transformation', why: 'Accountable for delivering the change programme.' };
// NetSuite ERP buyers (ICP sheet): finance leaders, with the CEO / MD approving.
const CFO = { role: 'CFO / VP Finance', why: 'Owns the finance systems and the ERP decision.' };
const FIN_DIR = { role: 'Finance Director / Controller', why: 'Runs month-end close and feels the pain of the current system.' };
const CEO_MD = { role: 'CEO / MD', why: 'Approves the ERP investment.' };
// USA IT Staffing buyers (ICP): IT leaders who own the open roles, and Talent Acquisition.
const IT_HIRING = { role: 'VP / Director of IT or Engineering', why: 'Owns the open IT roles and feels the delivery gap.' };
const TALENT = { role: 'Head of Talent Acquisition / Recruiting', why: 'Owns filling the requisitions and the vendor list.' };
// Extended Teams buyers (ICP): engineering / product leaders; CEO / Founder at smaller companies.
const ENG_LEADER = { role: 'CTO / VP or Head of Engineering', why: 'Owns delivery and the capacity gap a dedicated pod fills.' };
const FOUNDER = { role: 'CEO / Founder', why: 'Decides at smaller companies, often with a lean IT team.' };
// Solutions / Software buyers (ICP): engineering / product leaders, the CIO for modernization.
const PRODUCT_HEAD = { role: 'Head of Product', why: 'Owns the roadmap and time-to-market for new builds.' };
const CIO_CTO = { role: 'CTO / CIO', why: 'Owns the legacy estate and the modernization decision.' };
// Cloud & Managed Services buyers (ICP): IT operations / infrastructure and QA leaders.
const IT_OPS = { role: 'CIO / IT Director / Head of IT', why: 'Owns uptime, run costs and the service agreements.' };
const INFRA = { role: 'VP IT Operations / Infrastructure', why: 'Runs the environments a managed team would take over.' };
const QA_HEAD = { role: 'Head of QA / QA Director', why: 'Owns release quality and test coverage (managed testing).' };
const ICP_CONTACTS: Record<string, { role: string; why: string }[]> = {
  Cloud: [IT_OPS, INFRA, QA_HEAD],
  ERP: [CFO, FIN_DIR, CEO_MD],
  Solution: [ENG_LEADER, CIO, PRODUCT_HEAD],
  'Application Development': [ENG_LEADER, PRODUCT_HEAD, FOUNDER],
  'Legacy Modernization': [CIO_CTO, ENG_LEADER, PRODUCT_HEAD],
  'Process Automation': [COO, HEAD_DT, CIO],
  Offshore: [ENG_LEADER, TALENT, FOUNDER],
  Extended: [ENG_LEADER, TALENT, FOUNDER],
  Staffing: [IT_HIRING, TALENT, CTO],
  AI: [CTO, CIO, HEAD_DT],
};
const ALL_ICP_CONTACTS = [CTO, CIO, COO, VP_TECH, HEAD_DT];

export function buildBrief(lead: any): Brief {
  const s = lead.signals || {};
  const company: string = lead.companyName;
  const kind = signalKind(lead);
  const evidence = evidenceSnippets(lead);
  const allText = evidence.join(' ');
  const need = clean(s.requirement?.headline || s.sourceTitle || lead.intentSignal || 'a technology need');
  const profile = s.company || {};
  const employees: number | null = lead.employees ?? profile.employees ?? null;
  const size = sizeLabel(employees);
  const region: string = s.geography || 'Unknown';
  const location: string | null = s.location || lead.hq || profile.headquarters || null;
  const industry: string = lead.industry && lead.industry !== 'Other' ? lead.industry : '';
  const postedDays = s.postedAt ? Math.floor((Date.now() - new Date(s.postedAt).getTime()) / 86400000) : null;
  const role = kind === 'job' ? roleFromJob(lead) : null;
  // Website enquiries the API judged a test, spam or a sales pitch.
  const enquiryIssue: string | null = kind === 'inbound' && lead.enquiry && lead.enquiry.status !== 'genuine' ? lead.enquiry.reason : null;
  const inboundFirstName: string = kind === 'inbound' ? String(s.inbound?.name || '').trim().split(/\s+/)[0] || '' : '';
  const review = s.vendorStatus === 'review';

  // Themes found in the source, ranked by how strongly the source shows them,
  // each with its strongest line as evidence.
  const weighted = weightedEvidence(lead);
  const themes = AMZUR_CAPABILITIES.map((theme, order) => {
    const hits = weighted.filter((line) => theme.pattern.test(line.text));
    return {
      theme,
      order,
      score: hits.reduce((sum, line) => sum + line.weight, 0),
      quote: hits.sort((a, b) => b.weight - a.weight)[0]?.text || null,
    };
  })
    .filter((entry) => entry.score > 0)
    // Job postings: NetSuite jobs (ERP) show only NetSuite / ERP / integration;
    // other IT jobs never show NetSuite or ERP.
    .filter(({ theme }) => (kind !== 'job' ? true : lead.lob === 'ERP' ? ERP_JOB_THEMES.has(theme.id) : !ERP_THEMES.has(theme.id)))
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, 5);
  const hiringLob = HIRING_LOBS.has(lead.lob);
  const rows: FitRow[] = themes.map(({ theme, quote }) => ({
    need: theme.label,
    evidence: quote ? clip(quote) : null,
    // A hiring lead is served by its own line (people), whatever the skill.
    amzur: hiringLob && HIRING_CAPABILITY[lead.lob] ? HIRING_CAPABILITY[lead.lob](theme.short || theme.label) : theme.capability,
  }));
  if (!rows.length) {
    rows.push({
      need: lobLabel(lead.lob),
      evidence: need ? clip(need) : null,
      amzur: `${lead.recommendedService || lobLabel(lead.lob)}: scope the need on a first call, then propose a fixed-scope first phase.`,
    });
  }
  const themeLabels = themes.map((t) => t.theme.short || t.theme.label);
  // The lead's own service line, so the fit always matches the LOB badge and
  // the recommended service. When the source points elsewhere, the fit level
  // says so (below) instead of quietly naming another service.
  const leadService: string = lead.recommendedService || lobLabel(lead.lob);
  const service = leadService;
  const pointsElsewhere =
    !hiringLob && kind !== 'inbound' && themes.length > 0 && !themes.some((t) => t.theme.service === leadService) ? themes[0].theme.service : null;
  const netsuiteHiring = s.netsuiteHiring || null;
  const openItRoles: number = s.openItRoles?.itRoles || 0;
  const article = (word: string) => (/^[aeiou]/i.test(word) ? 'an' : 'a');
  const possessive = (name: string) => (/s$/i.test(name) ? `${name}’` : `${name}’s`);
  const quoted = (text: string, max: number) => `“${clip(text, max).replace(/[.。]+$/, '')}”`;

  // ---- summary ----
  const descriptor = [size, industry.toLowerCase()].filter(Boolean).join(' ');
  const where = location ? `based in ${location}` : region !== 'Unknown' && region !== 'Other' ? `in ${region}` : '';
  const aside = [descriptor ? `${article(descriptor)} ${descriptor} organization` : '', where].filter(Boolean).join(' ');
  const who = aside ? `, ${aside},` : '';
  const what =
    kind === 'inbound'
      ? `contacted Amzur through amzur.com: ${quoted(need, 140)}`
      : kind === 'rfp'
      ? `has an open call for vendors: ${quoted(need, 140)}`
      : kind === 'job'
        ? `is hiring ${role ? `a ${role}` : 'technical staff'}${themeLabels.length ? `, with the role covering ${themeLabels.slice(0, 3).join(', ')}` : ''}`
        : kind === 'linkedin'
          ? `publicly asked for a provider: ${quoted(need, 140)}`
          : `announced: ${quoted(need, 140)}`;
  const fitLine =
    kind === 'inbound'
      ? enquiryIssue
        ? `${enquiryIssue}. Check it before spending time on a reply.`
        : `They came to Amzur first, so speed matters most: reply within a few hours, before they contact other providers.`
      : kind === 'job'
      ? netsuiteHiring
        ? `A NetSuite hire is a potential need, not a confirmed buyer. Amzur can cover the work through its ${netsuiteHiring.service || service} service while they recruit, or take it on as a managed service.`
        : lead.lob === 'Staffing'
          ? `Amzur’s IT Staffing can submit vetted candidates for this role quickly, on a contract or contract-to-hire basis.`
          : s.outsideTeam?.quote
            ? `Their own job ad ${s.outsideTeam.kind === 'vendor' ? 'says they use outside developers' : 'names an offshore team'}, so a dedicated team is familiar to them. Amzur can be an additional partner.`
          : hiringLob
            ? `${openItRoles >= 2 ? `With ${openItRoles} IT roles open, ` : ''}Amzur can provide ${article(service)} ${service} that works as part of their team and covers several of these roles at once.`
            : `A hire means capacity they don’t have yet. Amzur can supply that capacity faster than recruiting, as ${article(service)} ${service} team rather than one person.`
      : kind === 'rfp'
        ? `The scope matches Amzur’s ${service} offering${themeLabels.length ? ` (${themeLabels.slice(0, 3).join(', ')})` : ''}, and an open call means the vendor isn’t chosen yet.`
        : kind === 'linkedin'
          ? `They are still choosing, so a helpful, specific reply now can make Amzur one of the first options they consider.`
          : `It points to a need for ${service}. Confirm scope and whether a provider is already involved before pitching.`;
  const summary = `${company}${who} ${what}. ${fitLine}`;

  // ---- fit level ----
  const reasons: string[] = [];
  let points = 0;
  if (kind === 'rfp' && !review) { points += 2; reasons.push('Open call for vendors: no provider chosen yet'); }
  if (kind === 'inbound' && !enquiryIssue) { points += 3; reasons.push('Contacted Amzur directly through the website'); }
  if (enquiryIssue) { points -= 5; reasons.push(enquiryIssue); }
  if (kind === 'linkedin') { points += 2; reasons.push('Asked publicly for a provider'); }
  if (kind === 'job') { points += 1; reasons.push(`Hiring for ${role || 'a technical role'}: capacity gap Amzur can fill`); }
  if (themes.length >= 2) { points += 1; reasons.push(`Need covers ${themes.length} Amzur capabilities (${themeLabels.slice(0, 3).join(', ')})`); }
  else if (themes.length === 1) reasons.push(`Need maps to Amzur’s ${themeLabels[0]} capability`);
  if (region !== 'Unknown' && region !== 'Other') { points += 1; reasons.push(`In a target region (${region})`); }
  if (postedDays !== null && postedDays <= 10) { points += 1; reasons.push(`Fresh: posted ${postedDays === 0 ? 'today' : `${postedDays} day${postedDays === 1 ? '' : 's'} ago`}`); }
  if (isPriorityIndustry(industry)) reasons.push(`${industry === 'Retail & Consumer' ? 'Retail' : industry} is a priority industry for Amzur`);
  if (review) { points -= 2; reasons.push('Vendor status unclear: needs confirming'); }
  if (pointsElsewhere) { points -= 1; reasons.push(`The source points more to ${pointsElsewhere} than ${leadService}: confirm the service line`); }
  if (netsuiteHiring) reasons.push('NetSuite hiring signal: a potential opportunity, not a confirmed requirement');
  const icp = lead.icp;
  if (icp?.status === 'match') { points += 1; reasons.push(`Matches ICP (${icp.sizeBand || '$5M–$200M revenue'}, established business)`); }
  else if (icp) { points -= 1; reasons.push('ICP not verified yet'); }
  const level: Brief['fit']['level'] = points >= 4 ? 'Strong fit' : points >= 2 ? 'Good fit' : 'Needs qualification';

  // ---- angles (why they should pick Amzur) ----
  const angles: string[] = [];
  if (kind === 'job') {
    angles.push(
      `Instead of waiting months to hire${role ? ` a ${role}` : ''}, Amzur can start a vetted engineer or small pod within weeks and scale up or down as the roadmap changes.`
    );
  }
  if (kind === 'rfp') angles.push('Respond with a solution mapped line by line to their stated requirements, plus a phased plan that lowers delivery risk.');
  if (kind === 'inbound') angles.push('They chose to contact Amzur: answer their exact question, refer to the pages they read before getting in touch, and offer a call quickly.');
  if (kind === 'linkedin') angles.push('Be useful first: answer their question with specific options and trade-offs before offering Amzur’s help.');
  if (industry && INDUSTRY_NOTES[industry]) angles.push(INDUSTRY_NOTES[industry].angle);
  if (REGION_NOTES[region]) angles.push(REGION_NOTES[region]);
  // Company intelligence (Apollo profile, recent news), when it has been looked up.
  const intel = s.apollo?.company;
  const relevantTech: string[] = intel?.relevantTech || [];
  if (relevantTech.length) {
    angles.push(
      `Their stack already includes ${relevantTech.slice(0, 4).join(', ')}. Open with Amzur's experience on those platforms (optimization, integration, support) rather than a replacement pitch.`
    );
  }
  const growth12 = intel?.growth?.twelveMonths;
  if (typeof growth12 === 'number' && growth12 >= 10) {
    angles.push(`Headcount grew ${growth12}% in 12 months: systems and teams are likely stretched, so speed and extra capacity resonate.`);
  } else if (typeof growth12 === 'number' && growth12 <= -5) {
    angles.push(`Headcount fell ${Math.abs(growth12)}% in 12 months: lead with cost efficiency and automation rather than headcount-heavy delivery.`);
  }
  if (intel?.funding?.latestDate && Date.now() - new Date(intel.funding.latestDate).getTime() < 365 * 86400000) {
    angles.push(`They raised ${intel.funding.latestStage || 'funding'} in the last year: there is budget, and investors will expect delivery to scale.`);
  }
  const headline = (s.companyNews?.items || [])[0];
  if (headline?.title) {
    angles.push(`Recent news to reference in outreach: “${clip(headline.title, 120)}”.`);
  }
  if (size === 'small' || size === 'mid-sized') angles.push(`As a ${size} company, they benefit from a team that brings its own delivery lead and QA, not just individual contractors.`);

  // ---- steps ----
  const topThemes = themeLabels.slice(0, 2).join(' and ') || service.toLowerCase();
  const steps: Brief['steps'] = [];
  if (review) {
    steps.push({
      title: 'Confirm the vendor is still open',
      detail: `Read the original source and recent news on ${company} to check that no provider has been selected for this work.`,
      when: 'Before outreach',
    });
  }
  if (kind === 'inbound') {
    steps.push(
      {
        title: 'Reply personally',
        detail: `Thank ${inboundFirstName || 'them'} for getting in touch, answer what they asked about ${quoted(need, 80)}, and offer two times for a 20-minute call.`,
        when: 'Within a few hours',
      },
      {
        title: 'Prepare for the call',
        detail: `Check which Amzur pages they read before writing (below), the company profile and the ICP check, so the call starts from what they already looked at.`,
        when: 'Before the call',
      },
      {
        title: 'Discovery call',
        detail: `Confirm scope, timeline, budget and who decides${themeLabels.length ? `, focusing on ${themeLabels.slice(0, 2).join(' and ')}` : ''}.`,
        when: 'Within 2–3 days',
      },
      {
        title: 'Short proposal',
        detail: `Send a scoped first phase with an indicative cost for ${service}, and a relevant case study.`,
        when: 'Within a week of the call',
      }
    );
  } else if (kind === 'rfp') {
    const facts: { label: string; value: string }[] = s.requirement?.facts || [];
    const deadline = facts.find((f) => /due|deadline|closing|submission/i.test(f.label))?.value;
    steps.push(
      {
        title: 'Get the solicitation documents',
        detail: `Download the full RFP / tender from the issuing portal${facts.find((f) => /published by/i.test(f.label)) ? ` (reported by ${facts.find((f) => /published by/i.test(f.label))!.value})` : ''}. Note the submission deadline${deadline ? ` (${deadline})` : ''}, eligibility rules and evaluation criteria.`,
        when: 'Day 1–2',
      },
      {
        title: 'Go / no-go review',
        detail: `Check Amzur meets the eligibility rules and has relevant ${topThemes} references. Decide quickly so the response team has time.`,
        when: 'Day 2–3',
      },
      {
        title: 'Clarifications and pre-bid',
        detail: 'Submit clarification questions before the cut-off and attend any pre-bid meeting. It is the only sanctioned way to talk to the buyer.',
        when: 'Before the question deadline',
      },
      {
        title: 'Proposal',
        detail: `A compliance matrix against every requirement, a solution for ${topThemes}, a phased delivery plan, the named team and relevant case studies${industry ? ` from ${industry.toLowerCase()}` : ''}.`,
        when: 'By the submission deadline',
      }
    );
  } else if (kind === 'job') {
    steps.push(
      netsuiteHiring
        ? {
            title: 'Reach the NetSuite owner, not HR',
            detail: `Contact the CFO, Controller or business-systems lead who owns NetSuite about the${role ? ` ${role}` : ''} opening.`,
            when: 'This week',
          }
        : {
            title: 'Reach the technology leader, not HR',
            detail: `Contact the CTO or VP of Technology who owns the team${s.requirement?.facts?.find((f: any) => f.label === 'Team') ? ` (${s.requirement.facts.find((f: any) => f.label === 'Team').value})` : ''} about the${role ? ` ${role}` : ''} opening.`,
            when: 'This week',
          },
      lead.lob === 'Staffing'
        ? {
            title: 'Submit candidates',
            detail: `Share 2–3 vetted candidates with ${topThemes} experience within days, on contract or contract-to-hire.`,
            when: 'First call',
          }
        : {
            title: 'Offer capacity now',
            detail: netsuiteHiring
              ? `Offer ${netsuiteHiring.service || service} from Amzur's NetSuite team as a bridge or alternative to the hire.`
              : `Propose 1–3 Amzur engineers with ${topThemes} experience, profiles shared within days, as a bridge or alternative to the hire.`,
            when: 'First call',
          },
      {
        title: 'Start small, then expand',
        detail: 'Run a 4–6 week pilot on one backlog item, then move to a dedicated pod or managed service if it works.',
        when: 'Weeks 2–8',
      }
    );
  } else if (kind === 'linkedin') {
    steps.push(
      {
        title: 'Reply on the post',
        detail: `Comment with 2–3 concrete options for ${needPhrase(need, 80)} and what to watch for. Don’t pitch.`,
        when: 'Within 24 hours',
      },
      {
        title: 'Direct message',
        detail: `Offer a 20-minute call to understand their requirements${themeLabels.length ? ` (${themeLabels.slice(0, 2).join(', ')})` : ''} and share how similar teams solved it.`,
        when: 'Same day',
      },
      {
        title: 'Find the company',
        detail: 'Check the author’s profile for their employer, size and location before the call.',
        when: 'Before the call',
      },
      {
        title: 'Short proposal',
        detail: `Follow up with a scoped first phase and indicative cost for ${service}.`,
        when: 'Within a week of the call',
      }
    );
  } else {
    steps.push(
      {
        title: 'Validate the initiative',
        detail: `Confirm what ${company} is planning, the timeline and whether a provider is already engaged.`,
        when: 'This week',
      },
      {
        title: 'Point of view',
        detail: `Send a one-page note on how Amzur would approach ${topThemes} for them, with one relevant example.`,
        when: 'Week 1',
      },
      {
        title: 'Assessment offer',
        detail: `Propose a short, fixed-price ${service} assessment as a low-risk first engagement.`,
        when: 'Week 2–3',
      }
    );
  }

  // ---- questions ----
  const questions = [
    ...themes.slice(0, 4).map((t) => t.theme.question),
    kind === 'rfp' ? 'What is the budget range and contract type (fixed price, time & materials, framework)?' : 'What does success look like in the first 90 days, and who signs off?',
    kind === 'job' ? 'Would a contract team that starts in two weeks help while you keep recruiting?' : 'Who else is involved in choosing a provider, and when do you want to decide?',
  ].filter((q, i, all) => all.indexOf(q) === i);

  // ---- risks ----
  const risks: string[] = [];
  if (lead.icp && lead.icp.status !== 'match') risks.push(`ICP not confirmed: ${lead.icp.summary}.`);
  if (review) risks.push(`Vendor status unclear: ${s.vendorCheck?.reason || 'confirm no provider has been selected'}.`);
  if (kind === 'job' && postedDays !== null && postedDays > 30) risks.push('Job posted over a month ago: the role may be filled.');
  if (kind === 'job') risks.push('Some teams prefer employees over contractors. Lead with flexibility and speed rather than cost.');
  if (kind === 'rfp') risks.push('Public tenders are often price-driven with strict eligibility. Confirm Amzur qualifies before committing effort.');
  if (kind === 'inbound' && s.inbound && !s.inbound.businessEmail) {
    risks.push('They used a personal email address: confirm their company and role on the first reply or call.');
  }
  if (kind === 'linkedin') {
    const comments = s.linkedinPost?.comments;
    risks.push(
      typeof comments === 'number' && comments >= 30
        ? `A busy post (${comments.toLocaleString('en-US')} comments): many vendors have likely replied already. Stand out with a specific answer to their listed needs, then message them directly.`
        : 'The company isn’t identified yet, and other vendors will reply to the same post. Speed and relevance matter.'
    );
  }
  if (region === 'Unknown') risks.push('Location unknown: confirm the buyer is in a region Amzur serves.');
  if (industry && INDUSTRY_NOTES[industry]) risks.push(INDUSTRY_NOTES[industry].watch);
  if (!profile.website && kind !== 'linkedin' && kind !== 'inbound') risks.push('No verified company website or profile yet. Check the company before outreach.');

  // ---- contacts: ICP decision makers ----
  const contacts: Brief['contacts'] = [];
  for (const contact of [...(ICP_CONTACTS[lead.lob] || []), ...ALL_ICP_CONTACTS]) {
    if (contacts.length >= 4) break;
    if (!contacts.some((c) => c.role === contact.role)) contacts.push(contact);
  }
  if (kind === 'rfp') {
    contacts.push({ role: 'Procurement / contracting officer', why: 'Process contact named in the solicitation. Route clarification questions through them.' });
  }

  // ---- message ----
  // The facts each message is built from, so it reads as written for this lead.
  const sourceFacts: { label: string; value: string }[] = s.requirement?.facts || [];
  const fact = (label: string): string | null => sourceFacts.find((f) => f && f.label === label)?.value || null;
  const author: string = kind === 'linkedin' ? clean(s.linkedinPost?.author || fact('Posted by') || company) : '';
  const sourceLines: string[] = [
    s.requirement?.headline,
    s.requirement?.summary,
    ...((s.requirement?.sections || []).flatMap((section: any) => section.bullets || [])),
    s.searchContext,
  ]
    .filter(Boolean)
    .map(String);
  // A system they already run that isn't NetSuite: don't pitch NetSuite, offer to work alongside it.
  const system = currentSystem(sourceLines.join(' '));
  const otherSystem = system && !/netsuite/i.test(system) ? system : null;
  const listed = mustHaves(sourceLines);
  const comments: number | null = typeof s.linkedinPost?.comments === 'number' ? s.linkedinPost.comments : null;
  const busyPost = kind === 'linkedin' && comments !== null && comments >= 30;
  const asksRecommendations = /\b(recommendations?|suggestions?|advice|referrals?)\b/i.test(need);
  const needShort = needPhrase(need, 70);
  const team = kind === 'job' ? fact('Team') : null;
  const jobPlace = kind === 'job' ? fact('Location') : null;
  const trigger = kind === 'announcement' ? s.trigger || null : null;
  const funding = kind === 'announcement' ? s.funding || null : null;
  const newLeader = trigger?.type === 'leadership' ? appointee(trigger.headline || need) : null;
  const leaderRole: string = trigger?.role || 'leader';
  const firstName = kind === 'inbound' ? inboundFirstName : kind === 'linkedin' ? author.split(' ')[0] : newLeader ? newLeader.split(' ')[0] : '';
  const topTwo = themeLabels.slice(0, 2).join(' and ');
  const hiringIn = (fact('Hiring in') || '').split(/\s*;\s*/).filter(Boolean).join(' and ') || null;
  const fundedRoles: any[] = funding ? s.openItRoles?.roles || [] : [];
  const fundedRoleCount: number = funding ? s.openItRoles?.itRoles || fundedRoles.length : 0;
  const announcementHook = funding && (funding.amount || funding.round)
    ? `Congratulations on ${possessive(company)} ${[funding.amount, funding.round].filter(Boolean).join(' ')}.${
        fundedRoleCount
          ? ` I noticed you're hiring for ${fundedRoleCount} engineering role${fundedRoleCount === 1 ? '' : 's'}${hiringIn ? ` in ${hiringIn}` : ''}${
              fundedRoles.length ? `, including ${fundedRoles.slice(0, 2).map((r) => `“${r.title}”`).join(' and ')}` : ''
            }.`
          : ''
      }`
    : trigger?.type === 'acquisition' && trigger.acquired
      ? `Congratulations on ${possessive(company)} acquisition of ${trigger.acquired}.`
      : trigger?.type === 'leadership'
        ? `Congratulations on your appointment as ${fullRoleTitle(leaderRole)} of ${company}. It is a significant milestone, and I wish you every success as you take on the role.`
        : null;
  // A new C-level leader: the first email is a formal congratulations, with
  // no pitch and no meeting request (user, 2026-12-16).
  const greetingFirst = !funding && trigger?.type === 'leadership';
  const leaderTitle = fullRoleTitle(leaderRole);

  const greeting =
    kind === 'inbound' || kind === 'linkedin'
      ? `Hi ${firstName || 'there'},`
      : greetingFirst
        ? `Dear ${firstName || '[Name]'},`
        : newLeader
          ? `Hi ${firstName},`
          : `Hi [Name, ${contacts[0]?.role || 'CTO'}],`;
  const hook =
    kind === 'inbound'
      ? `Thank you for contacting Amzur about ${needPhrase(need, 90)}.`
      : kind === 'rfp'
      ? `I saw ${possessive(company)} call for proposals: ${quoted(need, 110)}.`
      : kind === 'job' && s.outsideTeam?.quote
        ? `I saw ${possessive(company)} job ad for ${article(s.outsideTeam.jobTitle || role || 'IT role')} ${s.outsideTeam.jobTitle || role || 'IT role'}, and that the role works with ${s.outsideTeam.kind === 'vendor' ? 'outside development partners' : 'an offshore team'}.`
      : kind === 'job'
        ? `I noticed ${company} is hiring ${role ? `${article(role)} ${role}` : 'engineers'}${team ? ` for its ${team} team` : ''}${jobPlace ? ` in ${jobPlace}` : ''}${topTwo ? `, working on ${topTwo}` : ''}.`
        : kind === 'linkedin'
          ? `I came across your post ${/\b(looking for|seeking|searching for|in search of)\b/i.test(need) ? 'looking for' : 'about'} ${needPhrase(need)}${otherSystem && !new RegExp(otherSystem, 'i').test(needPhrase(need)) ? `, alongside ${otherSystem}` : ''}.`
          : announcementHook || `I read about ${company}: ${quoted(need, 110)}.`;
  const amzurDoes = lead.lob === 'ERP' && otherSystem ? `implement and integrate business systems alongside ${otherSystem}` : `help teams with ${topTwo || serviceWords(service)}`;
  // Asking for a product ("a software that would ...") or for a company to do the work ("a development partner").
  const providerAsk = /\b(compan(y|ies)|partners?|agenc(y|ies)|firms?|teams?|developers?|vendors?|providers?|consultants?|consultancy|contractors?|freelancers?|dev shop|studio)\b/i.test(needShort);
  const offer =
    kind === 'inbound'
      ? `I'd be glad to help. Amzur Technologies works with teams on ${service}${themeLabels.length ? ` (${themeLabels.slice(0, 2).join(', ')})` : ''}, and I can share how similar companies approached it.`
      : kind === 'rfp'
      ? `Amzur Technologies delivers ${service}${themeLabels.length ? `, including ${themeLabels.slice(0, 3).join(', ')}` : ''}, and we're preparing to respond. Could you confirm the right contact for clarification questions?`
      : kind === 'job' && s.outsideTeam?.quote
        ? `Amzur Technologies provides dedicated development teams that work as part of yours${topTwo ? `, with experience in ${topTwo}` : ''}. If you need more capacity or a second partner, we can start with one or two engineers.`
      : kind === 'job'
        ? `While you recruit, Amzur Technologies can provide engineers with exactly this experience, usually within a couple of weeks, as a bridge or as a dedicated team.`
        : kind === 'linkedin'
          ? // Short paragraphs: the busy-post line stays with the hook.
            [
              busyPost ? `With ${comments!.toLocaleString('en-US')} replies on your post, you probably have a long list of options by now.` : '',
              listed
                ? `\n\nSince you listed “${listed}”, ${otherSystem ? `what usually decides how well it works is how it stays in step with ${otherSystem}` : 'it is worth checking how each option fits the way your team already works'}, not just the feature list.`
                : '',
              `\n\nAt Amzur Technologies we ${amzurDoes}${asksRecommendations && !providerAsk ? `, and I'm happy to help you compare options, with no pitch for a particular product` : providerAsk ? `, and I'd be glad to share relevant work and talk through scope` : ''}.`,
            ].join('')
          : funding
            ? `As you scale after the round, Amzur Technologies can add experienced engineers${topTwo ? ` in ${topTwo}` : ''} quickly, as a dedicated team or alongside yours.`
            : trigger?.type === 'acquisition'
              ? `Bringing two companies' systems together is often where ${lead.lob === 'ERP' ? 'finance and ERP' : 'technology'} work piles up, and Amzur Technologies helps with exactly that.`
              : greetingFirst
                ? // Congratulations only: no mention of Amzur's services (user, 2026-12-16).
                  `\n\nI look forward to following your work at ${company}.`
                : `Amzur Technologies helps organizations with ${service}${themeLabels.length ? ` (${themeLabels.slice(0, 2).join(', ')})` : ''}, and I'd like to understand where you are with it.`;
  const close =
    kind === 'rfp'
      ? 'Thank you,'
      : greetingFirst
        ? 'With best wishes,'
      : kind === 'linkedin'
        ? 'If it would help, I’d be glad to have a short call. Either way, good luck with it.\n\nBest regards,'
        : 'Would a 20-minute call next week be useful?\n\nBest regards,';
  const message = {
    subject:
      kind === 'inbound'
        ? `Your enquiry to Amzur: ${needPhrase(need, 60)}`
        : kind === 'rfp'
        ? `${company}: ${clip(need, 60)}`
        : kind === 'job'
          ? s.outsideTeam?.quote ? `A dedicated development team for ${company}` : `${role ? `${role} capacity` : 'Engineering capacity'} for ${company}`
          : kind === 'linkedin'
            ? `Your post on ${needPhrase(need, 55)}`
            : funding
              ? `Scaling ${possessive(company)} engineering after the ${funding.round || 'raise'}`
              : trigger?.type === 'acquisition' && trigger.acquired
                ? `${company} and ${trigger.acquired}: bringing systems together`
                : greetingFirst
                  ? `Congratulations on your appointment as ${leaderTitle}`
                  : `${service} for ${company}`,
    body: `${greeting}\n\n${hook}${offer.startsWith('\n') ? '' : ' '}${offer}\n\n${close}\n${greetingFirst ? FORMAL_SIGNATURE : '[Your name]\nAmzur Technologies'}`,
  };

  // ---- current vendor / partner mentioned in the source ----
  const incumbent = incumbentSignal(allText, kind);

  // ---- multi-step sequence ----
  const newsHook = greetingFirst ? `I noted the recent appointment of ${newLeader ? `${newLeader} as` : 'a new'} ${leaderTitle} at ${company}.` : hook;
  const context: BriefContext = {
    kind, company, need, themes: themeLabels, service, role, hook, firstName: firstName || null, needShort, system: otherSystem, listed, providerAsk, does: amzurDoes,
    newRole: greetingFirst ? leaderRole : null,
    newRoleTitle: greetingFirst ? leaderTitle : null,
    newRoleAudience: roleAudience(leaderRole),
    newsHook,
  };
  const sequence = buildSequence(context, message, incumbent);

  return {
    fit: { level, reasons },
    summary,
    primaryService: service,
    rows,
    angles,
    steps,
    questions,
    risks,
    contacts,
    message,
    sequence,
    incumbent,
    context,
  };
}

// ------------------------------------------------------- current vendor ----

// What the source says about providers they already use. Phrases, not
// names: snippets rarely name the incumbent reliably.
function incumbentSignal(text: string, kind: string): string | null {
  const t = text || '';
  if (/\b(manage|managing|oversee|overseeing|coordinate|work with|working with)\b[^.]{0,60}\b(implementation partners?|msps?|managed service providers?|vendors?|outsourc\w+|third[- ]party (partners?|providers?))\b/i.test(t)) {
    return 'The role manages existing implementation partners / managed service providers. Position Amzur as extra capacity or a better-value partner, not a first vendor.';
  }
  if (/\b(incumbent|current (vendor|provider|partner|contract)|existing (vendor|provider|contract|partner)|contract (expires|ends|renewal))\b/i.test(t)) {
    return 'The source mentions a current vendor or contract. Find out when it ends and what isn’t working: lead with a transition plan.';
  }
  if (/\b(replace|replacing|migrat\w+ (from|off)|sunset|end[- ]of[- ]life|moving away from)\b/i.test(t)) {
    return 'They are moving off an existing system or provider. Lead with migration experience and a low-risk cutover plan.';
  }
  if (kind === 'rfp') return 'Public tenders often have an incumbent. Ask in clarifications whether one exists and why the work is being re-tendered.';
  return null;
}

// ------------------------------------------------------------- sequence ----

function buildSequence(ctx: BriefContext, first: { subject: string; body: string }, incumbent: string | null): SequenceStep[] {
  const topics = ctx.themes.slice(0, 2).join(' and ') || ctx.service;
  // Their name in every step when we know it, not only the first message.
  const hi = ctx.firstName ? `Hi ${ctx.firstName},` : 'Hi [Name],';
  if (ctx.kind === 'linkedin') {
    // A LinkedIn ask: no email address, so every step is on LinkedIn, and the
    // first one is a useful public reply, not a pitch.
    const name = ctx.firstName || 'there';
    const fit = ctx.system ? `how each option connects to ${ctx.system}` : 'how each option fits the systems you already use';
    return [
      {
        day: 1,
        channel: 'LinkedIn',
        title: 'Reply on the post (public, no pitch)',
        body: ctx.providerAsk
          ? `Hi ${name}, this is the kind of work we do at Amzur Technologies: we ${ctx.does}. Happy to share relevant work and talk through scope. I'll send you a message.`
          : `Hi ${name}, ${ctx.listed ? `for “${ctx.listed}”, ` : ''}it's worth checking ${fit} before comparing features: that's usually where these projects slow down. Happy to share what we've seen work.`,
      },
      {
        day: 1,
        channel: 'LinkedIn',
        title: 'Connection note (under 300 characters)',
        body: clip(
          `Hi ${name}, saw your post on ${ctx.needShort}. Amzur Technologies ${ctx.system ? `helps companies implement and integrate systems like this with ${ctx.system}` : `helps teams with ${topics}`}. Happy to share ideas if you're still evaluating.`,
          290
        ),
      },
      { day: 2, channel: 'LinkedIn', title: 'Direct message (once connected; the subject is for InMail)', subject: first.subject, body: first.body },
      {
        day: 7,
        channel: 'LinkedIn',
        title: 'Follow-up',
        body: ctx.providerAsk
          ? `Hi ${name},\n\nHave you found the right partner yet? If you're still talking to companies, I'd be glad to walk you through how we'd approach it, in a 20-minute call.\n\n[Your name]\nAmzur Technologies`
          : `Hi ${name},\n\nHave you settled on an option yet? If you're still comparing, I'd be glad to share the questions we'd ask each vendor${ctx.system ? `, including about the ${ctx.system} integration` : ''}. If you've already chosen, happy to help with the rollout.\n\n[Your name]\nAmzur Technologies`,
      },
      {
        day: 14,
        channel: 'LinkedIn',
        title: 'Close the loop',
        body: `Hi ${name},\n\nI'll leave it here so I don't crowd your inbox. If you'd like a second opinion on the options later, I'm one message away.\n\n[Your name]\nAmzur Technologies`,
      },
    ];
  }
  if (ctx.kind === 'inbound') {
    // They wrote to Amzur: reply the same day, then follow up briefly.
    return [
      { day: 1, channel: 'Email', title: 'Reply (within a few hours)', subject: first.subject, body: first.body },
      {
        day: 1,
        channel: 'Call',
        title: 'Call, if they gave a phone number',
        body: `Thank them for getting in touch about ${quote(ctx.need, 80)}. Ask: what prompted it now, what they use today, the timeline, and who else is involved. Agree a time for a fuller conversation.`,
      },
      {
        day: 3,
        channel: 'Email',
        title: 'Follow-up with something useful',
        subject: `Re: ${first.subject}`,
        body: `${hi}\n\nFollowing up on your enquiry. In case it helps while you plan, teams in a similar position usually start with ${topics}, and the main decisions are scope, timeline and how much to change at once.\n\nWould a 20-minute call this week work?\n\nBest regards,\n[Your name]\nAmzur Technologies`,
      },
      {
        day: 7,
        channel: 'Email',
        title: 'Last check-in',
        subject: `Re: ${first.subject}`,
        body: `${hi}\n\nI didn't want your enquiry to slip through. If the timing has changed, just let me know when suits, and I'll follow up then.\n\nBest regards,\n[Your name]\nAmzur Technologies`,
      },
    ];
  }
  if (ctx.kind === 'rfp') {
    return [
      { day: 1, channel: 'Email', title: 'Clarification contact', subject: first.subject, body: first.body },
      {
        day: 3,
        channel: 'Email',
        title: 'Clarification questions',
        subject: `Questions on ${ctx.company}'s solicitation`,
        body: `Hi [Name],\n\nAhead of our response to ${quote(ctx.need, 90)}, a few questions:\n\n1. Is there an incumbent provider, and why is the work being tendered now?\n2. What budget range and contract type are expected?\n3. Which systems must the solution integrate with?\n\nThank you,\n[Your name]\nAmzur Technologies`,
      },
      {
        day: 10,
        channel: 'Email',
        title: 'Submission confirmation',
        subject: `${ctx.company}: Amzur Technologies response submitted`,
        body: `Hi [Name],\n\nWe've submitted our response for ${quote(ctx.need, 90)}. Happy to present the approach or answer evaluation questions at any point.\n\nThank you,\n[Your name]\nAmzur Technologies`,
      },
    ];
  }
  const hookShort = ctx.hook.replace(/\s+/g, ' ');
  if (ctx.newRole) {
    const topics = ctx.themes.slice(0, 2).join(' and ') || formalServiceWords(ctx.service);
    const title = ctx.newRoleTitle || ctx.newRole;
    const dear = `Dear ${ctx.firstName || '[Name]'},`;
    // A new C-level leader: a formal congratulations first, a considered offer
    // once they have settled in, and only then a meeting request.
    return [
      { day: 1, channel: 'Email', title: 'Congratulations email (no pitch)', subject: first.subject, body: first.body },
      {
        day: 2,
        channel: 'LinkedIn',
        title: 'Connection note (under 300 characters)',
        body: newLeaderLinkedIn(ctx.firstName || '[Name]', title, ctx.company),
      },
      {
        day: 10,
        channel: 'Email',
        title: 'Introduction, once they have settled in',
        subject: `Re: ${first.subject}`,
        // The first time Amzur's services are mentioned.
        body: `${dear}\n\nI trust your first weeks as ${title} of ${ctx.company} are going well.\n\nI would like to briefly introduce Amzur Technologies. We support ${ctx.newRoleAudience} with ${topics} and have worked with comparable organizations in this area. As you set your priorities, I would be glad to share the approaches that have proven most effective.\n\nWould you be open to a brief conversation at a time convenient for you?\n\nKind regards,\n${FORMAL_SIGNATURE}`,
      },
      {
        day: 14,
        channel: 'Call',
        title: 'Call script',
        body: `Opener: "Good morning (or afternoon), ${ctx.firstName || '[Name]'}. This is [Your name] from Amzur Technologies. First, congratulations on your appointment as ${title}."\nPurpose: "We support ${ctx.newRoleAudience} with ${topics}${ctx.themes.length > 2 ? ` (${ctx.themes.slice(0, 3).join(', ')})` : ''}, and I wanted to introduce myself personally."\nAsk: "What are your key priorities for the first six months?"\nIf interested: propose a 30-minute meeting with an Amzur solution lead.\nIf not now: ask when it would be appropriate to reconnect.`,
      },
      {
        day: 21,
        channel: 'Email',
        title: 'Courteous close',
        subject: 'Thank you, and best wishes',
        body: `${dear}\n\nI appreciate that the first months in a new role are demanding, so I will not follow up further for now. Should ${topics} become a priority, I would be pleased to assist at any time.\n\nWith best wishes for your continued success,\n${FORMAL_SIGNATURE}`,
      },
    ];
  }
  return [
    { day: 1, channel: 'Email', title: 'Intro email', subject: first.subject, body: first.body },
    {
      day: 2,
      channel: 'LinkedIn',
      title: 'Connection note (under 300 characters)',
      body: clip(`${hi.replace(/,$/, '.')} ${hookShort} Amzur helps teams with ${topics}. Would be glad to connect.`, 290),
    },
    {
      day: 5,
      channel: 'Email',
      title: 'Follow-up with value',
      subject: `Re: ${first.subject}`,
      body: `${hi}\n\nFollowing up on my note about ${ctx.themes.length ? topics : ctx.needShort || topics}. ${
        incumbent ? 'Where a partner is already in place, we often start with a focused piece of work alongside them. ' : ''
      }We usually start with a short, fixed-scope first phase, so you can judge the fit before committing to more.\n\nWorth a 20-minute call?\n\n[Your name]\nAmzur Technologies`,
    },
    {
      day: 8,
      channel: 'Call',
      title: 'Call script',
      body: `Opener: "${ctx.hook}"\nWhy call: Amzur delivers ${ctx.service}${ctx.themes.length ? ` (${ctx.themes.slice(0, 3).join(', ')})` : ''}.\nAsk: "What's the biggest blocker on this right now, and how are you staffing it?"\nIf interested: offer a 20-minute scoping call with an Amzur solution lead.\nIf not now: ask when to check back and who else owns it.`,
    },
    {
      day: 14,
      channel: 'Email',
      title: 'Close the loop',
      subject: `Closing the loop: ${ctx.company}`,
      body: `${hi}\n\nI haven't heard back, so I'll assume the timing isn't right. If ${topics} becomes a priority, I'm one reply away.\n\nBest regards,\n[Your name]\nAmzur Technologies`,
    },
  ];
}

const newLeaderLinkedIn = (name: string, title: string, company: string) =>
  clip(`Dear ${name}, congratulations on your appointment as ${title} of ${company}. I would be pleased to connect and stay in touch. Kind regards, [Your name], Amzur Technologies`, 290);

const quote = (text: string, max: number) => `“${clip(text, max).replace(/[.]+$/, '')}”`;

// ------------------------------------------------- per-person messaging ----

// "a" or "an" by sound, including acronyms ("an SVP", "a VP", "an MD").
function articleFor(text: string): string {
  const word = (text || '').trim().split(/[\s,]+/)[0] || '';
  if (/^[A-Z]{2,5}$/.test(word)) return /^[AEFHILMNORSX]/.test(word) ? 'an' : 'a';
  return /^[aeiou]/i.test(word) ? 'an' : 'a';
}

export type Persona = 'technology' | 'it' | 'operations' | 'transformation' | 'executive';

export function personaOf(title: string | null | undefined): Persona {
  const t = (title || '').toLowerCase();
  if (/\b(digital|transformation|innovation)\b/.test(t)) return 'transformation';
  if (/\b(cio|information|it\b|systems|infrastructure)\b/.test(t)) return 'it';
  if (/\b(coo|operat\w+|supply chain|logistics)\b/.test(t)) return 'operations';
  if (/\b(cto|technology|technical|engineering|product|platform|software|data|ai)\b/.test(t)) return 'technology';
  return 'executive';
}

const PERSONA_ANGLE: Record<Persona, string> = {
  technology: 'add senior engineering capacity quickly, without slowing your roadmap or lowering the bar',
  it: 'keep core systems reliable and integrated while the change happens, with clear SLAs and security',
  operations: 'cut manual effort and cost in the processes your teams run every day',
  transformation: 'deliver the programme on time with a partner that owns outcomes, not just hours',
  executive: 'get this done faster and at lower risk than building the team from scratch',
};

/** Email and LinkedIn note for one named contact, angled to their role. */
export function personaOutreach(brief: Brief, contact: { name?: string | null; title?: string | null }) {
  const ctx = brief.context;
  const firstName = (contact.name || '').split(' ')[0] || '[Name]';
  const persona = personaOf(contact.title);
  const angle = PERSONA_ANGLE[persona];
  const topics = ctx.themes.slice(0, 2).join(' and ') || ctx.service;
  // The newly appointed leader gets the congratulations email; anyone else at
  // the company hears the news in the third person.
  const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const isNewLeader =
    !!ctx.newRole && [ctx.newRole, ctx.newRoleTitle].some((role) => role && new RegExp(`\\b${escape(role)}\\b`, 'i').test(contact.title || ''));
  if (isNewLeader) {
    return {
      persona,
      email: { subject: brief.message.subject, body: brief.message.body.replace(/^(Hi|Dear) [^\n]*,/, `Dear ${firstName},`) },
      linkedin: newLeaderLinkedIn(firstName, ctx.newRoleTitle || ctx.newRole!, ctx.company),
    };
  }
  if (ctx.newRole) {
    // Someone else at the company: the same news, in the same formal register.
    const formalTopics = ctx.themes.slice(0, 2).join(' and ') || formalServiceWords(ctx.service);
    return {
      persona,
      email: {
        subject: `${ctx.company}: new ${ctx.newRoleTitle}`,
        body: `Dear ${firstName},\n\n${ctx.newsHook} A change in leadership is often a natural moment to review priorities for ${formalTopics}.\n\nAmzur Technologies has supported comparable organizations in this area. If it would be helpful, I would welcome a brief conversation at a time convenient for you.\n\nKind regards,\n${FORMAL_SIGNATURE}`,
      },
      linkedin: clip(`Dear ${firstName}, ${ctx.newsHook.replace(/^I noted/, 'I noted with interest')} I would be pleased to connect. Kind regards, [Your name], Amzur Technologies`, 290),
    };
  }
  const hook = ctx.hook;
  const email = {
    subject: brief.message.subject,
    body: `Hi ${firstName},\n\n${hook} As ${contact.title ? `${articleFor(contact.title)} ${contact.title}` : 'a leader there'}, you're probably weighing how to ${angle}.\n\nAmzur Technologies helps teams with ${topics}${ctx.kind === 'job' ? ', and can add experienced people within a couple of weeks' : ''}. Would a 20-minute call next week be useful?\n\nBest regards,\n[Your name]\nAmzur Technologies`,
  };
  const linkedin = clip(`Hi ${firstName}. ${hook} Amzur helps ${persona === 'operations' ? 'operations' : 'technology'} leaders ${angle.split(',')[0]}. Glad to connect.`, 290);
  return { persona, email, linkedin };
}

// ------------------------------------------------------- RFP deadline ----

const MONTHS = 'jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec';
/** A submission deadline stated in the source text, as YYYY-MM-DD, or null. */
export function findDeadline(text: string, postedAt?: string | null): string | null {
  const m = (text || '').match(
    new RegExp(`\\b(?:due|deadline|closing date|closes|submission[^.]{0,20}by|submit[^.]{0,20}by|bids?[^.]{0,20}by|proposals?[^.]{0,20}by)\\b[^.]{0,20}?\\b(${MONTHS})[a-z]*\\.?\\s+(\\d{1,2})(?:,?\\s+(\\d{4}))?`, 'i')
  );
  if (!m) return null;
  const base = postedAt ? new Date(postedAt) : new Date();
  const month = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m[1].toLowerCase().slice(0, 3));
  let year = m[3] ? parseInt(m[3], 10) : base.getFullYear();
  const date = new Date(Date.UTC(year, month, parseInt(m[2], 10)));
  if (!m[3] && date.getTime() < base.getTime() - 7 * 86400000) date.setUTCFullYear(++year);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

// ------------------------------------------------------- why-now events ----

export type TimelineEvent = { date: string; label: string; detail?: string; url?: string; kind: 'source' | 'news' | 'funding' | 'found' | 'contact' | 'workflow' };

/** Dated signals about this company, newest first. */
export function buildTimeline(lead: any): TimelineEvent[] {
  const s = lead.signals || {};
  const events: TimelineEvent[] = [];
  if (s.postedAt) {
    events.push({ date: s.postedAt, kind: 'source', label: lead.intentSignal || 'Requirement posted', detail: s.requirement?.headline || s.sourceTitle, url: s.tavilyUrl });
  }
  for (const item of s.companyNews?.items || []) {
    if (item.date) events.push({ date: item.date, kind: 'news', label: 'In the news', detail: item.title, url: item.url });
  }
  const funding = s.apollo?.company?.funding;
  if (funding?.latestDate) events.push({ date: funding.latestDate, kind: 'funding', label: `Raised ${funding.latestStage || 'funding'}` });
  if (lead.discoveredAt) events.push({ date: lead.discoveredAt, kind: 'found', label: 'Found by the Lead Discovery Engine' });
  for (const c of s.apollo?.contacts || []) {
    if (c.revealedAt) events.push({ date: c.revealedAt, kind: 'contact', label: `Contact revealed: ${c.name}`, detail: c.title || undefined });
  }
  return events.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

// ------------------------------------------------------- proof point ----

type ProofStudy = { title: string; client?: string; place?: string; problem?: string; outcome: string; url?: string };

/**
 * The automatic "Follow-up with value" email names the closest Amzur case study
 * (user, 2026-12-16: put the case study that solved the same problem in the
 * outreach). Other steps, and sequences without that step, are unchanged.
 */
export function addProofPoint(sequence: SequenceStep[], study: ProofStudy | null | undefined): SequenceStep[] {
  if (!study) return sequence;
  const who = `${study.client ? `${articleFor(study.client)} ${study.client.toLowerCase()} client` : 'a client'}${study.place ? ` in ${study.place}` : ''}`;
  const problem = study.problem ? ` had a similar problem. ${study.problem.replace(/[.]+$/, '')}.` : ' faced something similar.';
  const result = clip(study.outcome.split(/;\s*|\.\s+/)[0].replace(/[.]+$/, ''), 160);
  const line = `A recent example: ${who}${problem} What changed: ${result}.${study.url ? `\n${study.url}` : ''}`;
  return sequence.map((step) =>
    step.title === 'Follow-up with value' ? { ...step, body: step.body.replace(/\s*We usually start with/, `\n\n${line}\n\nWe usually start with`) } : step
  );
}
