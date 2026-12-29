// NetSuite leads: end users only (user, 2026-12-07, "NetSuite Lead Targeting –
// End-User Companies Only"). Amzur targets companies that run NetSuite for
// their own finance / operations, not companies that sell NetSuite services
// (implementation partners, NetSuite consultancies, development agencies,
// managed service providers). A company that does both is excluded.
//
//   provider    sells NetSuite / IT services: not fetched. The scan skips it
//               before saving; one recognised later is deleted
//               (scripts/remove-netsuite-providers.js, and after each scan).
//               Either way the company is remembered (SignalCheck) and skipped
//               by later scans.
//   end_user    uses NetSuite itself, with evidence: shown as a lead
//   unverified  can't tell yet: kept out of All leads, listed under
//               "Unverified NetSuite" until the company check or the team settles it
//
// Only NetSuite job postings and NetSuite web pages are checked: LinkedIn asks,
// RFPs and website enquiries come from the buyer itself, and other ERP
// platforms are unchanged. Free: reads what the lead already holds.
// CommonJS so scripts and tests can use it.

const { restoredByTeam, moveToNotRelevant } = require('./notRelevant');
const { NETSUITE_TITLE } = require('./netsuiteHiring');
const { competitorByName } = require('./competitors');
const { isServicesFirm } = require('./staffing');
const { leadProviderJobReason } = require('./providerHiring');
const { jobBoardOf } = require('./jobBoard');
const { isSalesLead } = require('./salesLeads');

// A company describing NetSuite services it sells. Read on the company's own
// description and its own (non-job) pages only: an end user's job posting can
// say "work with our NetSuite implementation partner".
const SELLS_NETSUITE =
  /\b((oracle )?net ?suite (solution provider|alliance partner|bdn partner|partner company|consult(ing|ancy) (firm|company|services|partner)|implementation (services|firm|company)|managed services provider|services (provider|firm|company))|(we|our team) (provide|offer|deliver|specialize in|specialise in)s? (\w+ ){0,4}net ?suite|net ?suite (consultancy|practice)|(certified|leading|trusted|top) net ?suite (partner|consultants?|experts?))\b/i;
// A page on the company's own site that presents its services.
const SERVICES_PAGE = /\/(services?|solutions?|consulting|expertise|practices?|what-we-do|capabilities|offerings?)(\/|$)/i;

