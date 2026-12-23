// IT services firms are not Amzur leads: IT services, consulting and staffing
// firms are competitors (decided 2026-12-03), and so are units of the big
// technology groups (Google, Microsoft ...). Software / SaaS / internet product
// companies ARE leads again (user, 2026-12-06: "we can consider SaaS
// companies", all of them, for job postings and project needs alike; this
// reverses the 2026-12-03 "remove IT and software development industries" for
// product companies).
// Checked on the company's LinkedIn industry, the AI's reading of what it sells
// (lib/companyIndustryAi.js), the eligibility agent's buyerKind, and how the
// company describes itself. Website enquiries (someone contacted Amzur) and
// LinkedIn asks (the asker's company isn't known) are not checked.
// CommonJS so scripts and tests can use it.

// LinkedIn industries of IT services / consulting firms. "Software Development"
// is not here: product companies (Gusto, MongoDB) and dev shops (Coderio) both
// use it, so the AI or the eligibility agent tells them apart.
const IT_SERVICES_LINKEDIN_INDUSTRY = /\b(it services|it consulting|information technology (&|and) services|information technology & services)\b/i;

// The company describing itself as an IT services / consulting / staffing business.
// Only the company's own description counts: job ads for any company mention
// "software engineering" or "IT services".
const IT_SERVICES_DESCRIPTION =
  /\b(it services (company|firm|provider|partner)|it consulting (company|firm)|managed (it )?service provider|managed it services|software (development|engineering) (company|firm|partner|services|provider|agency|shop)|(provides|delivers|offers) [\w\s,]{0,40}(software engineering|software development|it services|it solutions|it staffing|technology consulting)( services)?( to| for)|(partner|company|firm|provider) (for|in|of) [\w\s,]{0,40}software (engineering|development)|it (solutions|staffing) (company|firm|provider|partner)|technology (solutions|consulting) (company|firm|provider|partner)|digital (engineering|transformation) (company|firm|partner|agency|consultancy)|(nearshore|offshore) (software )?(development|engineering) (company|partner|services|team)|(technology|tech|it|digital|engineering|consulting) (firm|company|consultancy|partner|services company) speciali[sz]\w* in [\w\s,&/-]{0,80}?(digital transformation|enterprise (it )?solutions|it solutions|staff(ing| augmentation)|technology consulting)|(solutions|services|offerings|expertise) (spanning|across) [\w\s,&/-]{0,40}?digital transformation|(it|technology|tech) (staffing|recruitment|recruiting) (agency|firm|company|services|partner|provider)|staff(ing)? augmentation (services|company|firm|provider|partner))\b/i;
// The last four (user, 2026-12-23): IT staffing / consulting firms that describe
// themselves in general terms got past the wording above (Two95 International:
// "a leading global technology firm specializing in cutting-edge enterprise
// solutions spanning Digital Transformation, Cybersecurity, Edge Computing, Cloud
// and GenAI"). A "1099 / W2 / C2C" rate in a job ad is deliberately not a sign:
// end clients use it too, and "C2C accepted" shows a client that uses vendors.

/**
 * Why the lead's company is an IT services firm or a big-tech unit (a
 * competitor, not a buyer), or null. Software / SaaS product companies return null.
 * @param {{ industry?: string|null, signals?: any }} lead
 */
/** The eligibility check read the source and found a software / SaaS product company. */
function isSaasProduct(lead) {
  return ((lead && lead.signals) || {}).eligibility?.buyerKind === 'software_company';
}

function techCompanyReason(lead) {
  const s = (lead && lead.signals) || {};
  if (s.leadType === 'inbound_form' || s.leadType === 'linkedin_post' || s.addedManually) return null;
  const company = s.company || {};
  // The eligibility agent read the source (lib/eligibilityAgent.js, 2026-12-06).
  const kind = s.eligibility && s.eligibility.buyerKind;
  if (kind === 'it_services') return 'IT services / consulting firm (eligibility agent): a competitor';
  if (kind === 'big_tech') return 'part of a big technology group (eligibility agent)';
  const linkedinIndustry = company.linkedinIndustry || '';
  // LinkedIn files many SaaS product companies (Dropbox, Twilio, Samsara) under
  // "IT services": a SaaS product company, as the eligibility check read it from
  // the source, is kept whatever LinkedIn's label (user, 2026-12-08: "We want only
  // SaaS companies, which developed products ... keep those"). Other companies
  // with that label (Cologix, a data-centre company) stay hidden.
  if (IT_SERVICES_LINKEDIN_INDUSTRY.test(linkedinIndustry) && !isSaasProduct(lead)) return `IT services / consulting firm (LinkedIn: ${linkedinIndustry})`;
  if (company.aiIndustry && /^it services/i.test(company.aiIndustry)) return `IT services / consulting firm (${company.aiIndustry})`;
  const match = [company.description, company.linkedinDescription].filter(Boolean).join(' ').match(IT_SERVICES_DESCRIPTION);
  return match ? `IT services / consulting firm ("${match[0]}")` : null;
}

