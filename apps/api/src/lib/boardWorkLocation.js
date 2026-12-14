// Where the work happens, read by rule from a job board's own posting fields
// (user, 2026-12-07: "instead of OpenAI, any other way?"). Ashby and Lever say
// remote / hybrid / on-site and the location outright; Greenhouse gives the
// location name ("Remote - US", "Hybrid - New York"). The posting text adds
// "work from anywhere" and "5 days/week in-office".
//
// Used before the model: a job-board lead's work location stays right when
// the model is down, and costs nothing. When the fields don't settle it
// (e.g. "Remote" with no country and no "anywhere"), the answer is null and
// the eligibility agent's reading is kept.
// CommonJS so scripts and tests can use it.
const axios = require('axios');
const { ashbyPosting } = require('./jobBoard');
const { deliveryOptions, travelQuote, ANYWHERE_SENTENCE } = require('./workLocation');

const TIMEOUT_MS = 8000;
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (compatible; LeadEngine/1.0)' };

const decode = (html) =>
  String(html || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;/g, '’')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
// Block ends become line breaks, so a quote stops at the end of its line or bullet.
const plain = (html) =>
  decode(decode(html))
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d|ul|ol|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();

/**
 * The posting's location fields and text, from the board's public API.
 * @returns {Promise<{ board: string, location: string | null, workplace: string | null, others: string[], text: string } | null>}
 */
