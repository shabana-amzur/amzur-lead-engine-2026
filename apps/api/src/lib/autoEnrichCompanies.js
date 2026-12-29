// Automatic Apollo company lookups (user, 2026-12-07: up to 100 Apollo credits
// a week). After each scan, leads the dashboard shows whose company hasn't been
// looked up get Apollo's profile: employees and revenue (so the ICP check can
// rule out companies too big or too small), industry, team sizes (engineering /
// IT headcount), technologies, funding and growth. The same lookup as "Get
// company profile" on the lead page (lib/apollo.js enrichCompany: 1 credit
// when Apollo finds the company, none when it doesn't).
//
// The weekly budget counts the automatic lookups that found a company in the
// last 7 days (signals.apolloAuto). Each lead is tried once. Companies whose
// size is unknown first (user, 2026-12-07: the size decides whether a lead is
// worth any more work), then every other lead the dashboard shows, for the
// company's tech stack (user, 2026-12-16: "Tech stack that company is using ...
// by knowing this we can pitch them legacy modernization"; the lead page's Tech
// stack box). USA leads first (the priority region), then the newest.
// Until then the eligibility agent waits (needsCheck in lib/eligibilityAgent.js). Lookups by hand on the lead page are
// not counted here.
// CommonJS so scripts and tests can use it.
const path = require('node:path');
const apollo = require('./apollo');
const { checkIcp } = require('./icp');
const { shownInMainList } = require('./leadVisibility');

const WEEKLY_CREDITS = 100;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const industryConfig = require(path.join(__dirname, '..', 'config', 'industries.json'));
const { isSalesLead } = require('./salesLeads');
const { allLeads } = require('./allLeads');

/** The company's website only when it was actually found (as on the lead page). */
const verifiedWebsite = (signals) => signals.company?.website || signals.apollo?.company?.website || null;

// The dashboard industry from Apollo's industry, keywords and description:
// the same keyword rules as new leads (classifyIndustry in discoveryEngine.js).
function industryFrom(text) {
  const haystack = ` ${String(text || '').toLowerCase()} `;
  let best = industryConfig.fallback;
  let bestCount = 0;
  for (const industry of industryConfig.industries) {
    let count = 0;
    for (const keyword of industry.keywords) {
      const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`[^a-z0-9]${escaped}[^a-z0-9]`).test(haystack)) count++;
    }
    if (count > bestCount) {
      best = industry.name;
      bestCount = count;
    }
  }
  return best;
}

/** Credits the automatic lookups used in the 7 days before `now`. */
function creditsUsedThisWeek(leads, now = Date.now()) {
  return leads.filter((lead) => {
    const auto = lead.signals?.apolloAuto;
    return auto && auto.found && now - new Date(auto.at).getTime() < WEEK_MS;
  }).length;
}

/** Leads to look up, in order: shown on the dashboard, website known, never looked up. */
function leadsToEnrich(leads) {
  return leads
    .filter((lead) => {
      const s = lead.signals || {};
      if (s.leadType === 'inbound_form' || isSalesLead(lead) || s.apollo?.company || s.apolloAuto || !verifiedWebsite(s)) return false;
      const icp = checkIcp(lead);
      // Unverified NetSuite leads too: the company profile is what can verify them.
      // Outside the ICP (size known and wrong): not worth a credit.
      return icp.status !== 'outside' && shownInMainList(lead, icp, { allowUnverifiedNetSuite: true });
    })
    .map((lead) => ({ lead, sizeUnknown: checkIcp(lead).checks.size.status === 'unknown' }))
    // A LinkedIn post whose size is known: the profile would only add its tech
    // stack, and LinkedIn posts get none (user, 2026-12-16).
    .filter(({ lead, sizeUnknown }) => sizeUnknown || lead.signals?.leadType !== 'linkedin_post')
    // Size unknown first, then USA (the priority region), then the newest.
    .sort(
      (a, b) =>
        b.sizeUnknown - a.sizeUnknown ||
        (b.lead.signals?.geography === 'USA') - (a.lead.signals?.geography === 'USA') ||
        new Date(b.lead.discoveredAt) - new Date(a.lead.discoveredAt)
    )
    .map(({ lead }) => lead);
}

