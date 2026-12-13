// IT Staffing leads: companies hiring IT people on contract (they need
// contractors, which Amzur's IT Staffing supplies). Judged on the job title,
// so "government contractor" or "permanent contract" in the job text doesn't
// count. CommonJS so scripts and tests can use it.

const CONTRACT_ROLE_TITLE =
  /\b(contract|contractor|contract[- ]to[- ]hire|c2h|fixed[- ]term|temporary|temp|freelance|consultant \(contract\))\b/i;
// Not a contract IT role even though the title says "contract".
const NOT_CONTRACT_ROLE =
  /\b(contract (manager|management|administrator|specialist|analyst|negotiator|attorney|lawyer|counsel)|contracts? (officer|lead)|government contractor|permanent contract|student worker|intern(ship)?)\b/i;

/** True when a job title is an IT role offered on contract / contract-to-hire. */
function isContractRole(title) {
  const value = String(title || '');
  return CONTRACT_ROLE_TITLE.test(value) && !NOT_CONTRACT_ROLE.test(value);
}

// IT work: engineer / developer / QA / data / cloud titles are IT on their own;
// generic titles (Project Manager, Business Analyst) need IT in the job text.
// DISHER's "Project Manager - Contract" ran equipment installs on a factory
// floor: not an IT role.
// Forward Deployed Engineers build and deploy the company's software at its
// customers (user, 2026-12-07: "fetch opportunities where people are hiring
// Forward Deployed Engineers in software").
const IT_TITLE =
  /\b(forward[- ]deployed|software|developer|programmer|engineer(ing)? (software|data|cloud|devops|qa|test|platform|security|network|site reliability)|(qa|test|data|cloud|devops|network|platform|systems|salesforce|servicenow|netsuite|sap|erp|crm|java|\.net|python|full[- ]?stack|front[- ]?end|back[- ]?end|mobile|ios|android|web|ai|ml|machine learning|infrastructure|product|firmware|embedded) (engineer|developer|analyst|architect|administrator|consultant|specialist|lead)|sre|dba|database|scrum master|site reliability|sdet|mlops|(qa|quality assurance|test) automation|analytics engineer|full[- ]?stack|\.net|netsuite|suitescript|salesforce|servicenow|sap|dynamics 365)\b/i;
// Amzur's product engineering stack (amzur.com/software-solutions/
// digital-product-engineering, "The Stack We Build Products On", read
// 2026-12-10): React, Next.js, Node.js, Python, Java, .NET, AWS, Azure,
// Kubernetes, Docker, PostgreSQL, MongoDB, OpenAI, Google Gemini, Anthropic
// Claude, RAG pipelines, GitHub Copilot, Playwright. A title that names one of
// them with an engineering role is an IT role ("Node.js Engineer", ".NET
// Engineer", "LLM Engineer", "Kubernetes Engineer", "Playwright Automation
// Engineer"). "\b.net" needs no word before the dot, so it is matched apart.
// The IT Staffing skill families (Amzur IT Staffing slide "Focused expertise,
// not a claim to cover everything", user, 2026-12-11): Microsoft Fabric /
// Databricks, data engineering and platforms (Snowflake, Spark, dbt, ETL,
// Power BI, Tableau, Informatica), integration (MuleSoft, Boomi, APIs) and
// enterprise application specialists (Dynamics 365, Workday, Oracle Fusion /
// EBS; SAP stays out, NetSuite roles stay ERP hiring signals). SharePoint and
// Ruby on Rails from Amzur's IT job ad (user, 2026-12-11).
const STACK_WORD =
  /(^|[^\w])(\.net|asp\.net)\b|\b(react(\.?js)?|next\.?js|node(\.?js)?|typescript|javascript|python|java|aws|azure|kubernetes|k8s|docker|postgres(ql)?|mongo(db)?|openai|gemini|claude|llm|genai|gen ai|generative ai|rag|agentic ai|ai agents?|copilot|playwright|selenium|cypress|databricks|snowflake|spark|pyspark|dbt|etl|elt|power ?bi|tableau|informatica|bi|business intelligence|data warehouse|mule ?soft|boomi|api|integrations?|dynamics( 365)?|d365|workday|oracle( (fusion|ebs|e-business suite|cloud|hcm|erp|apex|pl\/sql))?|pl\/sql|sharepoint|ruby|rails|ruby on rails|ror)\b/i;
