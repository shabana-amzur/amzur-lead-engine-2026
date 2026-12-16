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
// Apollo's profile, the third source, comes from lib/autoEnrichCompanies.js.
// CommonJS so scripts and tests can use it.
const { jobBoardOf, boardJobs, boardUrl, findCareersBoard, boardStack } = require('./jobBoard');
const { scanWebsite, scannerAvailable } = require('./websiteTech');
const { checkIcp } = require('./icp');
const { shownInMainList } = require('./leadVisibility');
const { isSalesLead } = require('./salesLeads');

/** The company's website, when it was actually found (as on the lead page). */
const websiteOf = (lead) => lead.signals?.company?.website || lead.signals?.apollo?.company?.website || null;
// A LinkedIn ask from a person with no company found: no board to look for by name.
const unnamed = (lead) => lead.signals?.leadType === 'linkedin_post' && !websiteOf(lead) && !lead.signals?.apollo?.company;

const needsBoard = (lead) => !lead.signals?.boardStack && !lead.signals?.openItRoles?.stackRule && !unnamed(lead);
// Only when the scanner can run here (it needs Node 20.19+), so a lead isn't marked unreadable for nothing.
const needsWebsite = (lead) => !lead.signals?.websiteTech && !!websiteOf(lead) && scannerAvailable();

/** Leads with a source not read yet, newest first. */
function leadsToRead(leads) {
  return leads
    .filter((lead) => {
      if (isSalesLead(lead) || !(needsBoard(lead) || needsWebsite(lead))) return false;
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
  return scan ? { found: true, url: scan.url, technologies: scan.technologies, checkedAt: at } : { found: false, checkedAt: at };
}

/**
 * Read the websites and job ads of leads not read yet.
 * @returns {Promise<{ looked: number, boards: number, websites: number, legacy: number }>}
 */
async function readTechStacks(prisma, { limit = 10, until = null, dryRun = false, log = console.log } = {}) {
  const leads = await prisma.lead.findMany();
  const result = { looked: 0, boards: 0, websites: 0, legacy: 0 };
  for (const lead of leadsToRead(leads).slice(0, limit)) {
    if (until && Date.now() > until) break;
    const at = new Date().toISOString();
    const update = {};
    try {
      if (needsBoard(lead)) update.boardStack = stackRecord(await boardOf(lead), at);
      if (needsWebsite(lead)) update.websiteTech = websiteRecord(await scanWebsite(websiteOf(lead)), at);
    } catch (error) {
      log(`Tech stack of ${lead.companyName}: ${error.message} (tried again next scan)`);
      continue;
    }
    result.looked++;
    if (update.boardStack?.found) result.boards++;
    if (update.websiteTech?.found) result.websites++;
    if ((update.boardStack?.legacy || []).length) result.legacy++;
    const parts = [];
    if (update.boardStack) parts.push(update.boardStack.found ? `${update.boardStack.jobs} jobs on ${update.boardStack.kind}${update.boardStack.legacy.length ? ` (legacy: ${update.boardStack.legacy.map((l) => l.name).join(', ')})` : ''}` : 'no job board');
    if (update.websiteTech) parts.push(update.websiteTech.found ? `website: ${update.websiteTech.technologies.length} technologies` : 'website not readable');
    log(`${lead.companyName}: ${parts.join('; ')}`);
    if (dryRun) continue;
    // Re-read so a change made meanwhile isn't overwritten.
    const fresh = await prisma.lead.findUnique({ where: { id: lead.id } });
    if (!fresh) continue;
    await prisma.lead.update({ where: { id: lead.id }, data: { signals: { ...(fresh.signals || {}), ...update } } });
  }
  return result;
}

module.exports = { readTechStacks, leadsToRead, stackRecord, websiteRecord };