/** The lead's update for an Apollo profile (or for "Apollo doesn't know it"). */
function enrichedUpdate(lead, company, at) {
  const s = lead.signals || {};
  const activity = Array.isArray(s.activity) ? s.activity : [];
  const signals = {
    ...s,
    apolloAuto: { at, found: !!company },
    activity: company
      ? [...activity, { type: 'enrich', detail: 'Got the company profile from Apollo (automatic, weekly budget)', by: 'Lead Discovery Engine', at }].slice(-200)
      : activity,
  };
  const data = { signals };
  if (!company) return data;
  signals.apollo = { ...(s.apollo || {}), company };
  signals.company = {
    ...(s.company || {}),
    ...(company.founded && !s.company?.founded ? { founded: company.founded } : {}),
    ...(company.linkedinUrl && !s.company?.linkedinUrl ? { linkedinUrl: company.linkedinUrl } : {}),
    // Apollo's industry is LinkedIn's: the IT-services rule (lib/techCompany.js) reads it.
    ...(company.industry && !s.company?.linkedinIndustry ? { linkedinIndustry: company.industry } : {}),
  };
  if (company.revenue) data.revenue = company.revenue;
  if (company.employees) data.employees = company.employees;
  // "Other" on the dashboard: Apollo's industry often names it.
  // Not when the industry was checked company by company (signals.industryChecked).
  if ((!lead.industry || lead.industry === industryConfig.fallback) && !s.industryChecked) {
    const industry = industryFrom([company.industry, ...(company.keywords || []), company.description].filter(Boolean).join(' · '));
    if (industry !== industryConfig.fallback) data.industry = industry;
  }
  return data;
}

/**
 * Look up the companies of leads not looked up yet, within the weekly budget.
 * @returns {Promise<{ looked: number, found: number, creditsLeft: number, skipped?: string }>}
 */
async function enrichNewLeads(prisma, { weeklyCredits = WEEKLY_CREDITS, perRun = 15, until = null, now = Date.now(), log = console.log } = {}) {
  if (!process.env.APOLLO_API_KEY) return { looked: 0, found: 0, creditsLeft: 0, skipped: 'APOLLO_API_KEY not set' };
  const leads = await allLeads(prisma);
  let creditsLeft = weeklyCredits - creditsUsedThisWeek(leads, now);
  const result = { looked: 0, found: 0, creditsLeft: Math.max(0, creditsLeft) };
  if (creditsLeft <= 0) return { ...result, skipped: 'weekly budget used' };
  for (const lead of leadsToEnrich(leads).slice(0, perRun)) {
    if (creditsLeft <= 0 || (until && Date.now() > until)) break;
    let company;
    try {
      company = await apollo.enrichCompany(verifiedWebsite(lead.signals));
    } catch (error) {
      log(`Apollo lookup failed for ${lead.companyName}: ${error.message}`);
      if (error.status === 402 || error.status === 429) break; // credits used up / rate limit: stop for now
      continue; // tried again next scan
    }
    const at = new Date().toISOString();
    // Re-read so a change made meanwhile (e.g. marked not relevant) isn't overwritten.
    const fresh = await prisma.lead.findUnique({ where: { id: lead.id } });
    if (!fresh) continue;
    await prisma.lead.update({ where: { id: lead.id }, data: enrichedUpdate(fresh, company, at) });
    result.looked++;
    if (company) {
      result.found++;
      creditsLeft--;
    }
    log(`Apollo: ${lead.companyName}: ${company ? `${company.employees || '?'} employees, ${company.revenuePrinted || 'revenue unknown'}, ${company.industry || 'industry unknown'}` : 'not in Apollo (no credit)'}`);
  }
  result.creditsLeft = Math.max(0, creditsLeft);
  return result;
}

module.exports = { enrichNewLeads, leadsToEnrich, enrichedUpdate, creditsUsedThisWeek, industryFrom, WEEKLY_CREDITS };
