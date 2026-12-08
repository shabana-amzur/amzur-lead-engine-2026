// Public-sector buyers (governments, councils, agencies, public health bodies,
// universities, official tenders) are not Amzur leads (decided 2026-12-01):
// they are skipped by the scan and hidden from the lists. Website enquiries
// are kept: someone contacted Amzur directly. US public bodies are kept too
// (user, 2026-12-08: "allow ALL US public bodies"; until then only Texas ones,
// which can buy through Amzur's Texas DIR contracts, lib/texasDir.js). Public
// bodies outside the USA stay out. CommonJS so scripts and tests can use it.
const { PUBLIC_BODY, LARGE_PUBLIC_BODY } = require('./icp');
const { isTexasDirBuyer } = require('./texasDir');
const { US_STATES, classifyGeography } = require('./geography');

// "agency" alone is too broad for names (a marketing agency is a business).
const PUBLIC_NAME = new RegExp(PUBLIC_BODY.source.replace('|agency|', '|'), 'i');
// Public pension / retirement systems (Pennsylvania SERS, flagged 2026-12-06):
// "Retirement System", "State Employees", and the usual abbreviations.
const PUBLIC_EXTRA = /\b(airports?|railways?|pension fund|(public |state |municipal |county |teachers'? |employees'? )?retirement (system|board|fund)|(state|public|municipal|county) employees'?|sers|psers|pers|calpers|calstrs|strs|opers|ipers|lacera|social security|governor|mayor|nhs|state agency|federal agency|government agency|public (schools?|health|sector|library|hospital)|police|fire (department|service)|ministry|parliament|senate|legislature)\b/i;
// A tender / RFP headline about a government buyer ("UP AI Stack Tender Plans
// One AI Platform for All Departments", "Call tenders for ..., Tummala tells officials").
const PROCUREMENT = /\b(tenders?|rfps?|rfqs?|rfis?|bids?|procurement)\b/i;
// Schools, towns and villages too: "... Request for Proposals - Harlem Unit School District 122 Bid & RFP" (2026-12-07).
const GOVERNMENT_TEXT = /\b(government|govt|ministry|minister|officials|departments|state[- ]run|municipal|public sector|county|council|school district|unit school|unified school|school board|public schools?|city of|village of|town of|township)\b/i;
// LinkedIn industries of public bodies.
const GOVERNMENT_INDUSTRY = /\b(government administration|government relations|public policy|public safety|armed forces|law enforcement|legislative offices|executive offices|international affairs|military)\b/i;

// A US state named as the buyer: "New York State", "State of Ohio",
// "Commonwealth of Virginia", "Texas" (exact names only: "New York State
// Electric & Gas" is a utility company). Added 2026-12-03.
const STATE_GOVERNMENT = new RegExp(
  `^(the )?((state|commonwealth) of )?(${US_STATES.join('|')})( state)?( government| govt)?$`,
  'i'
);
// Government websites: .gov, .gov.uk, .gouv.fr, .gob.mx, .govt.nz, .gc.ca,
// state / county / city .us domains, and universities (.edu, .ac.uk).
const GOVERNMENT_SITE = /(\.(gov|gouv|gob|govt|gv|gc|edu|ac)(\.[a-z]{2})?|(^|\.)(state|co|ci|city|county|k12)\.([a-z-]+\.)?[a-z]{2}\.us)$/i;
// News sites about government buying: their stories are about public buyers.
const GOVERNMENT_PUBLISHER =
  /\b(govtech|government technology|statescoop|fedscoop|route fifty|nextgov|gcn|meritalk|federal news network|govconwire|executivegov|washington technology|fcw|american city (and|&) county|governing)\b/i;
// A company, not a public body: the old keyword classifier (removed 2026-12-01)
// tagged government contractors "Public Sector" (Noctua Technology, Freedom
// Technology Solutions Group, 2026-12-08). A company name or a business LinkedIn
// industry outweighs that tag; an official tender's buyer keeps it.
const COMPANY_NAME = /\b(inc|llc|l\.l\.c|ltd|limited|corp|corporation|plc|gmbh|technology|technologies|solutions|consulting|consultants|group|software|labs|partners|holdings)\b/i;
const BUSINESS_INDUSTRY = /\b(information technology|it services|software|computer|staffing|recruiting|consulting|defen[cs]e and space)\b/i;
function publicSectorIndustry({ name = '', industry = null, linkedinIndustry = null, tender = false } = {}) {
  if (industry !== 'Public Sector') return false;
  return tender || !(COMPANY_NAME.test(name) || BUSINESS_INDUSTRY.test(String(linkedinIndustry || '')));
}
// A public college or school by name ("University of Texas", "Ohio State
// University", "Texas A&M", "Austin Community College", "SUNY Albany", a school
// district). "Higher education" or a .edu address alone doesn't make a body
// public: private universities and education non-profits (ITHAKA, 2026-12-08)
// are non-profits. They stay out, except for an education ERP RFP.
const PUBLIC_EDUCATION = new RegExp(
  `\\b(public (universit(y|ies)|schools?)|state universit(y|ies)|state colleges?|community colleges?|technical colleges?|suny|cuny|school districts?|unit school|unified school|independent school district|isd|board of education|university of (${US_STATES.join('|')})|(${US_STATES.join('|')}) (state |a&m |tech )?universit(y|ies)|(${US_STATES.join('|')}) (a&m|tech))\\b`,
  'i'
);
const PRIVATE_COLLEGE = 'private college / university (non-profit)';

const hostOf = (url) => String(url || '').replace(/^[a-z]+:\/\//i, '').split(/[/?#:]/)[0].toLowerCase();

// Churches, religious bodies and non-profits (2026 MQL sheet: Parklands
// Baptist Church, ACK Diocese of Nakuru): not Amzur buyers.
const NON_PROFIT_NAME =
  /\b(church|churches|diocese|parish|cathedral|mosque|synagogue|ministries|baptist|anglican|catholic|methodist|presbyterian|pentecostal|lutheran|evangelical|religious|non-?profit|charity|charitable trust)\b/i;
// A public agency the company profile describes as one, though its name doesn't say so
// (user, 2026-12-08, Clean Power Alliance of Southern California: "a Community Choice
// Aggregator set up as a Joint Powers Authority ... a not-for-profit public agency").
const PUBLIC_AGENCY_DESCRIPTION =
  /\b(joint powers (authority|agency)|community choice aggregat(or|ion)|(is|as) an? ([\w-]+ ){0,3}public (agency|authority|utility)|special district|municipal utility district|public utility district)\b/i;
const NON_PROFIT_INDUSTRY = /\b(religious institutions|non-?profit organi[sz]ations|civic (and|&) social organi[sz]ations|philanthropic fundraising services|philanthropy)\b/i;

/**
 * @param {{ name?: string, industry?: string|null, linkedinIndustry?: string|null, aiIndustry?: string|null, website?: string|null, publisher?: string|null, tender?: boolean, leadType?: string, title?: string, location?: string }} lead
 * @returns {string|null} why the lead is public sector (and not a lead), or null
 */
// Education ERP RFPs are leads (user, 2026-12-07: "show education RFPs from
// now on", then "take only ERP related", after Harlem Unit School District
// 122's ERP RFP): a school district, school, school board, college or
// university asking for proposals for an ERP / finance / HR / payroll system,
// in any target region. Other education RFPs and public bodies outside the USA
// stay out. Only RFPs / tenders: a university's job posting or news
// story is not one.
const EDUCATION_BUYER =
  /\b(school districts?|unit school|unified school|independent school district|isd|school boards?|board of education|public schools?|schools?|community colleges?|colleges?|universit(y|ies)|polytechnic|k-?12)\b/i;
const RFP_TITLE = /\b(rfps?|rfqs?|rfis?|tenders?|bids?|request for (proposals?|quotes?|quotations?|qualifications|information)|solicitation|procurement)\b/i;

const ERP_NEED =
  /\b(erp|enterprise resource planning|netsuite|sap|s\/4 ?hana|dynamics 365|business central|workday|peoplesoft|oracle (financials|cloud erp|fusion|e-?business)|tyler munis|munis|skyward|financial (management )?(system|software|solution)s?|finance (system|software)|accounting (system|software)|payroll (system|software|solution)|hr(is)?\s*(\/|and|&)\s*payroll|human (resources|capital) (management |information )?system|hris|hcm|business office software)\b/i;

/** An ERP RFP / tender whose buyer is a school, district, college or university. */
function isEducationRfp({ name = '', title = '', tender = false, rfp = false, lob = null } = {}) {
  if (!EDUCATION_BUYER.test(`${name} ${title}`)) return false;
  if (!(tender || rfp || RFP_TITLE.test(title))) return false;
  return lob === 'ERP' || ERP_NEED.test(title);
}

// A US government web address: "spearfish.gov", "osc.ct.gov", "co.hays.tx.us"
// (other countries' are "gov.in", "gov.uk"). ".mil" is defence (lib/defense.js).
const US_GOVERNMENT_HOST = /\.(gov|us)$/;

/**
 * Whether a body is in the USA: its region, else its location or name ("North
 * Carolina", "Houston, TX"), a US government web address, or a Texas public body.
 * A region outside the USA decides it.
 */
function inUsa({ region = null, location = '', name = '', title = '', website = null, url = null } = {}) {
  if (region === 'USA') return true;
  if (region && region !== 'Unknown') return false;
  if ([website, url].some((address) => US_GOVERNMENT_HOST.test(hostOf(address)))) return true;
  if (classifyGeography({ text: `${location || ''} ${name || ''}` }).region === 'USA') return true;
  return isTexasDirBuyer({ name, title, location });
}

function publicSectorReason(lead = {}) {
  const reason = publicSectorKind(lead);
  // Churches and non-profits stay out everywhere; non-profit colleges unless it's an education ERP RFP.
  if (!reason || reason === 'church / non-profit') return reason;
  if (reason === PRIVATE_COLLEGE) return isEducationRfp(lead) ? null : reason;
  if (isEducationRfp(lead) || inUsa(lead)) return null;
  return reason;
}

/** A reason that keeps a lead out wherever it is: a church / non-profit or a non-profit college. */
function nonProfitReason(reason) {
  return reason === 'church / non-profit' || reason === PRIVATE_COLLEGE;
}

/** A public body in the USA (a buyer since 2026-12-08), e.g. for the ICP size check. */
function isUsPublicBody(lead = {}) {
  const kind = publicSectorKind(lead);
  return !!kind && kind !== 'church / non-profit' && kind !== PRIVATE_COLLEGE && inUsa(lead);
}

function publicSectorKind({ name = '', industry = null, linkedinIndustry = null, aiIndustry = null, website = null, publisher = null, tender = false, leadType, title = '', description = '' } = {}) {
  if (leadType === 'inbound_form') return null;
  if (tender) return 'official public tender';
  if (publicSectorIndustry({ name, industry, linkedinIndustry, tender })) return 'public sector';
  // A university or college not named as a public one ("Harvard University") is a non-profit college.
  if (/\b(universit(y|ies)|colleges?)\b/i.test(name) && !PUBLIC_EDUCATION.test(name) && !LARGE_PUBLIC_BODY.test(name)) return PRIVATE_COLLEGE;
  if (PUBLIC_EDUCATION.test(name)) return 'public college / school';
  if (LARGE_PUBLIC_BODY.test(name) || PUBLIC_NAME.test(name) || PUBLIC_EXTRA.test(name)) return 'public body';
  if (STATE_GOVERNMENT.test(String(name).trim())) return 'state government';
  if (PUBLIC_AGENCY_DESCRIPTION.test(String(description || '')) && !COMPANY_NAME.test(name)) return 'public agency';
  if (/\.edu$/.test(hostOf(website)) && !PUBLIC_EDUCATION.test(name)) return PRIVATE_COLLEGE;
  if (GOVERNMENT_SITE.test(hostOf(website))) return `public body (${hostOf(website)})`;
  if (GOVERNMENT_INDUSTRY.test(String(linkedinIndustry || ''))) return 'government';
  const aiKind = String(aiIndustry || '').replace(/^[^:]*:/, '');
  if (/\b(government|public (sector|administration)|municipal|public university)\b/i.test(aiKind)) return 'government';
  // Higher education is public only for a public university; otherwise a non-profit college.
  if (/\bhigher education\b/i.test(`${aiKind} ${linkedinIndustry || ''}`) && !COMPANY_NAME.test(name)) {
    return PUBLIC_EDUCATION.test(name) ? 'public university' : PRIVATE_COLLEGE;
  }
  if (leadType !== 'linkedin_post' && publisher && GOVERNMENT_PUBLISHER.test(publisher)) return `government news (${publisher})`;
  // The profile's own industry counts too when LinkedIn's is missing (Wikimedia
  // Foundation: "non-profit organization supporting Wikipedia", 2026-12-08).
  if (NON_PROFIT_NAME.test(name) || NON_PROFIT_INDUSTRY.test(String(linkedinIndustry || '')) || NON_PROFIT_INDUSTRY.test(aiKind) || /\bnon-?profit (organi[sz]ation|foundation|institution)\b/i.test(aiKind)) return 'church / non-profit';
  if (leadType !== 'linkedin_post' && PROCUREMENT.test(title) && GOVERNMENT_TEXT.test(title)) return 'government tender';
  return null;
}

/** The same check for a saved lead row. */
/** A saved lead row in the shape the checks above take. */
function leadFields(lead) {
  const s = (lead && lead.signals) || {};
  return {
    name: lead.companyName || '',
    industry: lead.industry,
    linkedinIndustry: s.company && s.company.linkedinIndustry,
    aiIndustry: s.company && s.company.aiIndustry,
    description: (s.company && s.company.description) || '',
    website: (s.company && s.company.website) || lead.website || null,
    publisher: ((s.requirement && s.requirement.facts) || []).find((fact) => fact && fact.label === 'Published by')?.value || null,
    tender: !!s.tender,
    rfp: !!s.rfp,
    lob: lead.lob,
    leadType: s.leadType,
    title: [s.sourceTitle, s.requirement && s.requirement.headline].filter(Boolean).join(' '),
    location: [s.location, lead.hq].filter(Boolean).join(' '),
    region: s.geography || null,
    url: s.tavilyUrl || null,
  };
}

function leadPublicSectorReason(lead) {
  return publicSectorReason(leadFields(lead));
}

/** inUsa for a saved lead. */
function leadInUsa(lead) {
  return inUsa(leadFields(lead));
}

/** isEducationRfp for a saved lead. */
function leadIsEducationRfp(lead) {
  return isEducationRfp(leadFields(lead));
}

module.exports = { publicSectorIndustry, nonProfitReason, publicSectorReason, leadPublicSectorReason, inUsa, leadInUsa, isUsPublicBody, leadFields, isEducationRfp, leadIsEducationRfp, NON_PROFIT_NAME, NON_PROFIT_INDUSTRY };