// Software / SaaS / internet product companies are not Extended Team
// opportunities (user, 2026-12-13, "Remove software saas companies, go with A"):
// they run large in-house engineering teams. They still count for other services.
// Also used for acquisition news (user, 2026-12-15: "fetch only those acquisition
// leads which are not in IT, if they are in IT, they will have software team").
// Signals, any one of which decides: the AI's reading, the eligibility check,
// the LinkedIn / Apollo industry, or the company's own description.
const SOFTWARE_LINKEDIN_INDUSTRY = /\b(software development|computer software|internet( marketplace platforms| publishing)?|technology,? information (and|&) (internet|media)|information technology (&|and) services|it services)\b/i;
const SOFTWARE_DESCRIPTION =
  /\b(saas|software[- ]as[- ]a[- ]service|(ai|software|cloud|data|api|developer|security|automation|analytics|intelligence|commerce|payments?|fintech|crypto|identity|privacy|sales|marketing|hr|payroll|customer experience|observability|devops|devsecops)[- ](platform|software)|(platform|app|software) (for|that helps|that lets)|open[- ]source|our (app|software|platform)|operating system for|(mobile|web) app|ai[- ](assisted|powered|driven|native|enabled|first) [\w ,&-]{0,60}?platform)\b/i;

/** Why the lead's company is a software / SaaS / internet product company, or null. */
function softwareCompanyReason(lead) {
  const s = (lead && lead.signals) || {};
  const company = s.company || {};
  if (company.aiIndustry && /^software/i.test(company.aiIndustry)) return `software / internet product company (${company.aiIndustry})`;
  if (s.eligibility && s.eligibility.buyerKind === 'software_company') return 'software / SaaS product company (eligibility check)';
  // LinkedIn's industry, and Apollo's (also LinkedIn's, saved later by the weekly lookups).
  for (const industry of [company.linkedinIndustry, s.apollo && s.apollo.company && s.apollo.company.industry]) {
    if (industry && SOFTWARE_LINKEDIN_INDUSTRY.test(industry)) return `software / internet company (LinkedIn: ${industry.replace(/\s*;\s*$/, '')})`;
  }
  const match = [company.description, company.linkedinDescription].filter(Boolean).join(' ').match(SOFTWARE_DESCRIPTION);
  return match ? `software / SaaS company ("${match[0]}")` : null;
}

// Small software companies count for Extended Team again (user, 2026-12-16,
// after reading Amzur's case studies: EVoke, Ascent OS, Trxade, Fluid Truck and
// the inventory-software clients are small software companies that bought a
// dedicated team). Large ones (GitLab, Coinbase: the 2026-12-13 scan) run big
// in-house teams and stay out, and so do those whose size isn't known.
const SMALL_SOFTWARE_EMPLOYEES = 1000;

/** Why a software company is no Extended Team opportunity (1,000+ employees or size unknown), or null. */
function extendedSoftwareReason(lead) {
  const reason = softwareCompanyReason(lead);
  if (!reason) return null;
  const s = (lead && lead.signals) || {};
  const employees = Number((s.company && s.company.employees) || (s.apollo && s.apollo.company && s.apollo.company.employees) || (lead && lead.employees)) || null;
  if (employees && employees < SMALL_SOFTWARE_EMPLOYEES) return null;
  return employees ? `${reason}, ${employees.toLocaleString('en-US')} employees` : `${reason}, size unknown`;
}

module.exports = { techCompanyReason, isSaasProduct, softwareCompanyReason, extendedSoftwareReason, SMALL_SOFTWARE_EMPLOYEES, IT_SERVICES_LINKEDIN_INDUSTRY };