// The company's own NetSuite, in the posting: proof it is used internally.
const INTERNAL_USE =
  /\b((our|its|internal|in-house|company'?s|corporate|enterprise)\s+(\w+\s+){0,2}net ?suite|net ?suite (erp )?(environment|instance|system|platform|application)|finance (systems|business systems|team|operations)|business systems|corporate systems|(order[- ]to[- ]cash|procure[- ]to[- ]pay|record[- ]to[- ]report|month[- ]end close))\b/i;

// LinkedIn industry as stored, without trailing page text ("Software Development Industry codes: SIC 73 ...").
const industryName = (value) => String(value || '').split(/\s+Industry codes|\s{2,}|[|:]/)[0].trim();

/** A lead this check applies to: a NetSuite job posting or NetSuite web page under NetSuite ERP. */
function isNetSuiteCompanyLead(lead) {
  if (!lead || lead.lob !== 'ERP') return false;
  const s = lead.signals || {};
  if (['linkedin_post', 'inbound_form', 'trigger_event'].includes(s.leadType) || s.rfp || s.tender) return false;
  if (s.netsuiteHiring) return true;
  return NETSUITE_TITLE.test([s.sourceTitle, s.requirement && s.requirement.headline, lead.intentSignal].filter(Boolean).join(' '));
}

/**
 * How the company relates to NetSuite.
 * @returns {{ relationship: 'end_user'|'provider'|'unverified', confidence: 'High'|'Medium'|'Low', reason: string, evidence: string|null, evidenceUrl: string|null } | null}
 *   null for leads this check doesn't apply to.
 */
function netsuiteRelationship(lead) {
  if (!isNetSuiteCompanyLead(lead)) return null;
  const s = lead.signals || {};
  const company = s.company || {};
  const sourceUrl = s.tavilyUrl || null;
  const onJobBoard = !!jobBoardOf(sourceUrl);
  const provider = (reason, evidence, evidenceUrl, confidence = 'High') => ({ relationship: 'provider', confidence, reason, evidence, evidenceUrl });

  // The team's word wins: a lead they verified, or one they moved back out of
  // Not relevant after the automatic exclusion, is treated as an end user.
  if (s.workflow && s.workflow.verified) {
    return { relationship: 'end_user', confidence: 'High', reason: 'Verified by the marketing team', evidence: null, evidenceUrl: sourceUrl };
  }
  if (restoredByTeam(lead) || (s.netsuiteExclusion && !(s.workflow && s.workflow.status === 'not_relevant'))) {
    return { relationship: 'end_user', confidence: 'High', reason: 'Moved back by the team after the automatic exclusion', evidence: null, evidenceUrl: sourceUrl };
  }

  // Found at scan time (the full job page said so), kept on the lead.
  if (s.netsuiteProvider) return provider(s.netsuiteProvider.reason, s.netsuiteProvider.evidence || null, s.netsuiteProvider.evidenceUrl || sourceUrl);

  // --- Sells NetSuite / IT services ---
  const competitor = competitorByName(lead.companyName);
  if (competitor) return provider(`On Amzur's competitor list (${competitor.name})`, null, null);
  if (isServicesFirm(company.linkedinIndustry)) {
    return provider(`LinkedIn lists it as "${industryName(company.linkedinIndustry)}": an IT services firm`, industryName(company.linkedinIndustry), company.linkedinUrl || null);
  }
  const eligibility = s.eligibility || {};
  if (eligibility.buyerKind === 'it_services') {
    const buyer = (eligibility.checks && eligibility.checks.buyer) || {};
    return provider(`The company check found it sells IT services${buyer.finding ? `: ${buyer.finding}` : ''}`, buyer.quote || null, sourceUrl, 'Medium');
  }
  const jobProvider = leadProviderJobReason(lead);
  if (jobProvider) return provider(`The job posting: ${jobProvider}`, null, sourceUrl);
  const description = String(company.description || '');
  const sells = description.match(SELLS_NETSUITE);
  if (sells) return provider('Its company description offers NetSuite services', sells[0], company.linkedinUrl || company.website || null);
  if (!onJobBoard && sourceUrl) {
    const pageText = [s.sourceTitle, s.requirement && s.requirement.headline, s.requirement && s.requirement.summary, s.searchContext].filter(Boolean).join(' ');
    const pageSells = pageText.match(SELLS_NETSUITE);
    if (SERVICES_PAGE.test(new URL(sourceUrl, 'https://x').pathname) || pageSells) {
      return provider("The source is the company's own NetSuite services page", pageSells ? pageSells[0] : s.sourceTitle || null, sourceUrl);
    }
  }

  // --- Uses NetSuite itself ---
  const hiring = s.netsuiteHiring || {};
  const postingText = [hiring.evidence, hiring.summary, s.requirement && s.requirement.summary, s.searchContext].filter(Boolean).join(' ');
  const ownNetSuite = hiring.status === 'existing' || hiring.status === 'adopting' ? hiring.evidence || null : null;
  const internal = ownNetSuite || (postingText.match(INTERNAL_USE) || [])[0] || null;
  // The company type, checked by the eligibility agent or LinkedIn: a business that doesn't sell IT services.
  const typeChecked =
    eligibility.buyerKind === 'software_company' || eligibility.buyerKind === 'other_business'
      ? `The company check found ${eligibility.buyerKind === 'software_company' ? 'a software company' : 'a business'} that doesn't sell IT services`
      : company.linkedinIndustry
        ? `LinkedIn lists it as "${industryName(company.linkedinIndustry)}"`
        : null;

  if (onJobBoard && internal && typeChecked) {
    return { relationship: 'end_user', confidence: 'High', reason: `Hiring for its own NetSuite. ${typeChecked}.`, evidence: internal, evidenceUrl: sourceUrl };
  }
  if (onJobBoard && (internal || typeChecked)) {
    return {
      relationship: 'end_user',
      confidence: 'Medium',
      reason: internal ? 'The posting is about its own NetSuite; the company type is not checked yet.' : `${typeChecked}; the posting doesn't say how NetSuite is used.`,
      evidence: internal,
      evidenceUrl: sourceUrl,
    };
  }
  return {
    relationship: 'unverified',
    confidence: 'Low',
    reason: onJobBoard
      ? "The posting doesn't say the company runs NetSuite itself, and the company type isn't checked yet."
      : 'Not a job posting: the page doesn’t show the company uses NetSuite itself.',
    evidence: null,
    evidenceUrl: sourceUrl,
  };
}

module.exports = { netsuiteRelationship, isNetSuiteCompanyLead, SELLS_NETSUITE };

// Companies that sell NetSuite / IT services are not fetched at all (user,
// 2026-12-07: "instead of fetching and keeping not relevant, can't we stop
// fetching NetSuite service offering companies"). The scan skips them before
// saving; one only recognised after saving (e.g. by the eligibility check) is
// moved to Not relevant with the reason (2026-12-14) and remembered here (SignalCheck, source 'netsuite_provider') so
// later scans skip it without looking it up again.
const PROVIDER_SOURCE = 'netsuite_provider';
const keyOf = (name) =>
  String(name || '')
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|corp|corporation|co|company|technologies|technology)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, '');

