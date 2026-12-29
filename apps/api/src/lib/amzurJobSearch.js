// Amzur-job-search API (user, 2026-12-13: "name this job search API as
// Amzur-job-search API"). Our own job search, free: no search credits.
//
// Every Greenhouse / Lever / Ashby board the scans come across (in search
// results, saved or skipped, and on existing leads) goes on a watch list
// (JobBoard table). Each full scan, and about every hour in between (user,
// 2026-12-14: "every one hour, only because it is free"), it reads the public job
// feed of the boards checked longest ago and keeps the postings not seen before
// that could be an opportunity:
//   - IT Staffing: a contract IT role (lib/staffing.js contractPosting + IT title)
//   - NetSuite / ERP: a NetSuite role
//   - Legacy Modernization: the posting names VB6 or Oracle Forms
// Those go through the scan's own job pipeline (every filter, Direct Contract
// skip, USA only for IT Staffing ...), exactly like a search result. The scan
// keeps one opportunity per company: at companies already on the dashboard the
// new posting is noted on their lead instead (lib/newJobs.js, 2026-12-14).
//
// Paid searches still find companies we've never seen; this catches new
// postings at the ones we have, within an hour or two. The job feeds are published by the
// job sites for anyone to read. CommonJS so scripts and tests can use it.
const { jobBoardOf, boardJobs, forgetBoard, itBoardJobs, boardUrl } = require('./jobBoard');
const { contractPosting } = require('./staffing');
const { NETSUITE_TITLE } = require('./netsuiteHiring');
const { classifyHiring } = require('./hiringType');
const { noteNewJobs } = require('./newJobs');

const NAME = 'Amzur-job-search API';
const PROVIDER = 'amzur-job-search';
// Boards read per scan: the oldest-checked first, so every board comes round in turn.
const BOARDS_PER_SCAN = Math.max(0, parseInt(process.env.AMZUR_JOB_SEARCH_BOARDS || '400', 10) || 0);
const CONCURRENCY = 10;
// Full scans take 1.5-3 minutes and the server stops them at 5: no new board is
// started after this long. Boards left over keep their place and go first next time.
const TIME_LIMIT_MS = Math.max(5, parseInt(process.env.AMZUR_JOB_SEARCH_SECONDS || '45', 10) || 45) * 1000;
// A board never checked: postings from the last 3 days count as new.
const FIRST_LOOK_DAYS = 3;
// Job sites can date a posting from when it was drafted, hours before it showed
// up: postings dated up to a day before the last check are looked at again, and
// the ones already matched are left out.
const OVERLAP_MS = 86400000;
// The hourly run: due this long after the boards were last read (by it or by a full scan).
const HOURLY_MINUTES = Math.max(10, parseInt(process.env.AMZUR_JOB_SEARCH_MINUTES || '55', 10) || 55);
// A board that can't be read this many times in a row is no longer checked.
const MAX_FAILURES = 5;
const LEGACY = /\b(VB6|Visual Basic 6|Oracle Forms)\b/i;

const boardId = (board) => `${board.kind}:${String(board.slug).toLowerCase()}`;

