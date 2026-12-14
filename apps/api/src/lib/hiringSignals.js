// Hiring signals read from a company's job board (user, 2026-12-13, Extended
// Team qualification pointers): how many people a role is for, urgent wording
// and roles open a long time. All free: the board's own data, no searches.
//
// Counting rule (from the same pointers): distinct job titles and estimated
// positions are counted separately. "Python Developer – 5 vacancies, Senior
// Python Developer – 3, QA Engineer – 4" is 3 distinct titles and 12
// positions. The same job posted in several places is one position unless the
// number of vacancies is explicitly different, so a role's positions are the
// most of:
//   - the vacancies its posting states ("hiring 3 Python developers", "5 openings")
//   - its postings in one location (Greenhouse: distinct requisition ids there)
//   - 1
// CommonJS so scripts and tests can use it.

const WORD_NUMBERS = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20 };
const NUMBER = String.raw`(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)`;
const PEOPLE = String.raw`(engineers?|developers?|testers?|analysts?|architects?|scientists?|specialists?|consultants?|administrators?|people|hires|positions|openings|vacancies|roles|seats|headcount)`;
// "hiring 3 Python developers", "looking for five engineers", "to fill 4 positions"
const STATED_HIRE = new RegExp(String.raw`\b(hiring|looking for|to hire|seeking|recruiting|adding|to fill)\s+${NUMBER}\s+((new|more|additional|open|talented|experienced|senior|junior|mid[- ]level|full[- ]time|contract|[a-z.#+]+)\s+){0,3}${PEOPLE}\b`, 'i');
// "5 openings", "3 open positions", "number of vacancies: 4", "(3 positions)"
const STATED_COUNT = new RegExp(String.raw`\b${NUMBER}\s+(open\s+)?(positions|openings|vacancies|headcount|seats)\b|\b(number of (positions|openings|vacancies)|openings|vacancies|positions)\s*[:=]\s*${NUMBER}\b`, 'i');
const MAX_STATED = 20; // larger numbers are usually about something else ("serving 50 customers")

/** The number of people a posting says it is hiring for, or null. */
function statedVacancies(text) {
  const value = String(text || '');
  for (const pattern of [STATED_HIRE, STATED_COUNT]) {
    const match = pattern.exec(value);
    if (!match) continue;
    const raw = match.slice(1).find((part) => part && new RegExp(`^${NUMBER}$`, 'i').test(part));
    const n = raw ? WORD_NUMBERS[raw.toLowerCase()] || parseInt(raw, 10) : NaN;
    if (n >= 2 && n <= MAX_STATED) return n;
  }
  return null;
}

// Urgent hiring: immediate joining, urgent need, short timelines. Plain
// "immediate team" or "fast-paced" don't count.
const URGENT =
  /\b(urgent(ly)? (hiring|need(ed)?|requirement|opening|role|position)|hiring urgently|immediate (start|joiners?|joining|need|hire|opening|availability|requirement)|start(ing)? immediately|(can|able to) (start|join) immediately|asap start|start asap|immediately available)\b/i;

/** The urgent-hiring wording in a posting, or null. */
function urgentWording(text) {
  const match = URGENT.exec(String(text || ''));
  return match ? match[0] : null;
}

// A role open this long is hard to fill (the pointers' "long-open vacancies").
// 90, not 45: on real boards (GitLab, Zopa, Oscar, Discord, 2026-12-13) the median IT
// posting was open about 80 days, so 45+ was most roles and said little.
const LONG_OPEN_DAYS = 90;
const DAY = 24 * 60 * 60 * 1000;

/** Whole days since a posting went up, or null when the date is unknown. */
function daysOpen(postedAt, now = Date.now()) {
  const at = Date.parse(postedAt || '');
  return Number.isFinite(at) ? Math.max(0, Math.floor((now - at) / DAY)) : null;
}

/**
 * Estimated positions for one distinct role from its postings.
 * @param {{ location?: string, requisition?: string | null, text?: string }[]} postings
 */
function rolePositions(postings) {
  const list = postings || [];
  const stated = Math.max(0, ...list.map((job) => statedVacancies(job.text) || 0));
  const byPlace = new Map();
  for (const job of list) {
    const place = String(job.location || '').trim().toLowerCase();
    if (!byPlace.has(place)) byPlace.set(place, new Set());
    // Postings with the same requisition id are one vacancy advertised twice.
    byPlace.get(place).add(job.requisition ? `req:${job.requisition}` : `posting:${byPlace.get(place).size}`);
  }
  const samePlace = Math.max(0, ...[...byPlace.values()].map((set) => set.size));
  return Math.max(1, stated, samePlace);
}