async function postingFields(url) {
  const link = String(url || '');
  if (link.includes('ashbyhq.com')) {
    const posting = await ashbyPosting(link, { timeout: TIMEOUT_MS });
    if (!posting) return null;
    return {
      board: 'Ashby',
      location: posting.location || null,
      workplace: posting.workplaceType || null,
      others: (posting.secondaryLocations || []).map((place) => (place && (place.location || place)) || '').filter((place) => typeof place === 'string' && place),
      text: plain(posting.descriptionHtml),
    };
  }
  const lever = link.match(/jobs\.(?:eu\.)?lever\.co\/([^/?#]+)\/([0-9a-f-]{36})/i);
  if (lever) {
    const host = link.includes('.eu.lever.co') ? 'api.eu.lever.co' : 'api.lever.co';
    const { data } = await axios.get(`https://${host}/v0/postings/${lever[1]}/${lever[2]}`, { timeout: TIMEOUT_MS, headers: HEADERS });
    const lists = (data.lists || []).map((list) => `${list.text} ${list.content}`).join(' ');
    return {
      board: 'Lever',
      location: data.categories?.location || null,
      workplace: data.workplaceType && data.workplaceType !== 'unspecified' ? data.workplaceType : null,
      others: (data.categories?.allLocations || []).filter((place) => place && place !== data.categories?.location),
      text: plain(`${data.description || ''} ${lists} ${data.additional || ''}`),
    };
  }
  const greenhouse = link.match(/greenhouse\.io\/(?:embed\/job_app\?for=)?([^/?#]+)\/jobs\/(\d+)/);
  if (greenhouse) {
    const { data } = await axios.get(`https://boards-api.greenhouse.io/v1/boards/${greenhouse[1]}/jobs/${greenhouse[2]}`, { timeout: TIMEOUT_MS, headers: HEADERS });
    return { board: 'Greenhouse', location: data.location?.name || null, workplace: null, others: [], text: plain(data.content) };
  }
  return null;
}

const REMOTE = /\bremote\b/i;
const HYBRID = /\bhybrid\b/i;
const ANYWHERE_PLACE = /\b(anywhere|worldwide|global|international)\b/i;
// Several places, or a choice ("New York, NY or Remote"): not one answer.
const SEVERAL = /;|•|\bor\b|\band\b|\//i;
// "5 days/week in-office", "in the office five days a week".
const FULL_WEEK_IN_OFFICE = /[^.\n]{0,80}\b(5|five) days?\s*(\/|a|per)\s*week\b[^.\n]{0,40}\b(in[- ]office|in the office|on[- ]?site|in[- ]person)\b[^.\n]{0,80}|[^.\n]{0,80}\b(in[- ]office|in the office|on[- ]?site|in[- ]person)\b[^.\n]{0,40}\b(5|five) days?\s*(\/|a|per)\s*week\b[^.\n]{0,80}/i;
// "must be based in the United States", "candidates must reside in Germany".
const IN_COUNTRY = /\b(?:must|need to|required to)\s+(?:be\s+)?(?:based|reside|residing|live|living|located)\s+in\s+(?:the\s+)?([A-Z][A-Za-z.]+(?:\s+[A-Z][A-Za-z.]+){0,2})/;

/** The place without "Remote" / "(Hybrid)" / punctuation: "Remote (US)" → "US"; "" for plain "Remote". */
const cleanPlace = (location) =>
  String(location || '')
    .replace(/\(\s*(remote|hybrid|on[- ]?site|in[- ]office)\s*\)/gi, ' ')
    .replace(/\b(remote|hybrid)\b/gi, ' ')
    .replace(/\b(only|first|friendly)\b/gi, ' ')
    .replace(/[()[\]|:]+/g, ' ')
    .replace(/\s+([,;])/g, '$1')
    .replace(/^[\s,;\-–—]+|[\s,;\-–—]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const header = (fields) => [fields.location && `Location: ${fields.location}`, fields.workplace && `Workplace: ${fields.workplace}`].filter(Boolean).join(' · ');

/**
 * The work location the posting's fields state outright, or null when they
 * don't settle it. Conservative on purpose: a bare city ("Chicago") is left
 * to the eligibility agent, which reads "hybrid, 3 days in the office" in the
 * text (2026-12-07 trial: a city alone was hybrid for project44, Okta, Robinhood).
 * @param {{ board: string, location: string | null, workplace: string | null, others?: string[], text?: string }} fields
 * @param {{ region?: string }} [lead]
 */
function workLocationFromFields(fields, { region } = {}) {
  if (!fields) return null;
  const location = fields.location || '';
  const text = fields.text || '';
  const workplace = String(fields.workplace || '').toLowerCase().replace(/[^a-z]/g, '');
  const travel = travelQuote(text);
  const result = (mode, place, quote) => ({ mode, place: place || null, wording: [], quote: quote.slice(0, 300), travel, by: `${fields.board} posting`, delivery: deliveryOptions({ mode, place, region, travel }) });
  const several = SEVERAL.test(location);

  // The board's own workplace field (Ashby, Lever).
  if (workplace === 'hybrid') return result('hybrid', cleanPlace(location), header(fields));
  if (workplace === 'onsite') return result('on_site', cleanPlace(location), header(fields));
  if (workplace === 'remote' || (REMOTE.test(location) && !HYBRID.test(location) && !several)) {
    const place = cleanPlace(location);
    if (ANYWHERE_PLACE.test(place)) return result('remote_anywhere', null, header(fields));
    if (place && !several) return result('remote_in_country', place, header(fields));
    const anywhere = text.match(ANYWHERE_SENTENCE);
    if (anywhere) return result('remote_anywhere', null, anywhere[0].trim());
    const country = text.match(IN_COUNTRY);
    if (country) return result('remote_in_country', country[1], country[0]);
    return null; // "Remote" alone: not settled
  }
  if (REMOTE.test(location)) return null; // "New York or Remote", "Remote - US; San Francisco (Hybrid)"
  // "Anywhere in the United States".
  const anywhereIn = location.match(/\banywhere in (?:the )?(.+)/i);
  if (anywhereIn && !several) return result('remote_in_country', anywhereIn[1].trim(), header(fields));
  // Every place marked hybrid: "Addison, TX (Hybrid); Bellevue, WA (Hybrid)".
  if (HYBRID.test(location)) return result('hybrid', cleanPlace(location), header(fields));
  // "Location: San Francisco, CA | 5 days/week in-office".
  const fullWeek = location && !REMOTE.test(text) && text.match(FULL_WEEK_IN_OFFICE);
  if (fullWeek) return result('on_site', location, `Location: ${location} · ${fullWeek[0].trim()}`);
  return null;
}

/** The posting's work location, or null (not a job board, unreadable, or not settled). Never throws. */
async function boardWorkLocation(url, { region } = {}) {
  try {
    return workLocationFromFields(await postingFields(url), { region });
  } catch {
    return null;
  }
}

module.exports = { boardWorkLocation, workLocationFromFields, postingFields, plain };
