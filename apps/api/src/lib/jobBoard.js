// Open roles on a company's public Greenhouse / Lever / Ashby job board (free,
// no key). "3+ open IT roles" is the main Extended Teams trigger in the ICP
// sheet, and a strong staffing signal; funded companies are checked for 2+.
// CommonJS so scripts and tests can use it.
const axios = require('axios');
const { isItRole } = require('./staffing');
const { NETSUITE_TITLE } = require('./netsuiteHiring');

const TIMEOUT_MS = 10000;
const cache = new Map(); // "kind:slug:text" -> Promise<jobs | null>

/** The board behind a job link: { kind: 'greenhouse' | 'lever' | 'ashby', slug } or null. */
function jobBoardOf(url) {
  const link = String(url || '');
  const greenhouse = link.match(/(?:job-boards|boards)(?:\.eu)?\.greenhouse\.io\/([^/?#]+)/i);
  if (greenhouse) return { kind: 'greenhouse', slug: greenhouse[1] };
  const lever = link.match(/jobs\.(?:eu\.)?lever\.co\/([^/?#]+)/i);
  if (lever) return { kind: 'lever', slug: lever[1] };
  const ashby = link.match(/jobs\.ashbyhq\.com\/([^/?#]+)/i);
  if (ashby) return { kind: 'ashby', slug: ashby[1] };
  return null;
}

/** The public careers page for a board. */
function boardUrl(kind, slug) {
  return { greenhouse: `https://job-boards.greenhouse.io/${slug}`, lever: `https://jobs.lever.co/${slug}`, ashby: `https://jobs.ashbyhq.com/${slug}` }[kind];
}

const plain = (html) =>
  String(html || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Every open job on a board, or null when the board doesn't exist / can't be read.
 * @param {'greenhouse' | 'lever' | 'ashby'} kind
 * @param {string} slug
 * @param {{ withText?: boolean, timeout?: number }} [options] withText: include job descriptions (for skills).
 * @returns {Promise<{ title: string, location: string, text: string }[] | null>}
 */
function boardJobs(kind, slug, { withText = false, timeout = TIMEOUT_MS } = {}) {
  const key = `${kind}:${String(slug).toLowerCase()}:${withText ? 'text' : 'titles'}`;
  if (!cache.has(key)) {
    const request = (async () => {
      try {
        if (kind === 'greenhouse') {
          const { data } = await axios.get(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs${withText ? '?content=true' : ''}`, { timeout });
          if (!data || !Array.isArray(data.jobs)) return null;
          return data.jobs.map((job) => ({ title: job.title || '', location: job.location?.name || '', text: withText ? plain(job.content) : '' }));
        }
        if (kind === 'lever') {
          const { data } = await axios.get(`https://api.lever.co/v0/postings/${slug}?mode=json`, { timeout });
          if (!Array.isArray(data)) return null;
          return data.map((job) => ({
            title: job.text || '',
            location: job.categories?.location || '',
            text: withText ? [job.descriptionPlain, ...(job.lists || []).map((list) => plain(list.content))].filter(Boolean).join(' ') : '',
          }));
        }
        if (kind === 'ashby') {
          const { data } = await axios.get(`https://api.ashbyhq.com/posting-api/job-board/${slug}`, { timeout });
          if (!data || !Array.isArray(data.jobs)) return null;
          return data.jobs.map((job) => ({ title: job.title || '', location: job.location || '', text: withText ? job.descriptionPlain || plain(job.descriptionHtml) : '' }));
        }
        return null;
      } catch {
        return null;
      }
    })();
    cache.set(key, request);
  }
  return cache.get(key);
}

/** Count IT roles among job titles (internships and non-IT roles don't count). */
function countItRoles(titles) {
  return (titles || []).filter((title) => isItRole(title)).length;
}

// Role titles kept on the lead as proof of the count (the careers page link
// shows the rest).
const MAX_ROLES_KEPT = 40;

/**
 * Open IT roles on the company's board, with the titles and the careers page
 * so the count can be checked.
 * @param {string} url A Greenhouse / Lever / Ashby job link.
 * @returns {Promise<{ itRoles: number, totalRoles: number, roles: { title: string, location: string | null }[], boardUrl: string, board: string } | null>}
 *   null when it isn't a job board link or the board can't be read.
 */
async function openItRoles(url) {
  const board = jobBoardOf(url);
  if (!board) return null;
  const jobs = await boardJobs(board.kind, board.slug);
  if (!jobs) return null;
  const it = jobs.filter((job) => isItRole(job.title));
  // NetSuite roles among all jobs (a "NetSuite Financial Analyst" isn't counted as IT).
  const netsuite = jobs.filter((job) => NETSUITE_TITLE.test(job.title || ''));
  return {
    itRoles: it.length,
    netsuiteRoles: netsuite.length,
    netsuiteTitles: netsuite.slice(0, MAX_ROLES_KEPT).map((job) => job.title.trim()),
    totalRoles: jobs.length,
    roles: it.slice(0, MAX_ROLES_KEPT).map((job) => ({ title: job.title.trim(), location: job.location || null })),
    boardUrl: boardUrl(board.kind, board.slug),
    board: board.kind,
  };
}

/** Board slugs to try for a company name: "Q-CTRL" -> ['qctrl', 'q-ctrl']. */
function slugsFor(name) {
  const base = String(name || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\b(inc|llc|ltd|limited|corp|corporation|co|gmbh|plc)\b\.?/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim();
  if (!base) return [];
  const words = base.split(/[\s-]+/).filter(Boolean);
  // Only full-name slugs: a first-word guess ("nova") too often finds another company.
  return [...new Set([words.join(''), words.join('-')])].filter((slug) => slug.length >= 3);
}

/**
 * The company's careers board, found by name (free). Tries Greenhouse, Lever
 * and Ashby with full-name slugs; the board with the most jobs wins.
 * @param {string} name
 * @returns {Promise<{ kind: string, slug: string, url: string, jobs: { title: string, location: string, text: string }[] } | null>}
 */
async function findCareersBoard(name) {
  const tries = slugsFor(name).flatMap((slug) => ['greenhouse', 'lever', 'ashby'].map((kind) => ({ kind, slug })));
  const found = await Promise.all(tries.map(async ({ kind, slug }) => ({ kind, slug, jobs: await boardJobs(kind, slug, { withText: true, timeout: 7000 }) })));
  // The board must be this company's: its job descriptions name the company
  // (a "genesis" board can belong to another Genesis).
  const key = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const nameKey = key(name);
  const isTheirs = (jobs) => !jobs.some((job) => job.text) || jobs.some((job) => key(job.text).includes(nameKey));
  const best = found
    .filter((board) => board.jobs && board.jobs.length && isTheirs(board.jobs))
    .sort((a, b) => b.jobs.length - a.jobs.length)[0];
  return best ? { kind: best.kind, slug: best.slug, url: boardUrl(best.kind, best.slug), jobs: best.jobs } : null;
}

/**
 * One Ashby posting, read from the company's public board (Ashby has no
 * per-job API). Forward Deployed Engineer roles are mostly on Ashby boards.
 * @param {string} url An Ashby job link (jobs.ashbyhq.com/<board>/<job id>).
 * @returns {Promise<object | null | undefined>} the posting; null when the board
 *   was read and the job isn't on it (closed); undefined when it isn't an Ashby
 *   job link or the board can't be read (unknown).
 */
async function ashbyPosting(url, { timeout = TIMEOUT_MS } = {}) {
  const match = String(url || '').match(/jobs\.ashbyhq\.com\/([^/?#]+)\/([0-9a-f-]{36})/i);
  if (!match) return undefined;
  const key = `ashby-postings:${match[1].toLowerCase()}`;
  if (!cache.has(key)) {
    cache.set(
      key,
      axios
        .get(`https://api.ashbyhq.com/posting-api/job-board/${match[1]}`, { timeout })
        .then(({ data }) => (data && Array.isArray(data.jobs) ? data.jobs : undefined))
        .catch(() => undefined)
    );
  }
  const jobs = await cache.get(key);
  if (!jobs) return undefined;
  return jobs.find((job) => String(job.id).toLowerCase() === match[2].toLowerCase()) || null;
}

module.exports = { openItRoles, countItRoles, jobBoardOf, boardJobs, boardUrl, slugsFor, findCareersBoard, ashbyPosting };
