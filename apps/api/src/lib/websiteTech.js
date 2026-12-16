// The technologies on a company's website, like builtwith.com (user, 2026-12-16:
// "I want something like" BuiltWith's technology profile; chose the free website
// scan over the paid BuiltWith API). Free: the company's homepage is read once
// and matched against the open-source Wappalyzer fingerprints (simple-wappalyzer,
// about 7,700 technologies, each with a description and categories). Only the
// homepage is read, so it finds fewer than BuiltWith, which crawls many pages
// and keeps history. Saved as signals.websiteTech (lib/websiteTechLookups.js).
// CommonJS so scripts and tests can use it.
const axios = require('axios');
// The fingerprint matcher (wappalyzer-core, CommonJS) is called directly: the
// simple-wappalyzer wrapper reads the HTML with htmlparser2, an ES module that the
// live API's Node can't require(), which took the whole API down (2026-12-16).
// The meta tags, script links and cookies are read here instead.
const core = require('wappalyzer-core');
const { Cookie } = require('tough-cookie');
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

let loaded = false;
function loadFingerprints() {
  if (loaded) return;
  core.setTechnologies(TECHNOLOGIES);
  core.setCategories(CATEGORIES);
  loaded = true;
}

const attribute = (tag, name) => tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))?.slice(2).find((v) => v !== undefined) ?? null;

/** The page's meta tags: { name or property: [content] }. */
function metaTags(html) {
  const meta = {};
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const key = attribute(tag, 'name') || attribute(tag, 'property');
    if (key) meta[key.toLowerCase()] = [attribute(tag, 'content')];
  }
  return meta;
}

/** The page's script links, as full URLs. */
function scriptSources(html, baseUrl) {
  const found = new Set();
  for (const [tag] of html.matchAll(/<script\b[^>]*>/gi)) {
    const src = attribute(tag, 'src');
    if (!src || !src.trim()) continue;
    try {
      found.add(new URL(src, baseUrl).href);
    } catch {
      found.add(src);
    }
  }
  return [...found];
}

/** Response headers as { lower-case name: [values] }, and the cookies they set. */
function headersAndCookies(headers) {
  const normalized = {};
  for (const [name, value] of Object.entries(headers || {})) normalized[name.toLowerCase()] = [].concat(value).map(String);
  const cookies = {};
  for (const header of normalized['set-cookie'] || []) {
    const cookie = Cookie.parse(header);
    if (cookie) (cookies[cookie.key.toLowerCase()] = cookies[cookie.key.toLowerCase()] || []).push(cookie.value);
  }
  return { headers: normalized, cookies };
}

/** The technologies in a page: Wappalyzer's matches with versions and categories. */
async function detect({ url, html, headers: rawHeaders }) {
  loadFingerprints();
  const { headers, cookies } = headersAndCookies(rawHeaders);
  const detections = await core.analyze({ url, meta: metaTags(html), headers, scriptSrc: scriptSources(html, url), cookies, html });
  return core.resolve(detections);
}

/** Fetch one page as HTML: { url (after redirects), html, headers }, or null. */
async function fetchPage(url) {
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
  return { url: response.request?.res?.responseUrl || url, html, headers: response.headers };
}

// The company's own applications linked from its homepage: a client login, a
// customer portal, the product app (user, 2026-12-16: show "for which products
// or applications" a technology is used). Only its own subdomains count
// (portal.acme.com for acme.com), not a vendor's login page, and not the
// blog, careers or help sites.
const APP_LINK = /\b(log ?in|sign ?in|portal|client|customer|member|my account|account login|dashboard|platform|app)\b/i;
const NOT_AN_APP = /^(www\d?|blog|news|press|media|careers|jobs|investors?|ir|shop|store|status|docs?|help|support|community|events|info|go|learn|resources|mail|email|cdn|static|assets|images?|img|files|downloads?|academy|university|partners?)\./i;
const MAX_APP_PAGES = 2;
const baseDomain = (host) => host.replace(/^www\d?\./i, '').toLowerCase();
const clipLabel = (text) => {
  const clean = text.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  return clean.length > 40 ? `${clean.slice(0, 40).replace(/\s\S*$/, '')}…` : clean;
};

/** Links on the homepage to the company's own applications: [{ url, label }]. */
function appLinks(html, pageUrl) {
  let site;
  try {
    site = new URL(pageUrl);
  } catch {
    return [];
  }
  const domain = baseDomain(site.host);
  const found = new Map();
  for (const [, attrs, inner] of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = attribute(`<a ${attrs}>`, 'href');
    if (!href) continue;
    let link;
    try {
      link = new URL(href, pageUrl);
    } catch {
      continue;
    }
    const host = link.host.toLowerCase();
    if (!/^https?:$/.test(link.protocol) || host === site.host.toLowerCase() || baseDomain(host) === domain) continue;
    if (!host.endsWith(`.${domain}`) || NOT_AN_APP.test(host)) continue;
    const label = clipLabel(inner) || attribute(`<a ${attrs}>`, 'title') || '';
    if (!APP_LINK.test(label) && !APP_LINK.test(host.split('.')[0])) continue;
    if (!found.has(host)) found.set(host, { url: `${link.protocol}//${host}${link.pathname}`, label: label || host.split('.')[0] });
    if (found.size >= MAX_APP_PAGES) break;
  }
  return [...found.values()];
}

const asTechnology = (app) => ({
  name: app.name,
  version: app.version || null,
  categories: (app.categories || []).map((c) => c.name || categoryName(c.id) || Object.values(c)[0]).filter(Boolean),
  description: TECHNOLOGIES[app.name]?.description || null,
});

/**
 * Read a company's homepage and the application pages it links to (client
 * login, portal, app), and list the technologies with where each runs.
 * @returns {Promise<{ url: string, technologies: { name: string, version: string | null, categories: string[], description: string | null, usedOn: { page: 'website' | 'app', url: string, label?: string }[] }[], apps: { url: string, label: string, read: boolean }[] } | null>}
 *   null when the homepage can't be read (down, blocked, not HTML).
 */
async function scanWebsite(website) {
  const url = homepage(website);
  if (!url) return null;
  const home = await fetchPage(url);
  if (!home) return null;
  const technologies = new Map();
  const note = (apps, usedOn) => {
    for (const app of apps) {
      const tech = technologies.get(app.name) || { ...asTechnology(app), usedOn: [] };
      if (!tech.version && app.version) tech.version = app.version;
      if (!tech.usedOn.some((u) => u.url === usedOn.url)) tech.usedOn.push(usedOn);
      technologies.set(app.name, tech);
    }
  };
  note(await detect(home), { page: 'website', url: home.url });
  const apps = [];
  for (const link of appLinks(home.html, home.url)) {
    const page = await fetchPage(link.url);
    apps.push({ url: link.url, label: link.label, read: !!page });
    if (page) note(await detect(page), { page: 'app', url: page.url, label: link.label });
  }
  return { url: home.url, technologies: [...technologies.values()], apps, rule: WEBSITE_RULE };
}
// 2: each technology says which page it runs on: the public website, or an
// application the homepage links to (2026-12-16).
const WEBSITE_RULE = 'web-v2';

module.exports = { scanWebsite, detect, describe, homepage, appLinks, WEBSITE_RULE };