/**
 * Board-level signals for the distinct IT roles.
 * @param {{ title: string, postings: { location?: string, requisition?: string | null, text?: string, postedAt?: string | null }[] }[]} roles
 * @param {number} [now]
 */
function boardHiringSignals(roles, now = Date.now()) {
  const counted = (roles || []).map((role) => {
    const opened = role.postings.map((job) => daysOpen(job.postedAt, now)).filter((days) => days !== null);
    const urgent = role.postings.map((job) => urgentWording(job.text)).find(Boolean) || null;
    return { title: role.title, positions: rolePositions(role.postings), daysOpen: opened.length ? Math.max(...opened) : null, urgent };
  });
  const top = counted.reduce((best, role) => (!best || role.positions > best.positions ? role : best), null);
  return {
    roles: counted,
    estimatedPositions: counted.reduce((sum, role) => sum + role.positions, 0),
    // The role with the most positions, when one role is for 2+ people.
    sameRole: top && top.positions >= 2 ? { title: top.title, positions: top.positions } : null,
    urgentRoles: counted.filter((role) => role.urgent).length,
    urgentWording: (counted.find((role) => role.urgent) || {}).urgent || null,
    longOpenRoles: counted.filter((role) => role.daysOpen !== null && role.daysOpen >= LONG_OPEN_DAYS).length,
    longOpenDays: LONG_OPEN_DAYS,
  };
}

/**
 * True when a job board count is a team: N distinct IT roles, or one role for N people
 * ("3 Python developers, same role": strong, per the pointers).
 * @param {{ itRoles?: number, sameRole?: { positions: number } | null } | null} counted
 */
function teamQualifies(counted, min) {
  if (!counted) return false;
  return (counted.itRoles || 0) >= min || ((counted.sameRole && counted.sameRole.positions) || 0) >= min;
}

/**
 * Why a company's IT hiring looks like it uses outside help, or null when every
 * IT posting is a direct hire (user, 2026-12-13: Extended Team needs this; long-open
 * roles, urgency and funding alone don't count).
 * @param {{ contractRoles?: number, vendorRoles?: number, outsideHelp?: string | null } | null} counted lib/jobBoard.js openItRoles()
 */
function teamOutsideHelp(counted) {
  if (!counted) return null;
  if (counted.contractRoles > 0) return `${counted.contractRoles} contract IT role${counted.contractRoles === 1 ? '' : 's'}`;
  if (counted.vendorRoles > 0) return `staffing-vendor wording${counted.outsideHelp ? ` ("${counted.outsideHelp}")` : ''}`;
  return null;
}

/**
 * Why a company's job board shows its own India IT team being built, or null
 * (user, 2026-12-14, on Allwyn: "Why we are picking the leads who are hiring in
 * India"). Such a company already has the offshore team Amzur would offer, so
 * it's no IT Staffing / Extended Team opportunity. One open IT role is enough.
 * @param {{ indiaItRoles?: number, indiaTitles?: string[] } | null} counted lib/jobBoard.js openItRoles()
 */
function indiaHiring(counted) {
  const roles = (counted && counted.indiaItRoles) || 0;
  if (!roles) return null;
  const example = counted.indiaTitles && counted.indiaTitles[0];
  return `hiring its own IT team in India: ${roles} open IT role${roles === 1 ? '' : 's'} there${example ? `, e.g. ${example}` : ''}`;
}

/**
 * An IT Staffing company that's also an Extended Team prospect (user, 2026-12-13):
 * 3+ distinct IT roles (or one role for 3+ people) on its board, outside help
 * (contract roles that aren't Direct Contract, or staffing-vendor wording) and not
 * a software / SaaS company. Null otherwise.
 * @param {{ itRoles?: number, sameRole?: { positions: number } | null, contractRoles?: number, vendorRoles?: number, outsideHelp?: string | null } | null} counted
 * @param {string | null} [softwareReason] lib/techCompany.js softwareCompanyReason()
 */
function extendedProspect(counted, softwareReason) {
  if (!counted || softwareReason || !teamQualifies(counted, 3)) return null;
  const help = teamOutsideHelp(counted);
  if (!help) return null;
  const itRoles = counted.itRoles || 0;
  const sameRole = (counted.sameRole && counted.sameRole.positions) || 0;
  const team = itRoles >= 3 ? `${itRoles} IT roles open` : `one role for ${sameRole} people`;
  return { reason: `${team} · ${help}`, itRoles, outsideHelp: help };
}

module.exports = { statedVacancies, urgentWording, daysOpen, rolePositions, boardHiringSignals, teamQualifies, teamOutsideHelp, indiaHiring, extendedProspect, LONG_OPEN_DAYS };
