// The technologies on a company's website, like builtwith.com (user, 2026-12-16:
// "I want something like" BuiltWith's technology profile; chose the free website
// scan over the paid BuiltWith API). Free: the company's homepage is read once
// and matched against the open-source Wappalyzer fingerprints (simple-wappalyzer,
// about 7,700 technologies, each with a description and categories). Only the
// homepage is read, so it finds fewer than BuiltWith, which crawls many pages
// and keeps history. Saved as signals.websiteTech (lib/websiteTechLookups.js).
// CommonJS so scripts and tests can use it.
const axios = require('axios');
// The scanner itself loads only when a scan runs: one of its parts (htmlparser2)
// is an ES module that older Node versions can't require(), and loading it with
// the API took the whole API down on Vercel (2026-12-16). The fingerprint data
// below is plain JSON and always loads.
let scanner;
function loadScanner() {
  if (scanner === undefined) {
    try {
      scanner = require('simple-wappalyzer');
    } catch (error) {
      console.error('Website scanner unavailable:', error.code || error.message);
      scanner = null;
    }
  }
  return scanner;
}
const TECHNOLOGIES = require('simple-wappalyzer/src/technologies.json');
const CATEGORIES = require('simple-wappalyzer/src/categories.json');

const TIMEOUT_MS = 12000;
const MAX_BYTES = 3 * 1024 * 1024;
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

// Descriptions by name, any case, for technologies Apollo or the job ads name too.
const byLowerName = new Map(Object.keys(TECHNOLOGIES).map((name) => [name.toLowerCase(), name]));
const ALIASES = { aws: 'Amazon Web Services', gcp: 'Google Cloud', 'google cloud': 'Google Cloud', azure: 'Microsoft Azure', '.net': 'Microsoft ASP.NET', 'c#': 'C#', llms: null, sql: null };

/** Wappalyzer's one-line description of a technology, or null. */
function describe(name) {
  const key = String(name || '').toLowerCase();
  const alias = Object.prototype.hasOwnProperty.call(ALIASES, key) ? ALIASES[key] : undefined;
  if (alias === null) return null;
  const found = alias || byLowerName.get(key);
  return (found && TECHNOLOGIES[found]?.description) || null;
}

/** The homepage of a company website ("acme.com/about" -> "https://acme.com/"). */
function homepage(website) {
  const raw = String(website || '').trim();
  if (!raw) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return `${url.protocol}//${url.host}/`;
  } catch {
    return null;
  }
}

const categoryName = (id) => CATEGORIES[id]?.name || null;

/**
 * Read a company's homepage and list its technologies.
 * @returns {Promise<{ url: string, technologies: { name: string, version: string | null, categories: string[], description: string | null }[] } | null>}
 *   null when the site can't be read (down, blocked, not HTML).
 */
async function scanWebsite(website) {
  const url = homepage(website);
  const wappalyzer = loadScanner();
  if (!url || !wappalyzer) return null;
  let response;
  try {
    response = await axios.get(url, {
      timeout: TIMEOUT_MS,
      maxContentLength: MAX_BYTES,
      maxRedirects: 5,
      responseType: 'text',
      transformResponse: (data) => data,
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml' },
      validateStatus: (status) => status < 400,
    });
  } catch {
    return null;
  }
  const html = typeof response.data === 'string' ? response.data : '';
  if (!/<html|<head|<body/i.test(html)) return null;
  const finalUrl = response.request?.res?.responseUrl || url;
  const apps = await wappalyzer({ url: finalUrl, html, headers: response.headers });
  return {
    url: finalUrl,
    technologies: apps.map((app) => ({
      name: app.name,
      version: app.version || null,
      categories: (app.categories || []).map((c) => c.name || categoryName(c.id) || Object.values(c)[0]).filter(Boolean),
      description: TECHNOLOGIES[app.name]?.description || null,
    })),
  };
}

/** Whether the scanner can run on this Node version. */
const scannerAvailable = () => !!loadScanner();

module.exports = { scanWebsite, describe, homepage, scannerAvailable };
