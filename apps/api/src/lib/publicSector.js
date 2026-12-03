// Public-sector buyers (governments, councils, agencies, public health bodies,
// universities, official tenders) are not Amzur leads (decided 2026-12-01):
// they are skipped by the scan and hidden from the lists. Website enquiries
// are kept: someone contacted Amzur directly. Texas public bodies are kept too:
// they can buy from Amzur through its Texas DIR contracts (lib/texasDir.js,
// decided 2026-12-03). CommonJS so scripts and tests can use it.
const { PUBLIC_BODY, LARGE_PUBLIC_BODY } = require('./icp');
const { isTexasDirBuyer } = require('./texasDir');

// "agency" alone is too broad for names (a marketing agency is a business).
const PUBLIC_NAME = new RegExp(PUBLIC_BODY.source.replace('|agency|', '|'), 'i');
const PUBLIC_EXTRA = /\b(airports?|railways?|pension fund|social security|governor|mayor|nhs|state agency|federal agency|government agency|public (schools?|health|sector|library|hospital)|police|fire (department|service)|ministry|parliament|senate|legislature)\b/i;
// A tender / RFP headline about a government buyer ("UP AI Stack Tender Plans
// One AI Platform for All Departments", "Call tenders for ..., Tummala tells officials").
const PROCUREMENT = /\b(tenders?|rfps?|rfqs?|rfis?|bids?|procurement)\b/i;
const GOVERNMENT_TEXT = /\b(government|govt|ministry|minister|officials|departments|state[- ]run|municipal|public sector|county|council)\b/i;
// LinkedIn industries of public bodies.
const GOVERNMENT_INDUSTRY = /\b(government administration|government relations|public policy|public safety|armed forces|law enforcement|legislative offices|executive offices|international affairs|military)\b/i;

// Churches, religious bodies and non-profits (2026 MQL sheet: Parklands
// Baptist Church, ACK Diocese of Nakuru): not Amzur buyers.
const NON_PROFIT_NAME =
  /\b(church|churches|diocese|parish|cathedral|mosque|synagogue|ministries|baptist|anglican|catholic|methodist|presbyterian|pentecostal|lutheran|evangelical|religious|non-?profit|charity|charitable trust)\b/i;
const NON_PROFIT_INDUSTRY = /\b(religious institutions|non-?profit organi[sz]ations|civic (and|&) social organi[sz]ations|philanthropic fundraising services|philanthropy)\b/i;

/**
 * @param {{ name?: string, industry?: string|null, linkedinIndustry?: string|null, tender?: boolean, leadType?: string, title?: string, location?: string }} lead
 * @returns {string|null} why the lead is public sector (and not a lead), or null
 */
function publicSectorReason(lead = {}) {
  const reason = publicSectorKind(lead);
  // A Texas public body buys through Amzur's DIR contracts. Churches and non-profits stay out.
  if (reason && reason !== 'church / non-profit' && isTexasDirBuyer(lead)) return null;
  return reason;
}

function publicSectorKind({ name = '', industry = null, linkedinIndustry = null, tender = false, leadType, title = '' } = {}) {
  if (leadType === 'inbound_form') return null;
  if (tender) return 'official public tender';
  if (industry === 'Public Sector') return 'public sector';
  if (LARGE_PUBLIC_BODY.test(name) || PUBLIC_NAME.test(name) || PUBLIC_EXTRA.test(name)) return 'public body';
  if (GOVERNMENT_INDUSTRY.test(String(linkedinIndustry || ''))) return 'government';
  if (NON_PROFIT_NAME.test(name) || NON_PROFIT_INDUSTRY.test(String(linkedinIndustry || ''))) return 'church / non-profit';
  if (leadType !== 'linkedin_post' && PROCUREMENT.test(title) && GOVERNMENT_TEXT.test(title)) return 'government tender';
  return null;
}

/** The same check for a saved lead row. */
function leadPublicSectorReason(lead) {
  const s = (lead && lead.signals) || {};
  return publicSectorReason({
    name: lead.companyName || '',
    industry: lead.industry,
    linkedinIndustry: s.company && s.company.linkedinIndustry,
    tender: !!s.tender,
    leadType: s.leadType,
    title: [s.sourceTitle, s.requirement && s.requirement.headline].filter(Boolean).join(' '),
    location: [s.location, lead.hq].filter(Boolean).join(' '),
  });
}

module.exports = { publicSectorReason, leadPublicSectorReason, NON_PROFIT_NAME, NON_PROFIT_INDUSTRY };