const STACK_ROLE = /\b(engineer|developer|programmer|architect|administrator|admin|dba|specialist|consultant|lead|sdet|analyst)\b/i;
const stackRole = (title) => STACK_WORD.test(title) && STACK_ROLE.test(title);
// Office tools a job uses, not IT work it does.
const TOOL_USE =
  /\b((project management|gantt chart|scheduling|office|presentation|spreadsheet|accounting|crm|erp|ehr|emr|lims|ticketing)\s+(software|systems?|tools?|platforms?)|(familiarity|experience|proficiency|proficient|comfortable|knowledge) (with|in|of) [\w ,/&-]{0,60}?(netsuite|salesforce|sap|erp|crm|ehr|jira|smartsheet|software))\b/gi;
const IT_CONTEXT =
  /\b(software|saas|application|platform|cloud|aws|azure|gcp|devops|data (platform|warehouse|pipeline|engineering)|salesforce|servicenow|netsuite|sap|erp|crm|ehr|api|cio|cto|it (project|systems|infrastructure|department|team)|govramp|fedramp|soc ?2|hipaa|agile|sprint|jira)\b/i;

// Internships and student / new-grad roles aren't staffing opportunities, nor
// "General Application" / talent-pool postings (no role at all), such as Scale
// AI's "NeurIPS 2026 - Job Application".
const NOT_STAFFABLE = /\b(intern|internship|student|new grad|graduate program|apprentice(ship)?|co-op|general application|open application|general interest|talent (pool|community|network)|future opportunities|job application)\b/i;

// Sales, marketing, product management, HR, finance, legal and hardware roles
// aren't IT roles even when the title names a platform ("Head of Sales - Data
// and Platform Solutions", "Principal Product Manager, Payroll Platform",
// "Electrical Systems Engineer"), nor CRM marketing managers who run email and
// SMS campaigns (Quince's "Manager, CRM Category Expansion", 2026-12-08).
// Finance review (2026-12-08): product specialists / consultants are product
// experts in sales (CAIS's "Capital Markets Product Specialist"), partner and
// customer success managers look after accounts even at a software company
// (OneStream's "Partner Success Manager (CPM/EPM Software)"), and e-learning
// developers write training courses ("AI eLearning Developer").
// Funded-company review (2026-12-08): developer relations / media leads write
// content (DatologyAI's "AI Developer Experience & Media Lead"); security
// leads are cybersecurity (Petual); CPU / silicon validation is chip testing
// (Nuvacore); auditors aren't IT, forward deployed or not (Petual's
// "Forward Deployed Auditor").
// Nor are CAD / CAM roles: Amzur doesn't do CAD / CAM or CNC work and has no
// experience in it (user, 2026-12-07). RE:BUILD's "CNC Programmer" and
// "Systems Engineer - CAD" and Pacific Fusion's "Principal CAD Systems
// Engineer - Creo" were being counted as open IT roles.
const CAD_CAM_TITLE =
  /\b(cad|cam|cad\/cam|cnc|cae\/cad|solidworks|autocad|auto cad|creo|catia|mastercam|siemens nx|nx cam|fusion 360|g-code|draft(er|ers|sman|sperson|ing))\b/i;
