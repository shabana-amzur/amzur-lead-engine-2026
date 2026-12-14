// "New job posted" on companies already on the dashboard (user, 2026-12-14).
// The scan keeps one opportunity per company, so a new contract IT / NetSuite /
// VB6 / Oracle Forms posting found by the Amzur-job-search API at a company we
// already have was skipped without a word. It is now noted on that lead
// (signals.newJobs), shown on its page and as a tag in the list: a reason to
// contact them again. Free: the boards are read by the job search anyway.
// The same rules as for a new lead apply: no Direct Contract or SAP roles, and
// only where Amzur offers that service (IT Staffing: USA).
// CommonJS so scripts and tests can use it.
const { jobBoardOf } = require('./jobBoard');
const { companyKey } = require('./dismissedLeads');
const { markedNotRelevant } = require('./notRelevant');
const { classifyGeography, isOutsideRegion, regionAllows } = require('./geography');
const { sapRole } = require('./linkedinFilters');

const MAX_JOBS = 10;

const boardKey = (url) => {
  const board = jobBoardOf(url);
  return board && board.slug ? `${board.kind}:${String(board.slug).toLowerCase()}` : null;
};
const titleKey = (title) => String(title || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** A posting Amzur could pitch for: the scan's own rules, on what the job feed says. */
function worthNoting(posting) {
  if (posting.directContract || sapRole(posting.title)) return false;
  const region = classifyGeography({ locations: [posting.location], text: '' }).region;
  if (isOutsideRegion(region)) return false;
  return regionAllows(region, { lob: posting.lob, text: `${posting.title} ${posting.lob === 'ERP' ? 'NetSuite ERP' : ''}` }).ok;
}

/**
 * The lead's new-job notes after a check, or null when nothing changed.
 * @param {{ companyName: string, signals: any }} lead
 * @param {object[]} postings new postings at this company
 * @param {Map<string, Set<string>>} openUrls every posting now open on each board read
 */
function notesFor(lead, postings, openUrls, now = new Date()) {
  const s = lead.signals || {};
  const saved = Array.isArray(s.newJobs) ? s.newJobs : [];
  // A posting taken down since is no reason to call.
  const open = saved.filter((job) => {
    const urls = openUrls.get(boardKey(job.url));
    return !urls || urls.has(job.url);
  });
  // Roles the page already shows (the lead's own job, its other open roles) are not news,
  // and one role posted in several cities is noted once.
  const known = new Set([s.sourceTitle, s.requirement?.headline, ...(s.openItRoles?.roles || []).map((role) => role.title), ...open.map((job) => job.title)].filter(Boolean).map(titleKey));
  const added = [];
  for (const posting of postings) {
    if (posting.url === s.tavilyUrl || !worthNoting(posting)) continue;
    const same = added.find((job) => titleKey(job.title) === titleKey(posting.title));
    if (same) {
      if (posting.location && !same.location.split('; ').includes(posting.location)) same.location = [same.location, posting.location].filter(Boolean).join('; ');
      continue;
    }
    if (known.has(titleKey(posting.title))) continue;
    added.push({ title: posting.title, url: posting.url, lob: posting.lob, location: posting.location || '', postedAt: posting.postedAt || null, foundAt: now.toISOString() });
  }
  if (!added.length && open.length === saved.length) return null;
  return { newJobs: [...added, ...open].slice(0, MAX_JOBS), added };
}

/**
 * Note new postings on the leads of companies already on the dashboard.
 * Leads marked Not relevant get none.
 * @param {import('@prisma/client').PrismaClient} prisma
 * @param {{ postings: object[], openUrls: Map<string, Set<string>> }} checked from checkBoards()
 * @returns {Promise<number>} postings noted
 */
async function noteNewJobs(prisma, { postings, openUrls }, now = new Date()) {
  const leads = await prisma.lead.findMany({ select: { id: true, companyName: true, signals: true } });
  let noted = 0;
  for (const lead of leads) {
    if (markedNotRelevant(lead)) continue;
    const s = lead.signals || {};
    const boards = new Set([s.tavilyUrl, s.openItRoles?.boardUrl].filter(Boolean).map(boardKey).filter(Boolean));
    const key = companyKey(lead.companyName);
    const theirs = postings.filter((p) => boards.has(p.boardId) || (!boards.size && p.companyKnown && key && companyKey(p.company) === key));
    if (!theirs.length && !(s.newJobs || []).length) continue;
    if (!notesFor(lead, theirs, openUrls, now)) continue;
    // Read again: the team may have changed the lead while the boards were read.
    const fresh = await prisma.lead.findUnique({ where: { id: lead.id }, select: { companyName: true, signals: true } });
    const result = fresh && !markedNotRelevant(fresh) ? notesFor(fresh, theirs, openUrls, now) : null;
    if (!result) continue;
    const entries = result.added.map((job) => ({ type: 'new_job', detail: `New job posted: ${job.title}${job.location ? ` (${job.location})` : ''}`, by: 'Lead Discovery Engine', at: now.toISOString() }));
    const activity = [...(Array.isArray(fresh.signals.activity) ? fresh.signals.activity : []), ...entries].slice(-200);
    await prisma.lead.update({ where: { id: lead.id }, data: { signals: { ...fresh.signals, newJobs: result.newJobs, ...(entries.length ? { activity } : {}) } } });
    noted += result.added.length;
    for (const job of result.added) console.log(`   🔔 New job at a company already on the dashboard: ${lead.companyName} | ${job.title}`);
  }
  return noted;
}

module.exports = { noteNewJobs, notesFor, worthNoting };
