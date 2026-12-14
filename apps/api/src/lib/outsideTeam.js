// IT job ads that show the company already works with outside developers (user,
// 2026-12-14: "may be there other industries like manufacturing, healthcare and
// other non IT industries which need help from companies like amzur for dedicated
// team"). Non-IT companies don't post "we need a dedicated team", but the ad for
// their Director of Technology says "day-to-day technical coordination with
// third-party development vendors" (Kooner Fleet Management). That is the sign of
// outside help an Extended Team lead needs (lib/hiringSignals.js), where a
// direct-hire ad alone shows none.
//
//   vendor    an outside company does development work for them
//   offshore  an "offshore team" is named, which can also be their own staff
//             abroad: kept, but marked as something to ask
//
// Only what the job does counts. "Experience leading offshore teams" is about the
// candidate's past, not the company. CommonJS so scripts and tests can use it.
const { atsPosting, isAtsUrl, workableListings } = require('./atsPostings');
const { cleanJobTitle } = require('./jobIntent');
const { INDIA_PLACE } = require('./indiaPlaces');
const { postingFields, plain } = require('./boardWorkLocation');

const OUTSIDE = '(?:outsourced|outsourcing|third[- ]party|3rd[- ]party|external|outside|offshore|nearshore|off-shore|near-shore)';
const WORK = '(?:software|application|applications|web|mobile|app|product|technology|technical|it|digital|data|engineering|development|programming|integration|qa|testing)';
const FIRM = '(?:partners?|vendors?|firms?|agenc(?:y|ies)|providers?|contractors?|suppliers?|consultanc(?:y|ies))';
const PEOPLE = '(?:developers?|engineers?|programmers?|testers?)';

const VENDOR = [
  // "outsourced development partners", "third-party development vendors", "external software engineering firms"
  new RegExp(`\\b${OUTSIDE} (?:and [a-z-]+ )?(?:${WORK},? (?:and |& |or )?){1,3}${FIRM}\\b`, 'i'),
  // "offshore vendors", "nearshore partners", "outsourcing partners"
  new RegExp(`\\b(?:offshore|nearshore|off-shore|near-shore|outsourced|outsourcing) ${FIRM}\\b`, 'i'),
  // "software development vendors", "development partners (onshore and offshore)"
  new RegExp(`\\b(?:software|application|web|app|offshore|nearshore) (?:development|engineering) ${FIRM}\\b`, 'i'),
  // "outsourced developers". Not "external" or "third-party developers": they are
  // usually the users of a developer platform (Perplexity, Gusto, 2026-12-14).
  new RegExp(`\\b(?:outsourced|outsourcing) (?:${WORK} ){0,2}${PEOPLE}\\b`, 'i'),
  // "outsourced software development", "outsourced engineering team"
  new RegExp(`\\boutsourced (?:${WORK} ){0,2}(?:development|engineering|teams?)\\b`, 'i'),
  /\b(staff|team|resource) augmentation (partners?|vendors?|firms?|resources|teams?|providers?)\b/i,
];
const OFFSHORE = [
  new RegExp(`\\b(?:offshore|nearshore|off-shore|near-shore) (?:and (?:onshore|on-shore|nearshore|offshore) )?(?:${WORK} ){0,2}(?:teams?|resources|colleagues|staff|${PEOPLE})\\b`, 'i'),
];

