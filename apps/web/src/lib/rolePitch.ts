// Which Amzur service to pitch for each open IT role on a hiring lead's
// careers page (user, 2026-12-07: "hiring a single FDE comes under IT
// Staffing; if there are other open IT roles in the same company, mention for
// which role we can pitch which service"). Judged on the role title, against
// Amzur's services and its product engineering stack
// (amzur.com/software-solutions/digital-product-engineering). The lead itself
// stays filed under its own service; this is advice for the conversation.
//
// NetSuite / ERP roles get no pitch here: NetSuite hiring is its own lead type
// and is never mixed into IT hiring leads (decided 2026-12-03).

export type RolePitch = { service: string | null; note?: string };

const RULES: { pattern: RegExp; pitch: RolePitch }[] = [
  // Amzur doesn't do SAP (2026-12-07); new counts leave these roles out.
  { pattern: /\b(sap|s\/?4 ?hana|abap|successfactors|ariba)\b/i, pitch: { service: null, note: 'SAP: not an Amzur service' } },
  { pattern: /\b(netsuite|suitescript|suitecloud|erp|dynamics 365|workday)\b/i, pitch: { service: null } },
  // Amzur doesn't do Salesforce (2026-12-07); new counts leave these roles out.
  // Contract Salesforce roles are IT Staffing (2026-12-09, in rolePitch below).
  { pattern: /\bsalesforce\b/i, pitch: { service: null, note: 'Salesforce: contract roles only (IT Staffing)' } },
  // Executives aren't staffed ("Global Field CTO").
  { pattern: /\b(cto|cio|ciso|cdo|chief|vp|vice president|head of)\b/i, pitch: { service: null, note: 'Leadership role: not staffed' } },
  // Forward Deployed Engineers are one person each: IT Staffing.
  { pattern: /\bforward[- ]deployed\b/i, pitch: { service: 'IT Staffing' } },
  {
    pattern: /\b(security engineer|security analyst|appsec|application security|cyber ?security|infosec|information security|soc analyst|penetration|it security)\b/i,
    pitch: { service: null, note: 'Cybersecurity: not an Amzur service' },
  },
  { pattern: /\b(embedded|firmware|fpga|asic)\b/i, pitch: { service: null, note: 'Embedded / firmware: not in Amzur’s stack' } },
  { pattern: /\b(cobol|mainframe|vb6|visual basic|vb\.net|oracle forms|as\/?400|rpg)\b/i, pitch: { service: 'Legacy Modernization' } },
  { pattern: /\b(rpa|uipath|automation anywhere|blue prism|power automate|process automation)\b/i, pitch: { service: 'Process Automation' } },
  // QA before AI / data: "QA Engineer, ML Platform" is a QA role.
  { pattern: /\b(qa|quality assurance|sdet|test automation|test engineer)\b/i, pitch: { service: 'IT Staffing' } },
  {
    pattern: /\b(ai|ml|machine learning|llm|genai|generative ai|deep learning|nlp|computer vision|data scientist|applied scientist|mlops)\b/i,
    pitch: { service: 'AI Services' },
  },
  {
    pattern: /\b(data engineer(ing)?|analytics engineer|data architect|data analyst|data platform|business intelligence|bi (developer|engineer|analyst)|power bi|etl|data warehouse)\b/i,
    pitch: { service: 'Solution Engineering' },
  },
  {
    pattern: /\b(devops|sre|site reliability|platform engineer(ing)?|cloud|infrastructure|systems administrator|sysadmin|network engineer|it systems|kubernetes)\b/i,
    pitch: { service: 'Cloud & Managed Services' },
  },
];

const CONTRACT_PLATFORM = /\b(salesforce|sfdc|servicenow)\b/i;
const CONTRACT_TITLE = /\b(contract|contractor|contract[- ]to[- ]hire|c2h|temporary|fixed[- ]term|freelance)\b/i;
const NOT_CONTRACT = /\b(contract (manager|management|administrator|specialist|analyst)|contracts? (officer|lead))\b/i;

/**
 * The service to pitch for one open IT role. Any other engineering role: IT
 * Staffing in the USA; elsewhere an Extended Team (IT Staffing is USA only;
 * Europe FDE leads are Extended Teams, 2026-12-07).
 */
export function rolePitch(title: string, region = 'USA'): RolePitch {
  const value = String(title || '');
  // Contract Salesforce and ServiceNow roles are IT Staffing (user, 2026-12-09:
  // "In Contract we want ServiceNow, Salesforce roles").
  if (CONTRACT_PLATFORM.test(value) && CONTRACT_TITLE.test(value) && !NOT_CONTRACT.test(value)) {
    return region === 'USA' || region === 'Unknown' ? { service: 'IT Staffing' } : { service: null, note: 'Contract role: IT Staffing is USA only' };
  }
  const pitch = RULES.find((rule) => rule.pattern.test(value))?.pitch || { service: 'IT Staffing' };
  return pitch.service === 'IT Staffing' && region !== 'USA' && region !== 'Unknown' ? { service: 'Extended Team' } : pitch;
}

/** Hiring leads (IT Staffing, Extended / Offshore Extended Team) get a pitch per role. */
export const PITCHES_FOR_LOBS = new Set(['Staffing', 'Extended', 'Offshore']);

/** Forward Deployed Engineer titles ("Forward Deployed Engineering (FDE) Lead, AMER"). */
export const isFdeRole = (title: string) => /\bforward[- ]deployed\b|\bFDE\b/i.test(String(title || ''));