// Engineering roles that aren't IT work Amzur supplies (user, 2026-12-08,
// Panthalassa: 7 of its 9 "IT roles" were these): security engineers
// (Amzur doesn't do cybersecurity), office / corporate network engineers
// (network hardware; cloud network engineers stay IT), hardware integration and test engineers ("Integrated Test
// Engineer": hardware-in-the-loop testing of an ocean device), and power /
// electrical infrastructure engineers. Also control systems / instrumentation
// (operational technology running a plant or machine) and embedded / firmware
// engineers (circuit boards and device firmware; the lead page already gives
// them no Amzur pitch): Thea Energy, Xcimer Energy, Kairos Power (2026-12-08).
// Manufacturing review (2026-12-08): controls software engineers program
// machines (Diamond Foundry's CNC lasers and CVD reactors), robotics software
// is motion planning and robot control (Bright Machines; robotic process
// automation stays IT), and security leadership (CISO, information /
// application security, detection & response) is cybersecurity.
const NOT_IT_ENGINEERING_TITLE =
  /\b((application|infrastructure|information|cyber|network|cloud|product|offensive|corporate|enterprise) ?security (engineer|analyst|architect|specialist|lead)|security (engineer|analyst|architect|operations)|appsec|infosec|cyber ?security|penetration tester|pen ?tester|soc analyst|(?<!cloud )network (engineer|administrator|technician|architect)|integrated test|integration (and|&) test|i&t|hardware[- ]in[- ]the[- ]loop|hil|test (technician|operator)|power (infrastructure|systems|electronics|engineer|plant|generation)|substation|high[- ]voltage|control systems? (engineer|architect|lead)|plant control|controls? and integration|i&c|ic&e|instrumentation|scada|plc|embedded (engineer|systems engineer|software engineer|developer)|firmware( design| qa| test)? (engineer|developer)|fpga|controls? software engineer|robotics(?! process)|ciso|information security|application security|detection (&|and) response|(head of |director,? |manager,? )?security (lead|manager|director)|head of security|(cpu|gpu|silicon|chip|asic|soc) (software )?(validation|verification)|(pre|post)[- ]silicon|asic|rtl (design|engineer)|verilog|physical design)\b/i;
const NOT_IT_TITLE =
  /\b(sales|account (executive|manager|director)|business development|partnerships?|marketing|growth|recruit(er|ing)|talent|people (partner|operations)|hr|human resources|(?<!(dynamics 365|dynamics|d365|oracle|oracle fusion|workday) )finance|financial|accountant|accounting|payroll specialist|fp&a|fp and a|financial planning|legal|counsel|attorney|paralegal|(?<!(engineer|developer),? )(customer|partner|client) success|customer support|product manager|developer relations|devrel|developer advocate|media (lead|manager|producer|specialist)|auditor|audit (manager|lead|senior|associate)|product (specialist|consultant|lead)\b(?! engineer)|e-?learning|instructional design|learning (experience|content) (designer|developer)|product marketing|program manager|designer|design lead|ux researcher|user research|field cto|crm\s*(&|and|\+)?\s*lifecycle|crm (category|campaign|marketing)|lifecycle (marketing|manager)|(manager|director|head),? (of )?crm|electrical|mechanical|hardware|manufacturing(?! (systems|software|execution|it|data))|technician|controls engineer|field engineer)\b/i;