/** "eko-health" -> "Eko Health": a readable stand-in, never saved as the board's company. */
function nameFromSlug(slug) {
  return String(slug || '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

/**
 * Which line of business a posting could be an opportunity for, or null.
 * @param {{ title: string, text?: string }} job
 */
function matchJob(job) {
  const title = String(job.title || '');
  const text = String(job.text || '');
  if (NETSUITE_TITLE.test(title)) return 'ERP';
  if (LEGACY.test(`${title} ${text}`)) return 'Legacy Modernization';
  // Salesforce / ServiceNow roles count for IT Staffing; the scan drops SAP ones.
  if (contractPosting({ title, text }) && itBoardJobs([{ title, text }], { includeSalesforceSap: true }).length) return 'Staffing';
  return null;
}

/**
 * Put boards on the watch list (new ones only; known ones are left as they are).
 * @param {import('@prisma/client').PrismaClient} prisma
 * @param {{ url: string, company?: string | null }[]} items
 * @param {string} source where they were seen
 * @returns {Promise<number>} boards added
 */
async function rememberBoards(prisma, items, source) {
  const byId = new Map();
  for (const item of items) {
    const board = jobBoardOf(item && item.url);
    if (!board || !board.slug || byId.has(boardId(board))) continue;
    byId.set(boardId(board), { id: boardId(board), kind: board.kind, slug: board.slug, company: (item.company && String(item.company).slice(0, 200)) || null, source });
  }
  if (!byId.size) return 0;
  const { count } = await prisma.jobBoard.createMany({ data: [...byId.values()], skipDuplicates: true });
  return count;
}

/**
 * Every board on existing leads (source link or counted careers board). The
 * board takes the lead's company name, so a new posting there is recognised as
 * the same company and doesn't become a second lead.
 */
async function rememberLeadBoards(prisma) {
  const leads = await prisma.lead.findMany({ select: { companyName: true, signals: true } });
  const items = [];
  for (const lead of leads) {
    const s = lead.signals || {};
    for (const url of [s.tavilyUrl, s.openItRoles && s.openItRoles.boardUrl]) if (url) items.push({ url, company: lead.companyName });
  }
  const added = await rememberBoards(prisma, items, 'lead');
  const names = new Map();
  for (const { url, company } of items) {
    const board = jobBoardOf(url);
    if (board && company && !names.has(boardId(board))) names.set(boardId(board), String(company).slice(0, 200));
  }
  const known = names.size ? await prisma.jobBoard.findMany({ where: { id: { in: [...names.keys()] } }, select: { id: true, company: true } }) : [];
  for (const { id, company } of known) {
    if (names.has(id) && company !== names.get(id)) await prisma.jobBoard.update({ where: { id }, data: { company: names.get(id) } });
  }
  return added;
}

/** Greenhouse gives its board's company name; Lever and Ashby feeds don't. */
async function greenhouseName(slug) {
  try {
    const res = await fetch(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const data = await res.json();
    return (data && data.name) || null;
  } catch {
    return null;
  }
}

/**
 * Save what a check found with as few database calls as possible: the database
 * plan counts every call, and one per board (up to 400 an hour) probably helped use up the
 * month's allowance (2026-12-29). Boards whose saved row changes the same way are
 * updated together; only a board with new or removed matches, or a newly learned
 * company name, gets a call of its own.
 * @param {{ id: string, data: object }[]} checked
 */
async function saveChecked(prisma, checked) {
  const together = new Map();
  const single = [];
  for (const { id, data } of checked) {
    if ('matches' in data || 'company' in data) {
      single.push({ id, data });
      continue;
    }
    const key = JSON.stringify(data);
    if (!together.has(key)) together.set(key, { ids: [], data });
    together.get(key).ids.push(id);
  }
  const failed = (error) => console.error(`${NAME}: checked boards not saved:`, error.message);
  for (const { ids, data } of together.values()) await prisma.jobBoard.updateMany({ where: { id: { in: ids } }, data }).catch(failed);
  for (const { id, data } of single) await prisma.jobBoard.update({ where: { id }, data }).catch(failed);
}

/**
 * Read the boards due a check and return the new postings that matched.
 * @param {import('@prisma/client').PrismaClient} prisma
 * @param {{ limit?: number, now?: Date, read?: typeof boardJobs, timeLimitMs?: number }} [options]
 * @returns {Promise<{ boards: number, leftOver: number, unreadable: number, openUrls: Map<string, Set<string>>, postings: { lob: string, directContract: boolean, company: string, companyKnown: boolean, title: string, url: string, text: string, location: string, postedAt: string | null, boardId: string }[] }>}
 */
async function checkBoards(prisma, { limit = BOARDS_PER_SCAN, now = new Date(), read = boardJobs, timeLimitMs = TIME_LIMIT_MS } = {}) {
  const stopAt = Date.now() + timeLimitMs;
  const due = await prisma.jobBoard.findMany({
    where: { active: true },
    orderBy: [{ checkedAt: { sort: 'asc', nulls: 'first' } }],
    take: limit,
  });
  const postings = [];
  // Every posting open now, per board: notes on postings since taken down are removed.
  const openUrls = new Map();
  const checked = [];
  let unreadable = 0;
  let next = 0;
  async function worker() {
    while (next < due.length && Date.now() < stopAt) {
      const board = due[next++];
      forgetBoard(board.kind, board.slug); // today's postings, not a copy from an earlier scan
      const jobs = await read(board.kind, board.slug, { withText: true }).catch(() => null);
      if (!jobs) {
        unreadable++;
        const failures = board.failures + 1;
        checked.push({ id: board.id, data: { checkedAt: now, failures, active: failures < MAX_FAILURES } });
        continue;
      }
      const knownName = board.company || (board.kind === 'greenhouse' && (await greenhouseName(board.slug))) || null;
      const company = knownName || nameFromSlug(board.slug);
      const earlier = Array.isArray(board.matches) ? board.matches.filter(Boolean) : [];
      const seen = new Set(earlier.map((match) => match.url)); // a posting is looked at once
      const since = board.checkedAt ? new Date(board.checkedAt).getTime() - OVERLAP_MS : now.getTime() - FIRST_LOOK_DAYS * 86400000;
      openUrls.set(board.id, new Set(jobs.map((job) => job.url).filter(Boolean)));
      const matches = [];
      for (const job of jobs) {
        const posted = job.postedAt ? new Date(job.postedAt).getTime() : NaN;
        if (!(posted > since) || !job.url || seen.has(job.url)) continue;
        const lob = matchJob(job);
        if (!lob) continue;
        // Judged on the whole posting: benefits are often named at its end.
        const directContract = lob === 'Staffing' && classifyHiring({ title: job.title, text: job.text, contract: true }).type === 'direct_contract';
        matches.push({ lob, directContract, company, companyKnown: !!knownName, title: job.title, url: job.url, text: String(job.text || '').slice(0, 3000), location: job.location || '', postedAt: job.postedAt, boardId: board.id });
      }
      postings.push(...matches);
      // Kept for the API and to know them again: the new ones, the ones still
      // open, and any recent enough to be looked at again.
      const open = openUrls.get(board.id);
      const kept = earlier.filter((match) => open.has(match.url) || new Date(match.postedAt).getTime() > now.getTime() - 2 * OVERLAP_MS);
      // Hundreds of boards with full job texts: keep only those the scan reads again.
      if (!matches.length) forgetBoard(board.kind, board.slug);
      const matchesChanged = matches.length || kept.length !== earlier.length;
      checked.push({
        id: board.id,
        data: {
          checkedAt: now,
          failures: 0,
          ...(knownName && knownName !== board.company ? { company: knownName } : {}),
          // The count is for reference only: refreshed when the matches change, not for its own sake.
          ...(matchesChanged ? { openJobs: jobs.length, matches: [...matches.map(({ text, companyKnown, directContract, ...rest }) => rest), ...kept] } : {}),
        },
      });
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  await saveChecked(prisma, checked);
  return { boards: next, leftOver: due.length - next, unreadable, postings, openUrls };
}

// The scan reads matched postings as if a search had returned them, with the
// same settings as the paid job-board searches for each line of business.
const SEARCHES = {
  Staffing: { lob: 'Staffing', service: 'IT Staffing', intent: 'Hiring technical contractors (new posting on a watched job board)', requireRegion: ['USA', 'Canada'], allowUnknownRegion: true },
  ERP: { lob: 'ERP', service: 'NetSuite & ERP Services', intent: 'NetSuite hiring signal (new posting on a watched job board)' },
  'Legacy Modernization': { lob: 'Legacy Modernization', service: 'Legacy Modernization', requireLegacyTech: true, intent: 'Runs VB6 / Oracle Forms applications (new posting on a watched job board)' },
};

/**
 * The scan's source: watch-list postings grouped like search results.
 * @returns {Promise<{ search: object, results: object[] }[]>}
 */
async function fetchAmzurJobSearch(prisma, options = {}) {
  const added = await rememberLeadBoards(prisma).catch(() => 0);
  const { boards, leftOver, unreadable, postings, openUrls } = await checkBoards(prisma, options);
  // A failure here must not cost the scan its new leads.
  const noted = await noteNewJobs(prisma, { postings, openUrls }).catch((error) => {
    console.error(`${NAME}: new jobs not noted on existing leads:`, error.message);
    return 0;
  });
  const total = await prisma.jobBoard.count({ where: { active: true } }).catch(() => null);
  console.log(`🧭 ${NAME}: ${boards} of ${total ?? '?'} watched boards read (${unreadable} unreadable, ${added} added from leads${leftOver ? `, ${leftOver} left for the next scan: out of time` : ''}), ${postings.length} new matching postings, ${noted} noted on companies already on the dashboard`);
  return Object.entries(SEARCHES).map(([lob, search]) => ({
    search: { ...search, query: `${NAME}: ${lob === 'Staffing' ? 'new contract IT roles' : lob === 'ERP' ? 'new NetSuite roles' : 'new VB6 / Oracle Forms roles'}` },
    results: postings
      .filter((p) => p.lob === lob)
      .map((p) => ({
        // "Role at Company": the scan reads the employer from " at ".
        title: `${p.title} at ${p.company}`,
        url: p.url,
        // Null when only guessed from the link: the scan looks it up (companyFromJobBoardLink).
        company: p.companyKnown ? p.company : null,
        companyGuess: p.company,
        // The place is a field of the feed, often missing from the text (USA check).
        content: p.location ? `Location: ${p.location}. ${p.text}` : p.text,
        published_date: p.postedAt,
        provider: PROVIDER,
      })),
  }));
}

/**
 * The API: postings matched on watched boards, newest first.
 * @param {{ q?: string, lob?: string, days?: number, limit?: number }} [filters]
 */
async function searchJobs(prisma, { q = '', lob = '', days = 14, limit = 100 } = {}) {
  const since = Date.now() - Math.max(1, days) * 86400000;
  const boards = await prisma.jobBoard.findMany({ where: { matches: { not: null } }, select: { id: true, kind: true, slug: true, company: true, matches: true, checkedAt: true } });
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  const jobs = [];
  for (const board of boards) {
    for (const job of Array.isArray(board.matches) ? board.matches : []) {
      if (!job || !(new Date(job.postedAt).getTime() >= since)) continue;
      if (lob && job.lob !== lob) continue;
      const hay = `${job.title} ${job.company} ${job.location}`.toLowerCase();
      if (words.some((w) => !hay.includes(w))) continue;
      jobs.push({ ...job, careersPage: boardUrl(board.kind, board.slug) });
    }
  }
  jobs.sort((a, b) => String(b.postedAt).localeCompare(String(a.postedAt)));
  return jobs.slice(0, Math.max(1, Math.min(500, limit)));
}

/** Whether the hourly run is due: the boards were last read about an hour ago or more. */
async function jobSearchDue(prisma, now = Date.now()) {
  const last = await prisma.jobBoard.findFirst({ where: { checkedAt: { not: null } }, orderBy: { checkedAt: 'desc' }, select: { checkedAt: true } });
  return !last || now - new Date(last.checkedAt).getTime() >= HOURLY_MINUTES * 60000;
}

/** Watch-list size and freshness, for the API and the scan log. */
async function watchListStats(prisma) {
  const [active, inactive, checkedToday] = await Promise.all([
    prisma.jobBoard.count({ where: { active: true } }),
    prisma.jobBoard.count({ where: { active: false } }),
    prisma.jobBoard.count({ where: { checkedAt: { gte: new Date(Date.now() - 86400000) } } }),
  ]);
  return { name: NAME, boards: active, unreadable: inactive, checkedLast24h: checkedToday, boardsPerScan: BOARDS_PER_SCAN };
}

module.exports = { NAME, PROVIDER, matchJob, nameFromSlug, rememberBoards, rememberLeadBoards, checkBoards, fetchAmzurJobSearch, searchJobs, jobSearchDue, watchListStats };
