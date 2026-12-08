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
  /\b(it services (company|firm|provider|partner)|it consulting (company|firm)|managed (it )?service provider|managed it services|software (development|engineering) (company|firm|partner|services|provider|agency|shop)|(provides|delivers|offers) [\w\s,]{0,40}(software engineering|software development|it services|it solutions|it staffing|technology consulting)( services)?( to| for)|(partner|company|firm|provider) (for|in|of) [\w\s,]{0,40}software (engineering|development)|it (solutions|staffing) (company|firm|provider|partner)|technology (solutions|consulting) (company|firm|provider|partner)|digital (engineering|transformation) (company|firm|partner|agency|consultancy)|(nearshore|offshore) (software )?(development|engineering) (company|partner|services|team))\b/i;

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

module.exports = { techCompanyReason, isSaasProduct, IT_SERVICES_LINKEDIN_INDUSTRY };
