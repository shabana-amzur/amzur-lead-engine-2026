// SAM.gov (user, 2026-12-10: "We can do all this"): open US federal
// solicitations for IT services and software work, from the official Get
// Opportunities Public API (free, needs SAM_GOV_API_KEY from sam.gov Account
// Details). Results use the tender-feed shape of lib/tenderFeeds.js, plus
// `region: 'USA'`.
//
// What is kept, from a sample of 2,219 open notices over three days
// (2026-12-10), of which about one a day was real IT work Amzur could bid:
//   - open calls only: Solicitation and Combined Synopsis/Solicitation. Sources
//     Sought / RFIs are for planning, Presolicitation is a future buy, and
//     award, justification and special notices are no call at all;
//   - IT services work: NAICS 541511 / 541512 / 541513 / 541519 / 518210, or
//     an IT services product-service code (D...), but not network / telecoms
//     (DG: Amzur doesn't do telecoms) or security and compliance (DJ: no
//     cybersecurity);
//   - not resale: software licences, subscriptions, renewals, brand-name or
//     sole-source buys and hardware (Trellix, Autodesk, Tanium renewals);
//   - not defence: Department of Defense notices (defence buyers aren't leads);
//   - set-asides Amzur can bid: none, or small business (Amzur is an SBA small
//     business with no 8(a), HUBZone, SDVOSB, WOSB or other certification);
//   - performed in the USA, and the response deadline still ahead.
//
// Limits: the public key allows about 10 requests a day for an account with no
// SAM.gov entity role, so requests are capped per UTC day
// (SAM_GOV_DAILY_LIMIT, default 8) in SearchUsage ('sam-gov'): one or two to
// list notices, the rest to read the full descriptions of the few kept.
// Keys expire every 90 days: a rejected key is reported clearly.
// CommonJS so scripts can require it too.
const axios = require('axios');
const { reserveUsage } = require('./usageLimit');
const { matchLob } = require('./lineOfBusiness');

const SEARCH_URL = 'https://api.sam.gov/opportunities/v2/search';
const TIMEOUT_MS = 40000;
const PAGE_SIZE = 1000;
const MAX_PAGES = 3;
const DAILY_LIMIT = Math.max(0, parseInt(process.env.SAM_GOV_DAILY_LIMIT || '8', 10) || 0);

const IT_NAICS = /^(541511|541512|541513|541519|518210)$/;
const IT_PSC = /^(D3|DA|DB|DC|DD|DE|DF|DH|DK)/;
const NOT_IT_PSC = /^(DG|DJ)/;
const RESALE =
  /\b(subscriptions?|licen[cs](e|es|ing)|renewals?|brand[- ]name|sole[- ]source|notice of intent|hardware|equipment|laptops?|desktops?|monitors?|printers?|toner|servers?|peripherals?|maintenance (and|&) support|software (maintenance|support)|annual (maintenance|support))\b/i;
const CYBER = /\b(cyber ?security|penetration test|vulnerability|siem|soc services|zero trust|incident response)\b/i;
// Set-asides Amzur can't bid (no certifications): 8(a), HUBZone, service-disabled
// veteran-owned, women-owned, veteran-owned, Indian / Buy Indian.
const CLOSED_SET_ASIDE = /^(8A|8AN|HZC|HZS|SDVOSBC|SDVOSBS|WOSB|WOSBSS|EDWOSB|EDWOSBSS|VSA|VSS|IEE|ISBEE|BICIV|LAS)$/i;

const SMALL = new Set(['of', 'and', 'the', 'for', 'in', 'on', 'at', 'to', 'a', 'an']);
const titleCase = (text) =>
  String(text || '')
    .toLowerCase()
    .split(/\s+/)
    .map((word, i) => (i > 0 && SMALL.has(word) ? word : word.replace(/^[a-z]/, (c) => c.toUpperCase())))
    .join(' ')
    .replace(/\b(Us|Usda|Nasa|Gsa|Epa|Fda|Cdc|Nih|Irs|Fbi|Va|Hhs|Doe|Dhs|Faa|Noaa|Nps|Fema|Tsa|Usps)\b/g, (w) => w.toUpperCase());
// "HEALTH AND HUMAN SERVICES, DEPARTMENT OF" -> "Department of Health and Human Services".
const agencyName = (part) => {
  const value = titleCase(part).trim();
  const flipped = value.match(/^(.+), (Department|Office|Bureau|Agency) of$/i);
  return flipped ? `${flipped[2]} of ${flipped[1]}` : value;
};
const mmddyyyy = (date) => `${String(date.getUTCMonth() + 1).padStart(2, '0')}/${String(date.getUTCDate()).padStart(2, '0')}/${date.getUTCFullYear()}`;
const clip = (text, max = 600) => {
  const clean = String(text || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max).replace(/\s+\S*$/, '')}…`;
};

class SamGovError extends Error {}

async function request(url, params) {
  if (!(await reserveUsage('sam-gov', DAILY_LIMIT, 'day').catch(() => false))) {
    throw new SamGovError(`SAM.gov daily limit of ${DAILY_LIMIT} requests reached (or usage couldn't be checked)`);
  }
  try {
    const { data } = await axios.get(url, { params: { ...params, api_key: process.env.SAM_GOV_API_KEY }, timeout: TIMEOUT_MS });
    return data;
  } catch (error) {
    const status = error.response?.status;
    if (status === 401 || status === 403) {
      throw new SamGovError('SAM.gov API key rejected: it may have expired (keys last 90 days). Generate a new one under sam.gov Account Details and update SAM_GOV_API_KEY.');
    }
    if (status === 429) throw new SamGovError('SAM.gov request limit for today reached');
    throw error;
  }
}