// The candidate's background, not the company's way of working.
const BACKGROUND = /^(\W|\d|\+|or more|years?)*\s*(?:(?:proven|prior|previous|demonstrated|strong|extensive|solid|hands-on|some|significant|direct|relevant|preferred|required|desired|a plus|bonus|nice to have)[:,]?\s+)*(?:experienced?|ability|track record|background|familiarity|comfortable|knowledge|skills?|understanding|exposure|history|expertise)\b|\b(?:years?|months?)(?: of)? [^.]{0,40}\bexperience\b|\bexperience (?:in |with |of )?(?:working|managing|leading|coordinating|overseeing|collaborating|reviewing|mentoring)\b/i;
// Outsourced work that isn't software, and firms that outsource for their clients.
const OTHER_WORK = /\b(manufactur\w+|cdmos?|cmos?|cros?|clinical|cmc|formulation|laborator(?:y|ies)|jdms?|odms?|hardware|firmware|embedded|electrical|mechanical|tooling|drilling|oil|wind farm|subsea|real estate|property developers?|land|learning management|curriculum|fundrais\w+)\b/i;
const FOR_CLIENTS = /\b(our|the) clients?['’]?s? (?:offshore|projects?|teams?|engagements?|sites?)\b|\bclient (?:engagements?|projects?|delivery)\b/i;

// A development, data or IT job, or the manager of one.
const IT_JOB = /\b(software|applications?|developers?|development manager|technology|engineering|(?:data|analytics|cloud|platform|devops|qa|full[- ]?stack|front[- ]?end|back[- ]?end|web|mobile|android|ios|integration|solutions?|systems?|ai|ml|automation)\s+(?:\w+\s+){0,2}(?:engineers?|managers?|directors?|leads?|lead|architects?|analysts?|owners?|specialists?)|it|information (?:technology|systems)|cio|cto|erp|digital|scrum master|business systems|product owner|technical (?:product|program|project) managers?)\b/i;
const NOT_IT_JOB = /\b(interns?|internship|electrical|mechanical|embedded|firmware|hardware|civil|structural|chemical|process|manufacturing|clinical|regulatory|formulation|biomedical|sales|marketing|recruit\w+|talent|accountant|finance|legal|counsel|learning|instructional|nurse|physician|procurement|sourcing|construction|facilities|real estate)\b/i;

const MAX_QUOTE = 260;

/** "• Manage relationships with ...": one line or sentence of the ad. */
function sentences(text) {
  return String(text || '')
    .split(/\n+|(?<=[.!?;])\s+(?=[A-Z•])|\s*[•▪●]\s*/)
    .map((line) => line.replace(/\s+/g, ' ').replace(/^[\s\-–*·]+/, '').trim())
    .filter(Boolean);
}

/** The part of a long line around the match, on word boundaries. */
function quoteOf(line, index, length) {
  if (line.length <= MAX_QUOTE) return line;
  const room = Math.floor((MAX_QUOTE - length) / 2);
  const from = Math.max(0, index - room);
  const to = Math.min(line.length, index + length + room);
  const part = line.slice(from, to).replace(from > 0 ? /^\S*\s/ : /^/, '').replace(to < line.length ? /\s\S*$/ : /$/, '');
  return `${from > 0 ? '… ' : ''}${part}${to < line.length ? ' …' : ''}`;
}

/** Whether the job is a software, data or IT one (hardware and other work left out). */
function itJob(title) {
  const value = String(title || '');
  return IT_JOB.test(value) && !NOT_IT_JOB.test(value);
}

/**
 * Where the ad says the company works with outside developers.
 * @param {string} text the whole ad, a line per paragraph or bullet
 * @returns {{ kind: 'vendor' | 'offshore', wording: string, quote: string } | null}
 */
function outsideTeamWording(text) {
  const lines = sentences(text).filter((line) => !BACKGROUND.test(line) && !OTHER_WORK.test(line) && !FOR_CLIENTS.test(line));
  for (const [kind, patterns] of [['vendor', VENDOR], ['offshore', OFFSHORE]]) {
    const hits = lines.flatMap((line) => {
      const match = patterns.map((pattern) => pattern.exec(line)).find(Boolean);
      return match ? [{ line, match }] : [];
    });
    // The plainest sentence: the shortest one that still says something, not a
    // heading ("External Development & Vendor Management").
    const best = hits.filter(({ line }) => line.length >= 40 && (line.match(/\b[a-z]{2,}/g) || []).length >= 4).sort((a, b) => a.line.length - b.line.length)[0] || hits[0];
    if (best) return { kind, wording: best.match[0], quote: quoteOf(best.line, best.match.index, best.match[0].length) };
  }
  return null;
}

/**
 * The whole ad, read free from the job site, or null when it can't be read (no
 * quote to show, so no lead).
 * @returns {Promise<{ title: string | null, text: string } | null>}
 */
async function jobAd(url) {
  try {
    if (isAtsUrl(url)) {
      const posting = await atsPosting(url);
      return posting ? { title: posting.title || null, text: plain(posting.descriptionHtml) } : null;
    }
    const fields = await postingFields(url);
    return fields && fields.text ? { title: null, text: fields.text } : null;
  } catch {
    return null;
  }
}

// "AHS ... provides technology services and support for the healthcare industry"
// (Advanced Health Services, the IT company of Delta Dental of Idaho): an IT
// provider, not a buyer.
const SELLS_IT = /\b(?:provides?|providing|offers?|offering|delivers?|delivering) (?:[\w-]+,? (?:and )?){0,3}(?:information technology|technology|it|software development|software engineering) (?:consulting|services|solutions and services)\b|\b(?:is|are) an? (?:[\w-]+,? ){0,4}(?:it|technology|software) (?:services|consulting|outsourcing|staffing) (?:company|firm|provider|partner)\b/i;
/** The words with which the ad says the company itself sells IT services, or null. */
const sellsItServices = (text) => (SELLS_IT.exec(String(text || '')) || [null])[0];

/**
 * Workable job links: IT jobs the same company lists in India (free, Workable's
 * own job search). Greenhouse, Lever and Ashby boards are read by indiaHiring.
 * sameJob: only this very job, offered in India as well as elsewhere (Kooner's
 * Director of Technology & AI): not an India team, but worth knowing.
 * @returns {Promise<{ team: string | null, sameJob: string | null } | null>}
 */
async function workableIndia(url, company, jobTitle, { list = workableListings } = {}) {
  if (!/\b(?:apply|jobs)\.workable\.com\//i.test(String(url || ''))) return null;
  const same = (a, b) => cleanJobTitle(a).toLowerCase() === cleanJobTitle(b).toLowerCase();
  const jobs = (await list(`${jobTitle} ${company}`).catch(() => [])).filter((job) => sameCompany(job.company, company));
  const inIndia = jobs.filter((job) => INDIA_PLACE.test(job.locations.join('; ')) && itJob(job.title));
  const elsewhere = (title) => jobs.some((job) => same(job.title, title) && !INDIA_PLACE.test(job.locations.join('; ')));
  const team = inIndia.find((job) => !same(job.title, jobTitle) || !elsewhere(job.title));
  const own = inIndia.filter((job) => same(job.title, jobTitle)).flatMap((job) => job.locations.filter((place) => INDIA_PLACE.test(place)));
  return { team: team ? `${team.title} (${team.locations.filter((place) => INDIA_PLACE.test(place)).join('; ')})` : null, sameJob: team || !own.length ? null : [...new Set(own)].join('; ') };
}
const nameKey = (name) => String(name || '').toLowerCase().replace(/\b(inc|llc|ltd|limited|corp|co)\b\.?/g, '').replace(/[^a-z0-9]/g, '');
const sameCompany = (a, b) => !!nameKey(a) && nameKey(a) === nameKey(b);

/** The lead's intent line. It doesn't start with "Hiring": those are recounted from the job board. */
const outsideTeamIntent = (found, jobTitle) =>
  `${found.kind === 'vendor' ? 'Uses outside developers' : 'Works with an offshore team'} · hiring ${jobTitle || 'IT staff'}`;

module.exports = { outsideTeamWording, itJob, jobAd, outsideTeamIntent, sellsItServices, workableIndia };
