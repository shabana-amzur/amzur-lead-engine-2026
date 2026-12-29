// The free parts of a company's tech stack, for every lead the dashboard shows
// (user, 2026-12-16: the lead page's Tech stack, BuiltWith-style, to pitch
// legacy modernization). Each lead is looked at once:
//   - its website (signals.websiteTech, lib/websiteTech.js): the homepage matched
//     against the open-source Wappalyzer fingerprints;
//   - its own job ads (signals.boardStack): the public Greenhouse / Lever / Ashby
//     board the lead came from, or one found by the company's name
//     (lib/jobBoard.js findCareersBoard). Every posting counts, IT or not: a
//     finance job naming QuickBooks or an operations job naming AS/400 shows the
//     internal tools.
// A company with no website on file gets one first when it can be confirmed for
// free (lib/apollo.js resolveDomain: a public company-name lookup checked against
// Apollo's free people search), so the website and Apollo's profile can be read.
// Apollo's profile, the third source, comes from lib/autoEnrichCompanies.js.
// LinkedIn posts are left out (user, 2026-12-16: "we can skip linkedin post from
// this technology profile list"): the author's company is often unknown.
// CommonJS so scripts and tests can use it.
const { jobBoardOf, boardJobs, boardUrl, findCareersBoard, boardStack, BOARD_STACK_RULE } = require('./jobBoard');
const { scanWebsite, WEBSITE_RULE } = require('./websiteTech');
const apollo = require('./apollo');
const { checkIcp } = require('./icp');
const { shownInMainList } = require('./leadVisibility');
const { isSalesLead } = require('./salesLeads');
const { allLeads } = require('./allLeads');

/** The company's website, when it was actually found (as on the lead page). */
const websiteOf = (lead) => lead.signals?.company?.website || lead.signals?.apollo?.company?.website || null;
/** Leads that get a technology profile: not LinkedIn posts (2026-12-16), not the sales team's own. */
const hasTechProfile = (lead) => lead.signals?.leadType !== 'linkedin_post' && !isSalesLead(lead);

// Read again when read before a technology kept what it's used for (2026-12-16);
// a company with no board found isn't looked for again.
const needsBoard = (lead) => {
  const s = lead.signals || {};
  if (s.boardStack) return s.boardStack.found && s.boardStack.stackRule !== BOARD_STACK_RULE;
  return s.openItRoles?.stackRule !== BOARD_STACK_RULE;
};
const websiteOutdated = (lead) => !!lead.signals?.websiteTech?.found && lead.signals.websiteTech.rule !== WEBSITE_RULE;
// Website not known: looked for once (signals.websiteLookup).
const needsWebsiteFound = (lead) => !websiteOf(lead) && !lead.signals?.websiteLookup && apollo.isConfigured();
const needsWebsite = (lead) => websiteOutdated(lead) || (!lead.signals?.websiteTech && (!!websiteOf(lead) || needsWebsiteFound(lead)));

/** Leads with a source not read yet, newest first. */
function leadsToRead(leads) {
  return leads
    .filter((lead) => {
      if (!hasTechProfile(lead) || !(needsBoard(lead) || needsWebsite(lead))) return false;
      return shownInMainList(lead, checkIcp(lead), { allowUnverifiedNetSuite: true });
    })
    .sort((a, b) => new Date(b.discoveredAt) - new Date(a.discoveredAt));
}

/** The lead's board: the one it came from, else one found by the company's name. */
async function boardOf(lead) {
  const s = lead.signals || {};
  const known = jobBoardOf(s.openItRoles?.boardUrl) || jobBoardOf(s.tavilyUrl);
  if (known) {
    const jobs = await boardJobs(known.kind, known.slug, { withText: true });
    return jobs ? { kind: known.kind, slug: known.slug, url: boardUrl(known.kind, known.slug), jobs } : null;
  }
  return findCareersBoard(s.apollo?.company?.name || lead.companyName);
}

/** The signals.boardStack for a board (or for no board found). */
function stackRecord(board, at) {
  if (!board) return { found: false, checkedAt: at };
  return { found: true, kind: board.kind, url: board.url, jobs: board.jobs.length, ...boardStack(board.jobs), checkedAt: at };
}

