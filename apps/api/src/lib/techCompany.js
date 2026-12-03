// IT and software companies are not Amzur leads (decided 2026-12-03): software
// product / SaaS / internet companies build their own software, and IT services
// and consulting firms are competitors. Checked on the company's LinkedIn
// industry, the lead's industry, and how the company describes itself.
// Website enquiries (someone contacted Amzur) and LinkedIn asks (the asker's
// company isn't known) are not checked. CommonJS so scripts and tests can use it.

// LinkedIn industries of software, internet and IT services companies.
const TECH_LINKEDIN_INDUSTRY =
  /\b(software development|it services|it consulting|information technology|computer software|technology, information and internet|computer and network security|computer networking|data infrastructure and analytics|internet (publishing|marketplace platforms)|computer games|desktop computing software|embedded software products|business intelligence platforms|mobile computing software)\b/i;

// The company describing itself as a software / SaaS / platform / IT services business.
const TECH_SELF_DESCRIPTION =
  /\b(saas|software[- ]as[- ]a[- ]service|software (company|platform|startup)|(ai|data|cloud|developer|api|analytics|fintech|insurtech|e-?commerce|marketplace|security|cybersecurity) (platform|company|startup)|we build (software|a platform|the platform)|our (platform|app|software|product) (helps|lets|enables|powers)|is (a|an|the) [\w\s-]{0,40}(platform|app|software|marketplace) (for|that|to|used)|it services|it consulting|managed service provider|technology company|tech company)\b/i;

// Companies in these industries stay leads even when their text mentions a
// platform (a hospital group's patient platform); their LinkedIn industry still counts.
const INDUSTRY_COMPANIES = new Set([
  'Pharma & Life Sciences', 'Medical Devices & Diagnostics', 'Healthcare', 'Insurance', 'Energy',
  'Manufacturing', 'Distribution & Wholesale', 'Retail & Consumer',
]);

/**
 * Why the lead's company is an IT / software company, or null.
 * @param {{ industry?: string|null, signals?: any }} lead
 */
function techCompanyReason(lead) {
  const s = (lead && lead.signals) || {};
  if (s.leadType === 'inbound_form' || s.leadType === 'linkedin_post' || s.addedManually) return null;
  const company = s.company || {};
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
  const match = text.match(TECH_SELF_DESCRIPTION);
  return match ? `IT / software company ("${match[0]}")` : null;
}

module.exports = { techCompanyReason, TECH_LINKEDIN_INDUSTRY };