/** Why a SAM.gov notice isn't a lead for Amzur, or null when it is one. */
function skipReason(notice, now = Date.now()) {
  const naics = String(notice.naicsCode || '');
  const psc = String(notice.classificationCode || '').toUpperCase();
  const title = String(notice.title || '');
  const department = String(notice.fullParentPathName || '').split('.')[0];
  const country = notice.placeOfPerformance?.country?.code;
  if (!['Solicitation', 'Combined Synopsis/Solicitation'].includes(notice.type)) return `not an open call (${notice.type})`;
  if (notice.active && notice.active !== 'Yes') return 'not active';
  if (NOT_IT_PSC.test(psc)) return `telecoms / security work (${psc})`;
  if (!IT_NAICS.test(naics) && !IT_PSC.test(psc)) return 'not IT services';
  if (RESALE.test(title)) return 'licence, subscription or hardware purchase';
  if (CYBER.test(title)) return 'cybersecurity';
  if (/^DEPT OF DEFENSE$/i.test(department)) return 'defence buyer';
  if (CLOSED_SET_ASIDE.test(String(notice.typeOfSetAside || ''))) return `set aside for ${notice.typeOfSetAsideDescription || notice.typeOfSetAside}`;
  if (country && country !== 'USA') return `performed outside the USA (${country})`;
  if (!notice.responseDeadLine || new Date(notice.responseDeadLine).getTime() <= now) return 'deadline passed or missing';
  return null;
}

function toResult(notice, description) {
  const parts = String(notice.fullParentPathName || '').split('.').filter(Boolean);
  const department = agencyName(parts[0] || '');
  const subTier = parts[1] ? agencyName(parts[1]) : null;
  const buyer = subTier && subTier !== department ? subTier : department;
  const pop = notice.placeOfPerformance || {};
  const office = notice.officeAddress || {};
  const city = titleCase(pop.city?.name || office.city || '');
  const state = pop.state?.code || office.state || '';
  const location = [city, state, 'USA'].filter(Boolean).join(', ');
  const setAside = notice.typeOfSetAsideDescription || (notice.typeOfSetAside && notice.typeOfSetAside !== 'NONE' ? notice.typeOfSetAside : null);
  const deadline = notice.responseDeadLine || null;
  const summary = clip(description || `${notice.title}. ${department}${subTier ? `, ${subTier}` : ''}.`);
  const facts = [
    { label: 'Buyer', value: [subTier, department].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ') },
    location && { label: 'Location', value: location },
    deadline && { label: 'Deadline', value: new Date(deadline).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) },
    { label: 'Notice type', value: notice.type },
    setAside && { label: 'Set-aside', value: setAside },
    notice.naicsCode && { label: 'NAICS', value: String(notice.naicsCode) },
    notice.solicitationNumber && { label: 'Solicitation number', value: notice.solicitationNumber },
  ].filter(Boolean);
  return {
    title: notice.title,
    url: notice.uiLink || `https://sam.gov/opp/${notice.noticeId}/view`,
    content: clip(`${notice.title}. ${department}${subTier ? `, ${subTier}` : ''}. ${description || ''}`, 500),
    published_date: notice.postedDate ? `${String(notice.postedDate).slice(0, 10)}T00:00:00Z` : null,
    provider: 'sam-gov',
    buyer,
    location,
    country: 'United States',
    region: 'USA',
    deadline,
    value: null,
    requirement: { kind: 'press', headline: notice.title, facts, summary, sections: [], from: 'SAM.gov notice' },
    // The service the notice names, else Application Development: a federal IT
    // services solicitation is mostly building or running an application (the
    // engine's own default, Cloud, filed a pharmacy workflow system as Cloud).
    lob: matchLob(`${notice.title} ${description || ''}`.replace(/<[^>]+>/g, ' ')) || 'Application Development',
  };
}

/** Open federal IT solicitations posted in the last `days` days (needs SAM_GOV_API_KEY). */
async function fetchSamGov({ days = 2 } = {}) {
  if (!process.env.SAM_GOV_API_KEY) return [];
  const to = new Date();
  const from = new Date(to.getTime() - days * 86400000);
  const notices = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const params = { postedFrom: mmddyyyy(from), postedTo: mmddyyyy(to), ptype: 'o,k', limit: PAGE_SIZE, offset: page * PAGE_SIZE };
    // A later page failing (limit reached) keeps what the earlier pages found.
    const data = page === 0 ? await request(SEARCH_URL, params) : await request(SEARCH_URL, params).catch(() => null);
    if (!data) break;
    const batch = data?.opportunitiesData || [];
    notices.push(...batch);
    if (batch.length < PAGE_SIZE || notices.length >= (data?.totalRecords || 0)) break;
  }
  const now = Date.now();
  const kept = notices.filter((notice) => !skipReason(notice, now));
  const results = [];
  for (const notice of kept) {
    // The full description is one more request each; without it the title stands in.
    let description = null;
    if (notice.description && /^https?:/.test(notice.description)) {
      description = await request(notice.description, {})
        .then((data) => data?.description || null)
        .catch(() => null);
    }
    results.push(toResult(notice, description));
  }
  return results;
}

module.exports = { fetchSamGov, skipReason, toResult, agencyName, SamGovError };
