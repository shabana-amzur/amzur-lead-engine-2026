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
  { pattern: /\b(netsuite|suitescript|suitecloud|erp|dynamics 365|d365|workday)\b/i, pitch: { service: null } },
  // Executives aren't staffed ("Global Field CTO").
  { pattern: /\b(cto|cio|ciso|cdo|chief|vp|vice president|head of)\b/i, pitch: { service: null, note: 'Leadership role: not staffed' } },
  // Forward Deployed Engineers: an Extended Team (IT Staffing is contract
  // roles only, 2026-12-10).
  { pattern: /\bforward[- ]deployed\b/i, pitch: { service: 'Extended Team' } },
  {
    pattern: /\b(security (engineer|analyst|manager|architect|consultant|administrator)|appsec|application security|cyber ?security|infosec|information security|soc analyst|penetration|it security|identity (and|&) access|iam|okta|sailpoint|cyberark|saviynt|forgerock)\b/i,
    pitch: { service: null, note: 'Cybersecurity: not an Amzur service' },
  },
  { pattern: /\b(embedded|firmware|fpga|asic)\b/i, pitch: { service: null, note: 'Embedded / firmware: not in Amzur’s stack' } },
  { pattern: /\b(cobol|mainframe|vb6|visual basic|vb\.net|oracle forms|as\/?400|rpg)\b/i, pitch: { service: 'Legacy Modernization' } },
  { pattern: /\b(rpa|uipath|automation anywhere|blue prism|power automate|process automation)\b/i, pitch: { service: 'Process Automation' } },
  // QA before AI / data: "QA Engineer, ML Platform" is a QA role.
  { pattern: /\b(qa|quality assurance|sdet|test automation|test engineer)\b/i, pitch: { service: 'Extended Team' } },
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

// Salesforce, ServiceNow and Microsoft Fabric roles (user, 2026-12-09); not
// textile "Fabric Technologist" jobs.
// Databricks too, and the slide's enterprise application specialists: Dynamics
// 365, Workday, Oracle Fusion / EBS (user, 2026-12-11; not SAP, and NetSuite
// stays its own lead type).
const STAFFING_PLATFORM = /\b(salesforce|sfdc|servicenow|service now|microsoft fabric|ms fabric|fabric (data )?(engineer|developer|architect|consultant|analyst|administrator|admin|specialist)|databricks|dynamics 365|d365|workday|oracle (fusion|ebs|e-business suite|cloud|hcm|erp))\b/i;

// A contract role by its title ("Sr. Software Engineer, Platform (Contract)"),
// as isContractRole in the API's lib/staffing.js.
const CONTRACT_TITLE = /\b(contract|contractor|contract[- ]to[- ]hire|c2h|fixed[- ]term|temporary|temp|freelance)\b/i;
const NOT_CONTRACT_TITLE = /\b(contract (manager|management|administrator|specialist|analyst|negotiator|attorney|lawyer|counsel)|contracts? (officer|lead)|government contractor|permanent contract)\b/i;

const isContractTitle = (value: string) => CONTRACT_TITLE.test(value) && !NOT_CONTRACT_TITLE.test(value);
const SALESFORCE_SERVICENOW = /\b(salesforce|sfdc|servicenow|service now)\b/i;
// As securityStaffingRole in the API's lib/staffing.js.
const SECURITY_STAFFING =
  /\b(cyber ?security|information security|infosec|(?<!social )security (operations )?(analyst|engineer|consultant|administrator|admin|architect)|soc (analyst|engineer)|identity (and|&) access|iam|identity (governance|management)|okta|sailpoint|cyberark|ping ?(identity|federate)|saviynt|forgerock|entra( id)?|azure ad|active directory)\b/i;
const SECURITY_STAFFING_ROLE = /\b(analyst|engineer|developer|specialist|consultant|administrator|admin|architect)\b/i;
// An ERP business systems analyst (not NetSuite, which is its own lead type) on
// contract is IT Staffing (user, 2026-12-11, Amzur's IT job ad).
const ERP_ANALYST = /\berp\b.*\b(business systems analyst|business analyst|systems analyst)\b|\b(business systems analyst|business analyst|systems analyst)\b.*\berp\b/i;

/**
 * The service to pitch for one open IT role. IT Staffing is technical roles on
 * contract only, USA only (user, 2026-12-10: "no more full time jobs"). A
 * full-time Salesforce / ServiceNow role gets no pitch (Amzur doesn't take on
 * that work otherwise); any other engineering role: its matching service, or
 * an Extended Team.
 */
export function rolePitch(title: string, region = 'USA'): RolePitch {
  const value = String(title || '');
  const inUsa = region === 'USA' || region === 'Unknown';
  // Cybersecurity analysts and IAM people on contract in the USA are IT Staffing
  // (user, 2026-12-11, "staffing only"); otherwise cybersecurity gets no pitch.
  const staffableLevel = !/\b(ciso|chief|director|vp|vice president|head of|manager)\b/i.test(value);
  if (SECURITY_STAFFING.test(value) && SECURITY_STAFFING_ROLE.test(value) && inUsa && isContractTitle(value) && staffableLevel) {
    return { service: 'IT Staffing' };
  }
  if (ERP_ANALYST.test(value) && !/\b(netsuite|sap)\b/i.test(value) && inUsa && isContractTitle(value) && staffableLevel) {
    return { service: 'IT Staffing' };
  }
  if (STAFFING_PLATFORM.test(value) && !/\b(cto|cio|chief|vp|vice president|head of)\b/i.test(value)) {
    if (!inUsa) return { service: null, note: 'Salesforce / ServiceNow / Fabric / enterprise apps: IT Staffing is USA only' };
    if (isContractTitle(value)) return { service: 'IT Staffing' };
    if (SALESFORCE_SERVICENOW.test(value)) return { service: null, note: 'Not on contract: IT Staffing is contract roles only' };
  }
  const pitch = RULES.find((rule) => rule.pattern.test(value))?.pitch || { service: 'Extended Team' };
  // A technical role on contract is IT Staffing in the USA (user, 2026-12-10),
  // unless it's one Amzur doesn't pitch at all (SAP, leadership, cybersecurity).
  if (pitch.service && inUsa && isContractTitle(value)) return { service: 'IT Staffing' };
  return pitch;
}

/** Hiring leads (IT Staffing, Extended / Offshore Extended Team) get a pitch per role. */
export const PITCHES_FOR_LOBS = new Set(['Staffing', 'Extended', 'Offshore']);

/** Forward Deployed Engineer titles ("Forward Deployed Engineering (FDE) Lead, AMER"). */
export const isFdeRole = (title: string) => /\bforward[- ]deployed\b|\bFDE\b/i.test(String(title || ''));
