// The submission / closing date of an RFP or tender (decided 2026-12-03): read
// from the RFP page itself ("Proposals are due January 15, 2026", "Closing
// date: 15/01/2026"), else from the headline and snippet. When the page
// mentions a deadline that the rules can't read, the AI reads it (OpenAI,
// gpt-4o-mini). Google News article links are never fetched: Google's
// robots.txt disallows them, so news leads use the headline and snippet only.
// Stored as signals.rfp.detectedDeadline; a deadline set by hand
// (signals.rfp.deadline) always wins. CommonJS so scripts and tests can use it.
const axios = require('axios');

const TIMEOUT_MS = 10000;
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (compatible; LeadEngine/1.0)', Accept: 'text/html,application/xhtml+xml' };
const MONTH_NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
// Words that introduce a submission deadline.
const KEYWORD =
  '(?:due(?:\\s+date)?|deadline|closing\\s+date|closes|close\\s+date|closing|submission(?:s)?(?:\\s+date)?|submit(?:ted)?|responses?|proposals?|bids?|quotes?|quotations?|offers?|applications?|tenders?)';
// A date in the common formats, captured as named parts.
const DATE =
  `(?:${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})` + // January 15, 2026
  `|(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH},?\\s+(\\d{4})` + // 15 January 2026
  `|(\\d{4})-(\\d{2})-(\\d{2})` + // 2026-01-15
  `|(\\d{1,2})/(\\d{1,2})/(\\d{4}))`; // 01/15/2026 (US) or 15/01/2026
const DEADLINE = new RegExp(`\\b${KEYWORD}\\b[^.;]{0,80}?${DATE}`, 'gi');
const NOT_SUBMISSION = /\b(questions?|inquir(y|ies)|clarifications?|pre-?(bid|proposal|submission)|site visit|intent to (bid|propose|respond)|registration|meeting|conference|webinar|walk-?through|award(ed)?|released|issued|posted|published)\b/i;
const MENTIONS_DEADLINE = new RegExp(`\\b(due|deadline|closing date|submission|proposals? (are )?due|bids? (are )?due)\\b`, 'i');

