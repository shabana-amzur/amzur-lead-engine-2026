// IT and software companies are not Amzur leads (decided 2026-12-03): software
// product / SaaS / internet companies build their own software, and IT services
// and consulting firms are competitors. Checked on the company's LinkedIn
// industry, the lead's industry, and how the company describes itself.
// Website enquiries (someone contacted Amzur) and LinkedIn asks (the asker's
// company isn't known) are not checked. CommonJS so scripts and tests can use it.

// LinkedIn industries of software, internet and IT services companies.
const TECH_LINKEDIN_INDUSTRY =
  /\b(software development|it services|it consulting|information technology|computer software|technology, information and internet|computer and network security|computer networking|data infrastructure and analytics|internet (publishing|marketplace platforms)|computer games|desktop computing software|embedded software products|business intelligence platforms|mobile computing software|social networking platforms)\b/i;

// The company describing itself as a software / SaaS / platform / IT services business.
const TECH_SELF_DESCRIPTION =
  /\b(saas|software[- ]as[- ]a[- ]service|software (company|platform|startup)|(ai|data|cloud|developer|api|analytics|fintech|insurtech|e-?commerce|marketplace|security|cybersecurity) (platform|company|startup)|we build (software|a platform|the platform)|our (platform|app|software|product) (helps|lets|enables|powers)|is (a|an|the) [\w\s-]{0,40}(platform|app|software|marketplace) (for|that|to|used)|it services|it consulting|managed service provider|technology company|tech company)\b/i;

// Wording that is only telling in the company's own description (job ads for
// any company mention "cloud infrastructure" or "software engineering").
const TECH_COMPANY_DESCRIPTION =
  /\b((customer engagement|customer experience|data privacy|data management|commerce|developer|agentic|identity|payments?|retail media) (platform|infrastructure)|software (engineering|solutions|products) (company|firm|partner|services|provider)|(provides|delivers|offers) [\w\s,]{0,40}(software engineering|software development|it services|it solutions|it staffing|technology consulting|strategic consulting)|(partner|company|firm|provider) (for|in|of) [\w\s,]{0,40}software (engineering|development)|it (solutions|staffing) (company|firm|provider|partner)|technology (solutions|consulting) (company|firm|provider|partner)|digital infrastructure|web3|blockchain)\b/i;

// Companies in these industries stay leads even when their text mentions a
// platform (a hospital group's patient platform); their LinkedIn industry still counts.
const INDUSTRY_COMPANIES = new Set([
  'Pharma & Life Sciences', 'Medical Devices & Diagnostics', 'Healthcare', 'Insurance', 'Energy',
  'Manufacturing', 'Distribution & Wholesale', 'Retail & Consumer',
]);

// The exception (user, 2026-12-03): a software company that explicitly asks
// for an MVP / product-engineering / development partner stays a lead when its
// revenue is known to be over $10M. Funding news or hiring alone is not an ask.
const BUILD_PARTNER_ASK =
  /\b(looking for|seek(s|ing)?|need(s|ing)?|wants?|searching for|hir(e|es|ing)|engag(e|es|ing)|select(s|ing)?|recommend\w*|rfp|request for proposals?)\b[^.]{0,80}\b(mvp|minimum viable product|(product|software) (development|engineering) (partner|company|firm|agency|team|services)|development (partner|company|agency|firm|shop)|dev (partner|shop|agency|team)|engineering partner|technology partner|managed product team|outsourc\w+ (the )?(development|engineering))\b/i;
const MIN_REVENUE_FOR_ASK = 10e6;

/** Why a software company's lead is kept anyway (explicit build-partner ask, revenue over $10M), or null. */
function buildPartnerAsk(lead, text) {
  const s = (lead && lead.signals) || {};
  // A job advert ("join our software engineering team") is not an ask.
  if ((s.requirement && s.requirement.kind === 'job') || /greenhouse\.io|lever\.co|ashbyhq\.com|\/\/jobs\./i.test(s.tavilyUrl || '')) return null;
  const revenue = Number(lead.revenue ?? (s.company && s.company.revenue)) || 0;
  if (revenue <= MIN_REVENUE_FOR_ASK) return null;
  const match = String(text || '').match(BUILD_PARTNER_ASK);
  return match ? match[0] : null;
}

/**
 * Why the lead's company is an IT / software company, or null.
 * @param {{ industry?: string|null, signals?: any }} lead
 */
function techCompanyReason(lead) {
  const s = (lead && lead.signals) || {};
  if (s.leadType === 'inbound_form' || s.leadType === 'linkedin_post' || s.addedManually) return null;
  const company = s.company || {};
  const req0 = s.requirement || {};
  const askText = [s.sourceTitle, req0.headline, req0.summary, ...(req0.sections || []).flatMap((section) => section.bullets || [])].filter(Boolean).join('. ');
  if (buildPartnerAsk(lead, askText)) return null;
  // The eligibility agent read the source and found a software / IT / big-tech
  // company (2026-12-06): catches ones whose LinkedIn industry or saved
  // description doesn't say so (RapidAI under "Medical Equipment Manufacturing").
  const kind = s.eligibility && s.eligibility.buyerKind;
  if (kind === 'software_company' || kind === 'it_services' || kind === 'big_tech') {
    return `IT / software company (eligibility agent: ${kind.replace('_', ' ')})`;
  }
  const linkedinIndustry = company.linkedinIndustry || '';
  if (TECH_LINKEDIN_INDUSTRY.test(linkedinIndustry)) return `IT / software company (LinkedIn: ${linkedinIndustry})`;
  if (company.aiIndustry && /^(software|it services)/i.test(company.aiIndustry)) return `IT / software company (${company.aiIndustry})`;
  if (lead.industry === 'Technology') return 'IT / software company';
  if (INDUSTRY_COMPANIES.has(lead.industry)) return null;
  const req = s.requirement || {};
  const text = [
    company.description,
    company.linkedinDescription,
    req.summary,
    ...(req.sections || []).slice(0, 2).flatMap((section) => (section.bullets || []).slice(0, 4)),
    s.searchContext,
  ]
    .filter(Boolean)
    .join(' ');
  const match = text.match(TECH_SELF_DESCRIPTION) || [company.description, company.linkedinDescription].filter(Boolean).join(' ').match(TECH_COMPANY_DESCRIPTION);
  return match ? `IT / software company ("${match[0]}")` : null;
}

module.exports = { techCompanyReason, buildPartnerAsk, TECH_LINKEDIN_INDUSTRY };
