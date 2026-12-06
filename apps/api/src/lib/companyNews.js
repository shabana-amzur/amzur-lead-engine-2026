// A lead's company news (routes/leads.ts GET /:id/company/news): Google News
// headlines that are about THIS company, not another one with the same name.
// A plain "name in headline" match kept "Karat Packaging" and "14-Karat gold"
// for Karat (an interviewing platform) and an Icelandic garden for Gyde (an
// insurance group), and the outreach plan quoted them (2026-12-06). So:
// 1. rules: the name as a whole word, not a "14-Karat" / "24 Karat" measure;
// 2. the AI (gpt-4o-mini) compares the rest with what the company does and
//    keeps only headlines about it. Without a model or a description, only the
//    rules apply. CommonJS so scripts and tests can use it.

// Stored news without this version is filtered again (the endpoint refetches).
const NEWS_VERSION = 2;
const MODEL = process.env.OPENAI_NEWS_MODEL || 'gpt-4o-mini';
let openai = null;

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The company name used to search and match headlines ("Acme, Inc." → "Acme"). */
function newsName(companyName) {
  return String(companyName || '').replace(/,?\s+(inc|llc|ltd|corp|corporation|co)\.?$/i, '').trim();
}

/** Rule check: the headline names the company as a word, not as a measure ("14-Karat"). */
function namesCompany(title, name) {
  if (!title || !name) return false;
  const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])(${escape(name)})(?![\\p{L}\\p{N}])`, 'giu');
  for (const match of String(title).matchAll(pattern)) {
    const before = String(title).slice(0, match.index + match[1].length);
    if (/\d\s*-?\s*$/.test(before)) continue; // "14-Karat", "24 Karat"
    return true;
  }
  return false;
}

/** What the company does, for the AI: its own description first. */
function companyContext(lead) {
  const s = (lead && lead.signals) || {};
  const company = s.company || {};
  return [company.linkedinDescription, company.description, company.aiIndustry, lead.industry && lead.industry !== 'Other' ? `Industry: ${lead.industry}` : null, company.website || lead.website]
    .filter(Boolean)
    .join('\n')
    .slice(0, 1200);
}

const PROMPT = `You check news headlines for a sales team. Given a company (its name and what it does) and numbered headlines that contain its name, return the numbers of the headlines that are about THIS company. Keep every headline about this company, whatever the topic: products, funding, deals and acquisitions (including being acquired), results, stock and earnings, lawsuits, leadership and former staff, strategy. Drop headlines about a different company, place, person or thing that shares the name (e.g. "Karat Packaging" or "24-karat gold" for Karat, an interviewing platform; an obituary of someone named Myers; a word in another language). Return only JSON: {"about": [numbers]}.`;

async function defaultAsk(user) {
  if (!process.env.OPENAI_API_KEY) return null;
  if (!openai) {
    const OpenAI = require('openai');
    openai = new (OpenAI.default || OpenAI)({ apiKey: process.env.OPENAI_API_KEY, timeout: 20000, maxRetries: 1 });
  }
  const completion = await openai.chat.completions.create({
    model: MODEL,
    temperature: 0,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: PROMPT },
      { role: 'user', content: user },
    ],
  });
  return JSON.parse(completion.choices[0].message.content || '{}');
}

/**
 * Keep the headlines about the lead's company.
 * @param {any} lead
 * @param {Array<{title: string}>} items
 * @param {{ ask?: (user: string) => Promise<any> }} [opts] ask: the model call (tests)
 * @returns {Promise<{ items: any[], checkedBy: 'ai' | 'rules' }>}
 */
async function filterCompanyNews(lead, items, { ask = defaultAsk } = {}) {
  const name = newsName(lead.companyName);
  const named = (items || []).filter((item) => namesCompany(item.title, name));
  const context = companyContext(lead);
  if (!named.length || !context) return { items: named, checkedBy: 'rules' };
  try {
    const answer = await ask(`Company: ${name}\nWhat it does:\n${context}\n\nHeadlines:\n${named.map((item, i) => `${i + 1}. ${item.title}`).join('\n')}`);
    if (!answer || !Array.isArray(answer.about)) return { items: named, checkedBy: 'rules' };
    const keep = new Set(answer.about.map(Number));
    return { items: named.filter((_, i) => keep.has(i + 1)), checkedBy: 'ai' };
  } catch (error) {
    console.error('Company news check failed:', error && error.message);
    return { items: named, checkedBy: 'rules' };
  }
}

module.exports = { filterCompanyNews, namesCompany, newsName, companyContext, NEWS_VERSION };