// "Systems Engineer" and "Test Engineer" with nothing saying software, QA, IT or
// cloud mean different jobs: at a fusion, nuclear, space or plant-automation
// company they engineer the physical system (requirements, architecture,
// hardware validation); at Cloudflare a "Systems Engineer" writes Go and Rust.
// Judged on the job text: two or more hardware words, and more of them than
// software words (Thea, Kairos, Proconex 2026-12-08; Cloudflare stays IT).
const BARE_ENGINEERING_TITLE =
  /^((senior|sr\.?|staff|lead|principal|junior|jr\.?|associate)\s+)*(systems|test|integration|verification) engineer(\s+(i{1,3}|iv|[1-4]))?(\s*[,\-\u2013(].*)?$/i;
const HARDWARE_WORDS =
  /\b(hardware|plant|reactor|stellarator|fusion|laser|electrical|mechanical|requirements traceability|mbse|model-based systems|pcb|high voltage|commissioning|spacecraft|satellite|aircraft|vehicle|subsystem|test articles?|hardware-in-the-loop)\b/gi;
const SOFTWARE_WORDS = /\b(software|golang|go|rust|python|java|kubernetes|linux|apis?|distributed systems|backend|cloud|c\+\+|typescript|sql)\b/gi;
const distinct = (text, pattern) => new Set((String(text || '').match(pattern) || []).map((word) => word.toLowerCase())).size;

/** An engineering title that, read with its job text, is hardware / plant work, not IT. */
function hardwareRole(title, jobText = '') {
  if (!BARE_ENGINEERING_TITLE.test(String(title || '').trim())) return false;
  const hardware = distinct(jobText, HARDWARE_WORDS);
  return hardware >= 2 && hardware > distinct(jobText, SOFTWARE_WORDS);
}

function isItRole(title, jobText = '') {
  if (NOT_STAFFABLE.test(String(title || ''))) return false;
  if (NOT_IT_TITLE.test(String(title || '')) || CAD_CAM_TITLE.test(String(title || '')) || NOT_IT_ENGINEERING_TITLE.test(String(title || ''))) return false;
  if (IT_TITLE.test(String(title || '')) || stackRole(String(title || ''))) return true;
  if (IT_CONTEXT.test(String(title || ''))) return true;
  // A generic title ("Project Manager") is IT only when the job text shows it in
  // two or more ways. Using office tools doesn't count: Legend Biotech's clinical
  // project manager ("Gantt chart software") and BioAgilytix's lab project
  // manager ("project management software", "familiarity with NetSuite") were
  // counted as IT roles (2026-12-08).
  const text = String(jobText || '').replace(TOOL_USE, ' ');
  return new Set((text.match(new RegExp(IT_CONTEXT.source, 'gi')) || []).map((word) => word.toLowerCase())).size >= 2;
}

// IT services, consulting and staffing firms hire contractors for their own
// clients: competitors, not buyers (CreateFuture, an "IT Services and IT
// Consulting" firm hiring a contract cloud engineer).
const SERVICES_FIRM_INDUSTRY = /\b(it services|it consulting|information technology (&|and) services|outsourcing|offshoring|staffing|recruiting|human resources services)\b/i;
function isServicesFirm(industry) {
  return SERVICES_FIRM_INDUSTRY.test(String(industry || ''));
}

// IT Staffing is contract roles only (head of IT staffing, via the user,
// 2026-12-09: "focus only contract staffing, not on full time roles"). Before
// this, US full-time IT roles were IT Staffing leads too. A posting is a
// contract role when its title says so, its job-board type says so
// ("Contractor", "Temporary", "Fixed-term"), or its text names a contract
// term ("contract-to-hire", "6-month contract", "W2 contract"). "Contract
// role" alone isn't enough: "a full-time role, not a contract role".
// Project-based and consulting engagements count as contract work (2026-12-13).
const CONTRACT_TYPE = /\b(contract|contractor|contract[- ]to[- ]hire|temporary|temp|fixed[- ]term|freelance|project[- ]based|consulting)\b/i;
const CONTRACT_TERMS =
  /\b(contract[- ]to[- ]hire|c2h|\d+\s*(-|to)?\s*(\d+\s*)?[- ]?months?\s+(contract|assignment|engagement)|contract (assignment|engagement)|(w-?2|1099|corp[- ]to[- ]corp|c2c) contract|temporary (assignment|role|position)|freelance (role|position|contract|engagement|basis)|project[- ]based (role|position|contract|engagement|work|basis)|part[- ]time (contract|consulting|engagement)|consulting (engagement|contract|basis))\b/i;

/**
 * True when a job posting is a contract role.
 * @param {{ title?: string, facts?: { label: string, value: string }[], text?: string }} posting
 */
function contractPosting({ title, facts, text } = {}) {
  if (isContractRole(title)) return true;
  const type = (Array.isArray(facts) ? facts : []).find((fact) => fact && /^(type|employment( type)?|commitment)$/i.test(fact.label || ''));
  if (type && CONTRACT_TYPE.test(String(type.value || ''))) return true;
  return CONTRACT_TERMS.test(String(text || ''));
}

// IT Staffing leads are companies hiring Salesforce and ServiceNow people for
// themselves, contract or full-time (user, 2026-12-09: "We should focus
// companies who are trying to find or hire servicenow, salesforce developers,
// and pitch them"; end clients only, consultancies stay competitors), and
// Microsoft Fabric people (user, 2026-12-09: "add fabric technology role as
// well under IT staffing"). Amzur pitches contract / contract-to-hire
// developers. A posting counts when the title names the platform, or the
// posting names one platform at least twice (a "Business Analyst (Contract)"
// for a Salesforce team; a "Data Engineer" building on Microsoft Fabric).
// Other technical roles (software, Java, .NET, QA, data, DevOps, cloud, BA, IT
// PM) count too (user, 2026-12-10: "we can fetch all the technical roles which
// we fetched before for fulltime now we can fetch for contract roles"), and
// every IT Staffing role, platform or not, must be on contract (user,
// 2026-12-10: "no more full time jobs").
// Textile "Fabric Technologist" jobs don't match: only Microsoft Fabric and
// Fabric engineering titles do.
const FABRIC_TITLE = /\b(microsoft fabric|ms fabric|fabric (data )?(engineer|developer|architect|consultant|analyst|administrator|admin|specialist))\b/i;
// Databricks sits with Microsoft Fabric on the IT Staffing slide (user, 2026-12-11).
const STAFFING_PLATFORM_TITLE = /\b(salesforce|sfdc|servicenow|service now|(service|sales|marketing|commerce|experience) cloud|pardot|apex developer|itsm developer|databricks)\b/i;
const STAFFING_PLATFORMS = [/\b(salesforce|servicenow|service now)\b/gi, /\b(microsoft fabric|ms fabric|databricks)\b/gi];
const LEADERSHIP_TITLE = /\b(director|vp|vice president|head of|chief|cto|cio)\b/i;

/** True when a job posting is a Salesforce, ServiceNow, Microsoft Fabric or Databricks role. */
function staffingPlatformRole({ title, text } = {}) {
  const heading = String(title || '');
  // Leaders aren't staffed (Aledade's "Director, GTM Automation & AI Effectiveness").
  if (LEADERSHIP_TITLE.test(heading)) return false;
  if (STAFFING_PLATFORM_TITLE.test(heading) || FABRIC_TITLE.test(heading)) return true;
  return STAFFING_PLATFORMS.some((platform) => (String(text || '').match(platform) || []).length >= 2);
}

/**
 * True when a job posting is an IT Staffing lead: a technical role on contract
 * (user, 2026-12-10: "no more full time jobs"), Salesforce / ServiceNow /
 * Microsoft Fabric or any other IT role.
 */
// Cybersecurity analysts and Identity & Access Management people are IT
// Staffing roles on contract (user, 2026-12-11, from Amzur's IT job ad:
// "Cybersecurity Analysis", "Identity and Access Management development"; chose
// "staffing only"). Cybersecurity stays out everywhere else: isItRole still
// rejects security titles, so they never count as open IT roles for Extended
// Team, and cybersecurity projects stay out of scope.
const SECURITY_STAFFING_TITLE =
  /\b(cyber ?security|information security|infosec|(?<!social )security (operations )?(analyst|engineer|consultant|administrator|admin|architect)|soc (analyst|engineer)|identity (and|&) access( management)?|iam|identity (governance|management)|okta|sailpoint|cyberark|ping ?(identity|federate)|saviynt|forgerock|entra( id)?|azure ad|active directory)\b/i;
const SECURITY_STAFFING_ROLE = /\b(analyst|engineer|developer|specialist|consultant|administrator|admin|architect)\b/i;
const SECURITY_LEADERSHIP = /\b(ciso|chief|director|vp|vice president|head of|manager)\b/i;
/** A cybersecurity analyst / IAM title Amzur staffs on contract (not leadership). */
function securityStaffingRole(title) {
  const value = String(title || '');
  return SECURITY_STAFFING_TITLE.test(value) && SECURITY_STAFFING_ROLE.test(value) && !SECURITY_LEADERSHIP.test(value) && !NOT_STAFFABLE.test(value);
}

// SAP roles aren't staffed (SAP is not offered, user's choice on 2026-12-11 for
// the slide's "enterprise application specialists": Dynamics 365, Workday, Oracle).
const SAP_TITLE = /\bsap\b/i;
function staffingPosting(posting = {}) {
  if (!contractPosting(posting) || LEADERSHIP_TITLE.test(String(posting.title || ''))) return false;
  if (SAP_TITLE.test(String(posting.title || ''))) return false;
  return staffingPlatformRole(posting) || isItRole(posting.title, posting.text) || securityStaffingRole(posting.title);
}

/** The title, facts and text of a saved job lead, for contractPosting. */
function leadPosting(lead) {
  const s = (lead && lead.signals) || {};
  const req = s.requirement || {};
  return {
    title: req.headline || s.sourceTitle || '',
    facts: req.facts,
    text: [req.summary, ...(req.sections || []).flatMap((section) => [section.title, ...(section.bullets || [])]), s.searchContext].filter(Boolean).join('\n'),
  };
}

module.exports = { isContractRole, contractPosting, staffingPlatformRole, staffingPosting, leadPosting, isItRole, hardwareRole, isServicesFirm, CONTRACT_ROLE_TITLE, CAD_CAM_TITLE, securityStaffingRole };