/** The signals.websiteTech for a scan (or for a site that couldn't be read). */
function websiteRecord(scan, at) {
  return scan ? { found: true, url: scan.url, technologies: scan.technologies, apps: scan.apps || [], rule: scan.rule || null, checkedAt: at } : { found: false, checkedAt: at };
}

/**
 * Read the websites and job ads of leads not read yet.
 * @returns {Promise<{ looked: number, boards: number, websites: number, legacy: number, found?: number }>}
 */
async function readTechStacks(prisma, { limit = 10, until = null, dryRun = false, log = console.log } = {}) {
  const leads = await allLeads(prisma);
  const result = { looked: 0, boards: 0, websites: 0, legacy: 0 };
  for (const lead of leadsToRead(leads).slice(0, limit)) {
    if (until && Date.now() > until) break;
    const at = new Date().toISOString();
    const update = {};
    const data = {};
    try {
      let website = websiteOf(lead);
      if (!website && needsWebsiteFound(lead)) {
        const s = lead.signals || {};
        const stated = [s.company?.description, s.requirement?.summary, s.searchContext].filter(Boolean).join(' ');
        const domain = await apollo.resolveDomain(lead.companyName, apollo.domainsStatedIn(stated)).catch(() => null);
        update.websiteLookup = { at, found: !!domain };
        if (domain) {
          website = `https://${domain}`;
          // As "Confirmed through Apollo" on the lead page (routes/leads.ts withVerifiedDomain).
          update.company = { ...(s.company || {}), website, websiteSource: 'Confirmed through Apollo' };
          data.website = website;
          if (!lead.outreachEmail || /^contact@/i.test(lead.outreachEmail)) data.outreachEmail = `contact@${domain}`;
        }
      }
      if (needsBoard(lead)) {
        const board = await boardOf(lead);
        // A board found before but not readable now keeps its earlier read.
        if (board || !lead.signals?.boardStack?.found) update.boardStack = stackRecord(board, at);
      }
      if (website && (!lead.signals?.websiteTech || websiteOutdated(lead))) {
        const scan = await scanWebsite(website);
        // A site that read before but not now keeps its earlier scan.
        if (scan || !websiteOutdated(lead)) update.websiteTech = websiteRecord(scan, at);
      }
    } catch (error) {
      log(`Tech stack of ${lead.companyName}: ${error.message} (tried again next scan)`);
      continue;
    }
    result.looked++;
    if (update.boardStack?.found) result.boards++;
    if (update.websiteTech?.found) result.websites++;
    if ((update.boardStack?.legacy || []).length) result.legacy++;
    if (update.websiteLookup) result.found = (result.found || 0) + (update.websiteLookup.found ? 1 : 0);
    const parts = [];
    if (update.websiteLookup) parts.push(update.websiteLookup.found ? `website found: ${update.company.website}` : 'website not found');
    if (update.boardStack) parts.push(update.boardStack.found ? `${update.boardStack.jobs} jobs on ${update.boardStack.kind}${update.boardStack.legacy.length ? ` (legacy: ${update.boardStack.legacy.map((l) => l.name).join(', ')})` : ''}` : 'no job board');
    if (update.websiteTech) parts.push(update.websiteTech.found ? `website: ${update.websiteTech.technologies.length} technologies` : 'website not readable');
    log(`${lead.companyName}: ${parts.join('; ')}`);
    if (dryRun) continue;
    // Re-read so a change made meanwhile isn't overwritten.
    const fresh = await prisma.lead.findUnique({ where: { id: lead.id } });
    if (!fresh) continue;
    const freshSignals = fresh.signals || {};
    // A website confirmed meanwhile (e.g. by a contact search) is kept.
    if (update.company && websiteOf(fresh)) {
      delete update.company;
      delete data.website;
      delete data.outreachEmail;
    }
    await prisma.lead.update({ where: { id: lead.id }, data: { ...data, signals: { ...freshSignals, ...update } } });
  }
  return result;
}

module.exports = { readTechStacks, leadsToRead, stackRecord, websiteRecord, hasTechProfile };