/** Remember a company that sells NetSuite / IT services, so scans skip it. */
function rememberNetSuiteProvider(prisma, name, reason) {
  const key = keyOf(name);
  if (!key) return Promise.resolve(null);
  const outcome = `NetSuite / IT service provider: ${reason}`.slice(0, 300);
  return prisma.signalCheck
    .upsert({ where: { key }, create: { key, source: PROVIDER_SOURCE, outcome }, update: { source: PROVIDER_SOURCE, outcome, checkedAt: new Date() } })
    .catch(() => null);
}

/** Company keys of the remembered NetSuite / IT service providers. */
async function netsuiteProviderKeys(prisma) {
  const rows = await prisma.signalCheck.findMany({ where: { source: PROVIDER_SOURCE }, select: { key: true } }).catch(() => []);
  return new Set(rows.map((row) => row.key));
}

/**
 * Move saved NetSuite leads that turn out to be NetSuite / IT service
 * providers to Not relevant with the reason, and remember the companies so they aren't fetched again. Leads the
 * team is working on, or marked Not relevant by hand, are left alone. Runs on
 * each deploy and after each scan.
 * @returns {Promise<{ removed: object[], kept: object[] }>}
 */
async function removeNetSuiteProviders(prisma, { dryRun = false, log = () => {} } = {}) {
  const { isWorkedOn } = require('./followUp');
  const { allLeads } = require('./allLeads');
  // Sales leads (salesLeads.js) are the team's own: never judged here.
  const leads = (await allLeads(prisma)).filter((lead) => lead.lob === 'ERP' && !isSalesLead(lead));
  const removed = [];
  const kept = [];
  for (const lead of leads) {
    const s = lead.signals || {};
    if (s.workflow && s.workflow.status === 'not_relevant') continue;
    const relation = netsuiteRelationship(lead);
    if (!relation || relation.relationship !== 'provider') continue;
    if (isWorkedOn(lead)) {
      kept.push({ name: lead.companyName, reason: relation.reason });
      log(`NetSuite provider kept (the team is working on it): ${lead.companyName} (${relation.reason})`);
      continue;
    }
    removed.push({ name: lead.companyName, reason: relation.reason });
    log(`NetSuite provider moved to Not relevant: ${lead.companyName} (${relation.reason})${dryRun ? ' (DRY RUN)' : ''}`);
    if (dryRun) continue;
    await rememberNetSuiteProvider(prisma, lead.companyName, relation.reason);
    await moveToNotRelevant(prisma, lead, `Sells NetSuite / IT services, not a buyer: ${relation.reason}`);
  }
  return { removed, kept };
}

module.exports.rememberNetSuiteProvider = rememberNetSuiteProvider;
module.exports.netsuiteProviderKeys = netsuiteProviderKeys;
module.exports.removeNetSuiteProviders = removeNetSuiteProviders;
