// The publisher's own article for leads found through Google News (user,
// 2026-12-07: "View the full press release" should open the article, not a
// Google search). Google News feed links (news.google.com/rss/articles/...)
// are redirects that often 404 in the browser, so after each scan the
// article is looked up once per lead with one Brave search (Brave's free
// monthly credit, capped in lib/searchProviders.js; never a paid fallback):
// the exact headline, a result whose title matches it. Stored as
// signals.articleUrl; signals.articleChecked marks the lookup as done.
const axios = require('axios');
const { searchWeb } = require('./searchProviders');
const { isSalesLead } = require('./salesLeads');

const GOOGLE_NEWS = /^https?:\/\/news\.google\.com\//i;
const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return null;
  }
};
const words = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9$]+/g, ' ').trim().split(' ').filter((w) => w.length > 2);
const squash = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** The publisher named on the lead ("Funding news + careers page (Unite.AI)", "Published by"). */
function publisherOf(lead) {
  const facts = (lead.signals && lead.signals.requirement && lead.signals.requirement.facts) || [];
  const fact = facts.find((f) => f && f.label === 'Published by');
  const named = fact ? fact.value : (String(lead.source || '').match(/\(([^()]+)\)\s*$/) || [])[1];
  return named && named !== 'Google News' ? named : null;
}

/**
 * The article among search results: most of the headline's words in its
 * title, not a Google page; a host that looks like the publisher wins.
 */
function pickArticle(results, title, publisher) {
  return sameStory(results, title, publisher)[0]?.url || null;
}

/** The search results that tell this story, the best copy of it first. */
function sameStory(results, title, publisher) {
  const want = words(title);
  if (!want.length) return [];
  const pub = squash(publisher);
  return (results || [])
    .map((r) => {
      const host = hostOf(r.url);
      if (!host || /(^|\.)google\.[a-z.]+$/.test(host)) return null;
      const got = new Set(words(r.title));
      const share = want.filter((w) => got.has(w)).length / want.length;
      const fromPublisher = pub.length >= 4 && squash(host).includes(pub.replace(/(com|net|org|ai)$/, '')) ? 1 : 0;
      return { url: r.url, content: r.content || '', share, fromPublisher };
    })
    .filter((r) => r && r.share >= 0.7)
    .sort((a, b) => b.fromPublisher - a.fromPublisher || b.share - a.share);
}

// A page that is gone (404 / 410). Sites that refuse scripts (403, bot
// checks) open in a browser, so only a definite "not found" counts.
async function isGone(url) {
  try {
    const res = await axios.get(url, { timeout: 15000, maxRedirects: 5, validateStatus: () => true, headers: { 'User-Agent': 'Mozilla/5.0' }, responseType: 'stream' });
    if (res.data && res.data.destroy) res.data.destroy();
    return res.status === 404 || res.status === 410;
  } catch {
    return false;
  }
}

/**
 * One story: its article URL (null when none was found, or it is gone) and
 * what the search shows of it, the headline included. Excerpts only: many news
 * sites refuse scripts. lib/companyMatch.js reads the text.
 */
async function findStory({ title, publisher }, { search = searchWeb, gone = isGone } = {}) {
  if (!title) return { url: null, text: '' };
  const res = await search(`"${title}"${publisher ? ` ${publisher}` : ''}`, { only: 'brave', maxResults: 8 });
  // Brave not configured, over its monthly limit or down: not "no article".
  if (!res.provider) throw new Error((res.errors && res.errors[0] && res.errors[0].message) || 'Brave search unavailable');
  const copies = sameStory(res.results, title, publisher);
  const url = copies[0]?.url || null;
  return { url: url && !(await gone(url)) ? url : null, text: [title, ...copies.map((copy) => copy.content)].filter(Boolean).join(' \n ') };
}

/** One lead's article URL, or null when none was found (or it is gone). */
const findArticle = async (story, options) => (await findStory(story, options)).url;

/** Leads with a Google News link and no article lookup yet, newest first. */
async function resolveNewsLinks(prisma, { limit = 15, until = Infinity, search, gone, log = console.log } = {}) {
  const leads = (await prisma.lead.findMany({ select: { id: true, companyName: true, source: true, signals: true }, orderBy: { discoveredAt: 'desc' } })).filter((lead) => !isSalesLead(lead));
  const todo = leads.filter((lead) => {
    const s = lead.signals || {};
    return GOOGLE_NEWS.test(s.tavilyUrl || '') && !s.articleChecked && s.sourceTitle;
  });
  let found = 0;
  for (const lead of todo.slice(0, limit)) {
    if (Date.now() > until) break;
    let url = null;
    try {
      url = await findArticle({ title: lead.signals.sourceTitle, publisher: publisherOf(lead) }, { search, ...(gone ? { gone } : {}) });
    } catch (error) {
      log(`   Article lookup stopped: ${error.message}`);
      break; // Brave's monthly limit reached or unavailable: try again next scan
    }
    const fresh = await prisma.lead.findUnique({ where: { id: lead.id }, select: { signals: true } });
    await prisma.lead.update({
      where: { id: lead.id },
      data: { signals: { ...(fresh.signals || {}), articleUrl: url, articleChecked: new Date().toISOString() } },
    });
    if (url) found++;
    log(`   Article: ${lead.companyName}: ${url || 'not found'}`);
  }
  return { checked: Math.min(todo.length, limit), found, waiting: Math.max(0, todo.length - limit) };
}

module.exports = { resolveNewsLinks, findStory, findArticle, pickArticle, publisherOf, GOOGLE_NEWS };