const month = (name) => MONTH_NAMES.indexOf(String(name).toLowerCase().slice(0, 3));
const iso = (y, m, d) => {
  const date = new Date(Date.UTC(y, m, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : null;
};

function parseMatch(g) {
  if (g[1]) return iso(+g[3], month(g[1]), +g[2]);
  if (g[4]) return iso(+g[6], month(g[5]), +g[4]);
  if (g[7]) return iso(+g[7], +g[8] - 1, +g[9]);
  if (g[10]) {
    const [a, b, y] = [+g[10], +g[11], +g[12]];
    // US order unless the first number can't be a month (15/01/2026).
    return a > 12 ? iso(y, b - 1, a) : iso(y, a - 1, b);
  }
  return null;
}

/**
 * The deadline stated in a text, YYYY-MM-DD, with the words around it; the
 * earliest one that falls after the posting date (up to 18 months later).
 * @returns {{ deadline: string, quote: string } | null}
 */
function deadlineInText(text, postedAt) {
  const clean = String(text || '').replace(/\s+/g, ' ');
  const from = postedAt ? new Date(postedAt).getTime() - 2 * 86400000 : Date.now() - 365 * 86400000;
  const to = from + 548 * 86400000;
  const found = [];
  for (const match of clean.matchAll(DEADLINE)) {
    // Deadlines for questions, pre-bid meetings or registration are not the submission deadline.
    // (Only the same sentence counts: "Pre-bid meeting Dec 1. Proposals due Dec 20.")
    const window = clean.slice(Math.max(0, match.index - 40), match.index);
    const before = window.slice(Math.max(window.lastIndexOf('. '), window.lastIndexOf('; ')) + 1);
    if (NOT_SUBMISSION.test(`${before}${match[0]}`)) continue;
    const date = parseMatch(match);
    if (!date) continue;
    const time = new Date(`${date}T00:00:00Z`).getTime();
    if (time < from || time > to) continue;
    found.push({ deadline: date, quote: match[0].trim().slice(0, 160) });
  }
  found.sort((a, b) => a.deadline.localeCompare(b.deadline));
  return found[0] || null;
}

const stripTags = (html) =>
  String(html || '')
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, ' ')
    .trim();

/** The page's text, or null (not fetched: Google News links, PDFs, errors). */
async function pageText(url) {
  if (!url || /(^|\.)news\.google\.com\//i.test(url.replace(/^https?:\/\//, '')) || /\.pdf($|\?)/i.test(url)) return null;
  try {
    const { data, headers } = await axios.get(url, { timeout: TIMEOUT_MS, headers: HEADERS, maxContentLength: 3e6, responseType: 'text' });
    if (!/html|text/i.test(String(headers['content-type'] || 'text/html'))) return null;
    return stripTags(data).slice(0, 200000);
  } catch {
    return null;
  }
}

let openai = null;
let aiDisabled = !process.env.OPENAI_API_KEY;
async function deadlineByAi(text, postedAt) {
  if (aiDisabled) return null;
  // Only the passages that talk about deadlines (keeps the request small).
  const passages = [];
  const clean = String(text || '');
  const re = /\b(due|deadline|closing|submission|submit|proposals?|bids?|responses?)\b/gi;
  let m;
  while ((m = re.exec(clean)) && passages.join(' ').length < 3500) passages.push(clean.slice(Math.max(0, m.index - 160), m.index + 220));
  if (!passages.length) return null;
  try {
    if (!openai) {
      const OpenAI = require('openai');
      openai = new (OpenAI.default || OpenAI)({ apiKey: process.env.OPENAI_API_KEY });
    }
    const completion = await openai.chat.completions.create({
      model: process.env.OPENAI_INTENT_MODEL || 'gpt-4o-mini',
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'From passages of an RFP / tender / procurement page, give the deadline for submitting proposals, bids or responses. Not a question deadline, pre-bid meeting or award date. Return only JSON: {"deadline": "YYYY-MM-DD" or null, "quote": "<the words that state it>"}.',
        },
        { role: 'user', content: `Posted: ${postedAt || 'unknown'}\n\n${passages.join('\n…\n')}` },
      ],
    });
    const parsed = JSON.parse(completion.choices[0].message.content || '{}');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(parsed.deadline || '')) return null;
    return { deadline: parsed.deadline, quote: String(parsed.quote || '').slice(0, 160) };
  } catch (error) {
    if ([401, 403, 404].includes(error?.status) || ['insufficient_quota', 'billing_not_active'].includes(error?.code)) aiDisabled = true;
    return null;
  }
}

/**
 * The RFP's submission deadline, where it was read, and the words that state it.
 * @param {{ url?: string, title?: string, text?: string, postedAt?: string|null }} item
 * @returns {Promise<{ detectedDeadline: string, deadlineFrom: string, deadlineQuote: string } | null>}
 */
async function findRfpDeadline({ url, title = '', text = '', postedAt = null }) {
  const fromSnippet = deadlineInText(`${title}. ${text}`, postedAt);
  if (fromSnippet) return { detectedDeadline: fromSnippet.deadline, deadlineFrom: 'Headline / search snippet', deadlineQuote: fromSnippet.quote };
  const page = await pageText(url);
  if (!page) return null;
  const fromPage = deadlineInText(page, postedAt);
  if (fromPage) return { detectedDeadline: fromPage.deadline, deadlineFrom: 'The RFP page', deadlineQuote: fromPage.quote };
  if (!MENTIONS_DEADLINE.test(page)) return null;
  const byAi = await deadlineByAi(page, postedAt);
  return byAi ? { detectedDeadline: byAi.deadline, deadlineFrom: 'The RFP page (read by AI)', deadlineQuote: byAi.quote } : null;
}

module.exports = { findRfpDeadline, deadlineInText, pageText };
