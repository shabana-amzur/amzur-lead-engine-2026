// How many IT roles a company has open, from its public Greenhouse / Lever job
// board (free, no key). "3+ open IT roles" is the main Extended Teams trigger
// in the ICP sheet, and a strong staffing signal. CommonJS so scripts and tests
// can use it.
const axios = require('axios');
const { isItRole } = require('./staffing');

const TIMEOUT_MS = 10000;
const cache = new Map(); // board key -> Promise<{ itRoles, totalRoles } | null>

/** The board behind a job link: { kind: 'greenhouse' | 'lever', slug } or null. */
function jobBoardOf(url) {
  const link = String(url || '');
  const greenhouse = link.match(/(?:job-boards|boards)(?:\.eu)?\.greenhouse\.io\/([^/?#]+)/i);
  if (greenhouse) return { kind: 'greenhouse', slug: greenhouse[1] };
  const lever = link.match(/jobs\.(?:eu\.)?lever\.co\/([^/?#]+)/i);
  if (lever) return { kind: 'lever', slug: lever[1] };
  return null;
}

/** Count IT roles among job titles (internships and non-IT roles don't count). */
function countItRoles(titles) {
  return (titles || []).filter((title) => isItRole(title)).length;
}

/**
 * @param {string} url A Greenhouse / Lever job link.
 * @returns {Promise<{ itRoles: number, totalRoles: number } | null>} null when it
 *   isn't a job board link or the board can't be read.
 */
function openItRoles(url) {
  const board = jobBoardOf(url);
  if (!board) return Promise.resolve(null);
  const key = `${board.kind}:${board.slug.toLowerCase()}`;
  if (!cache.has(key)) {
    const request = (async () => {
      try {
        const titles =
          board.kind === 'greenhouse'
            ? ((await axios.get(`https://boards-api.greenhouse.io/v1/boards/${board.slug}/jobs`, { timeout: TIMEOUT_MS })).data.jobs || []).map((job) => job.title)
            : ((await axios.get(`https://api.lever.co/v0/postings/${board.slug}?mode=json`, { timeout: TIMEOUT_MS })).data || []).map((job) => job.text);
        return { itRoles: countItRoles(titles), totalRoles: titles.length };
      } catch {
        return null;
      }
    })();
    cache.set(key, request);
  }
  return cache.get(key);
}

module.exports = { openItRoles, countItRoles, jobBoardOf };
