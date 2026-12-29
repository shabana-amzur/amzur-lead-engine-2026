// Look up a short company profile for a lead: official website, LinkedIn
// company page, description, headquarters, headcount. Uses one basic Tavily
// search (1 credit) and parses Tavily company profiles and LinkedIn company
// snippets. CommonJS so the backfill script can require it too.
const { searchWeb, configuredProviders } = require('./searchProviders');

const TIMEOUT_MS = 12000;

function companyKey(name) {
  return (name || '')
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|corp|corporation|co|company|technologies|technology)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, '');
}

// The name as compared with a profile's: "Cubic³" -> "cubic3", "Nestlé" ->
// "nestle". Only for comparing; the stored keys stay as companyKey() makes them.
const nameKey = (name) => companyKey(String(name || '').replace(/[™®©]/g, '').normalize('NFKD').replace(/[\u0300-\u036f]/g, ''));

// Labels used in Tavily company profiles and LinkedIn company snippets.
const LABELS =
  'ID|Website|Legal name|Also known as|Headquarters|LinkedIn|Industry codes|Industry|Company type|Type|Founded|Business model|SaaS|Social profiles|Social Profiles|Phone|Description|Employees|Leadership|Products and services|Keywords|Specialties|Company size';

const field = (text, label) => {
  const match =
    text.match(new RegExp(`${label}:\\s*(.+?)(?=\\s+(?:${LABELS}):|\\s*##|\\s*\\[\\.\\.\\.\\]|$)`)) ||
    // Markdown layout some Tavily profiles use: "### Industry Software Development ### Company size ..."
    text.match(new RegExp(`#{2,}\\s*${label}\\s+(?!#)(.+?)(?=\\s*#{2,}|\\s*\\[\\.\\.\\.\\]|$)`));
  const value = match ? match[1].trim().replace(/[,·]\s*$/, '') : null;
  return value && !/^n\/?a$/i.test(value) ? value : null;
};

const toUrl = (value) => {
  if (!value) return null;
  const cleaned = value.split(/[\s·,]/)[0].replace(/\/$/, '');
  if (!/^(https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}/i.test(cleaned)) return null;
  return cleaned.startsWith('http') ? cleaned : `https://${cleaned}`;
};

const host = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

// Annual revenue in USD from profile text, e.g. "Revenue: $45.2M",
// "annual revenue of $120 million", "$1.2B in revenue". null when not stated.
const UNITS = { k: 1e3, thousand: 1e3, m: 1e6, mm: 1e6, mn: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9 };
function parseRevenue(text) {
  const clean = (text || '').replace(/\s+/g, ' ');
  const amount = '(?:US)?\\$\\s?([\\d.,]+)\\s?(k|thousand|mm|mn|m|million|bn|b|billion)\\b';
  const patterns = [
    new RegExp(`(?:annual )?revenue(?: range)?\\s*(?::|of|is|was|at|around|approximately|about|~)?\\s*(?:an estimated |approximately |about |~)?${amount}`, 'i'),
    new RegExp(`${amount}\\s+(?:in |of )?(?:annual )?(?:revenue|sales|turnover)`, 'i'),
  ];
  for (const pattern of patterns) {
    const match = clean.match(pattern);
    if (match) {
      const value = parseFloat(match[1].replace(/,/g, '')) * UNITS[match[2].toLowerCase()];
      if (value >= 1e5 && value < 1e13) return Math.round(value);
    }
  }
  return null;
}

// A headcount as written in either style: 31,376 or, in much of Europe, 31.376, 31'376
// or 31 376. Eni's "31.376 employees" was read as 376 (2026-12-30).
const HEADCOUNT = String.raw`(?<![\d.,'’])(\d{1,3}(?:[.,'’]\d{3})+|\d{1,2}(?: \d{3})+|[\d,]+)`;
const COMPANY_SIZE_RANGE = new RegExp(String.raw`Company size:?\s*${HEADCOUNT}\s*[-–]\s*${HEADCOUNT}\s*employees`, 'i');
const COMPANY_SIZE_OVER = new RegExp(String.raw`Company size:?\s*${HEADCOUNT}\+\s*employees`, 'i');
const EMPLOYEES_NOW = new RegExp(String.raw`Employees\s*-\s*Now:\s*${HEADCOUNT}`);
const EMPLOYEES_IN_TEXT = new RegExp(String.raw`${HEADCOUNT}\s+employees`, 'i');
const headcount = (written) => parseInt(written.replace(/\D/g, ''), 10);

// LinkedIn "Company size: 51-200 employees" -> midpoint headcount.
function parseCompanySize(text) {
  const match = (text || '').match(COMPANY_SIZE_RANGE) || (text || '').match(COMPANY_SIZE_OVER);
  if (!match) return null;
  const low = headcount(match[1]);
  const high = match[2] ? headcount(match[2]) : low;
  return { employees: Math.round((low + high) / 2), range: match[2] ? `${match[1]}–${match[2]}` : `${match[1]}+` };
}

// Drop page chrome such as "About us ;" and "Website: …" from a description;
// null when nothing meaningful is left.
function cleanDescription(text) {
  const clean = (text || '')
    .replace(/\babout us\b\s*[;:,.\-]*/gi, ' ')
    .replace(/\bwebsite\s*[:\-]?\s*\S+/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s;:,.\-]+|[\s;:,\-]+$/g, '')
    .trim();
  return clean.length >= 30 ? clean : null;
}

// Keep descriptions short: up to two sentences / ~300 characters.
function shorten(text) {
  if (!text) return null;
  const clean = text.replace(/\s+/g, ' ').replace(/\[\.\.\.\].*$/, '').trim();
  const sentences = clean.match(/[^.!?]+[.!?]+/g) || [clean];
  let out = '';
  for (const sentence of sentences) {
    if ((out + sentence).length > 300) break;
    out += sentence;
    if (out.split(/[.!?]/).length > 2) break;
  }
  out = (out || clean.slice(0, 300)).trim();
  return out.length >= 30 ? out : null;
}

// Industry words to tell apart companies with the same name (e.g. "Eko").
const INDUSTRY_HINTS = {
  Healthcare: /health|medical|hospital|clinic|patient/i,
  'Pharma & Life Sciences': /pharma|biotech|therapeutic|life science|clinical|drug|biolog/i,
  'Medical Devices & Diagnostics': /medical|medtech|device|diagnostic|surgical|imaging/i,
  Energy: /energy|oil|gas|utilit|power|nuclear|renewable|solar|electric/i,
  Insurance: /insur|underwrit|reinsur|claims/i,
  'Financial Services': /bank|financ|credit|payment|capital/i,
  Manufacturing: /manufactur|industrial|aerospace|automotive/i,
  'Retail & Consumer': /retail|consumer|apparel|food|nutrition/i,
};

function parseTavilyProfile(result) {
  const text = (result.content || '').replace(/\s+/g, ' ');
  // "# Inszone Insurance Services www.inszoneinsurance.com Industry: …": since
  // December 2026 the website follows the name without a label.
  const heading = (text.match(new RegExp(`^#\\s*(.+?)\\s+(?:${LABELS}):`)) || [])[1] || '';
  const site = (heading.match(/\s((?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/\S*)?)$/i) || [])[1] || null;
  const name = (site ? heading.slice(0, -site.length) : heading).trim();
  const linkedIn = field(text, 'LinkedIn');
  return {
    name: name || null,
    alsoKnownAs: (field(text, 'Also known as') || '').split(',').map((alias) => alias.trim()).filter(Boolean),
    website: toUrl(field(text, 'Website') || site),
    linkedinUrl: linkedIn && /linkedin\.com\/company\//.test(linkedIn) ? toUrl(linkedIn) : null,
    headquarters: field(text, 'Headquarters'),
    linkedinIndustry: field(text, 'Industry'),
    founded: (field(text, 'Founded') || '').match(/\d{4}/)?.[0] || null,
    description: shorten(field(text, 'Description')),
    revenue: parseRevenue(text),
    employees: parseCompanySize(text)?.employees || null,
    employeesRange: parseCompanySize(text)?.range || null,
  };
}

function parseLinkedInCompany(result) {
  const text = (result.content || '').replace(/\s+/g, ' ');
  const name = (text.match(/^#\s*(.+?)\s+Description:/) || [])[1];
  const employees = text.match(EMPLOYEES_NOW);
  return {
    name: name || null,
    linkedinUrl: result.url.replace(/^https?:\/\/[a-z]{2}\./, 'https://www.').replace(/\/$/, ''),
    headquarters: field(text, 'Headquarters'),
    linkedinIndustry: field(text, 'Industry'),
    employees: employees ? headcount(employees[1]) : parseCompanySize(text)?.employees || null,
    employeesRange: parseCompanySize(text)?.range || null,
    founded: (field(text, 'Founded') || '').match(/\d{4}/)?.[0] || null,
    description: shorten(field(text, 'Description')),
    revenue: parseRevenue(text),
  };
}

// Sites that are never a company's own website.
const NOT_OFFICIAL = /(linkedin|wikipedia|crunchbase|glassdoor|indeed|lever\.co|greenhouse|prnewswire|businesswire|bloomberg|zoominfo|facebook|twitter|x\.com|youtube|instagram|builtin|wellfound|pitchbook|cbinsights|dnb\.com|apollo|leadiq|rocketreach|tavily|yahoo|reuters|forbes|craft\.co|owler|comparably|tracxn|signalhire|salezshark|globaldata)/i;

// Company-data and lead-data vendors whose pages about a company were saved as
// its website (and its contact@ address and Apollo contacts taken from them):
// 32 live leads on 2026-12-05, e.g. cience.com for RIVA Solutions.
const DATA_VENDOR_SITE =
  /(^|\.)(cience\.com|visualvisitor\.com|konaequity\.com|bitscale\.ai|crustdata\.com|getlatka\.com|dealroom\.co|exa\.ai|akta\.pro|loice\.ai|meritveri\.com|compworth\.com|agilebrandguide\.com|thebrandhopper\.com|graphiq\.ai|dfkcompany\.com|ivc-online\.com|megaleads\.com|tiktok\.com|growjo\.com|lusha\.com|datanyze\.com|6sense\.com|clay\.com|seamless\.ai|contactout\.com|kaspr\.io|cognism\.com|uplead\.com|aeroleads\.com|startupranking\.com|f6s\.com|golden\.com|companiesmarketcap\.com|macrotrends\.net|stockanalysis\.com|zippia\.com)$/i;
const notOfficial = (url) => {
  const name = host(String(url).startsWith('http') ? url : `https://${url}`);
  return NOT_OFFICIAL.test(name) || DATA_VENDOR_SITE.test(name);
};

// LinkedIn company result from Google (Serper): "RapidAI | LinkedIn" / "25,253 followers on LinkedIn. RapidAI delivers..."
function parseGenericLinkedIn(result) {
  const title = (result.title || '').split(/\s+[|\-–]\s+/)[0].trim();
  const content = (result.content || '').replace(/\s+/g, ' ');
  const description = content.replace(/^.*?followers on LinkedIn\.?\s*/i, '').replace(/^[^.]{0,60}\|\s*/, '');
  const employees = content.match(EMPLOYEES_IN_TEXT);
  return {
    name: title || null,
    linkedinUrl: result.url.replace(/^https?:\/\/[a-z]{2}\./, 'https://www.').replace(/[?#].*$/, '').replace(/\/$/, ''),
    description: shorten(description),
    employees: employees ? headcount(employees[1]) : parseCompanySize(content)?.employees || null,
    employeesRange: parseCompanySize(content)?.range || null,
    revenue: parseRevenue(content),
  };
}

// The company's own site from a search result.
function parseOfficialSite(result) {
  let origin = null;
  try {
    origin = new URL(result.url).origin;
  } catch {
    return null;
  }
  return {
    name: (result.title || '').split(/\s+[|\-–:]\s+/)[0].trim() || null,
    website: origin,
    description: shorten(result.content),
    revenue: parseRevenue(result.content),
  };
}

// The domain's own name: "careers.ciazumano.com" -> "ciazumano", "acme.co.uk" -> "acme".
function siteLabel(url) {
  const parts = host(url).split('.').filter(Boolean);
  if (parts.length >= 3 && /^(co|com|org|net|ac|gov|ltd)$/.test(parts[parts.length - 2]) && parts[parts.length - 1].length === 2) {
    return parts[parts.length - 3];
  }
  return (parts.length >= 2 ? parts[parts.length - 2] : parts[0] || '').replace(/[^a-z0-9]/g, '');
}

// Whether a site's domain is plausibly the company's own: "rivasolutionsinc.com"
// for RIVA Solutions, "octopus.energy" for Octopus Energy Group. A directory or
// data vendor's page about the company is not (cience.com's profile of RIVA
// Solutions became its website and description, flagged 2026-12-05).
function siteResemblesName(url, names) {
  const label = siteLabel(url);
  if (!label) return false;
  return names.filter(Boolean).some(
    (name) =>
      label === name ||
      (label.length >= 3 && name.startsWith(label)) ||
      (name.length >= 3 && label.startsWith(name)) ||
      (name.length >= 4 && label.includes(name))
  );
}

// Words a full company name (or its LinkedIn address) can add to the short name
// a source uses that don't make it a different company: "Stavtar" -> Stavtar
// Solutions, "Whirlpool" -> whirlpool-corporation, "Checkr" -> checkr-com.
const NEUTRAL_EXTRA = /^(solutions|software|group|holdings|labs|global|limited|plc|gmbh|ag|sa|bv|pty|io|hq|app|ai|the|inc|llc|ltd|corp|corporation|co|company|technologies|technology|tech|com|us|usa)+$/;

// How likely a parsed profile is the lead's company.
function matchScore(profile, key, hints) {
  let score = 0;
  if (profile.name && nameKey(profile.name) === key) score += 3;
  // "Commonwealth Bank", also known as "commonwealth bank of australia". Short
  // ones are mostly initials several companies share ("erb").
  else if (key.length >= 5 && (profile.alsoKnownAs || []).some((alias) => nameKey(alias) === key)) score += 3;
  else if (profile.name && nameKey(profile.name).startsWith(key)) score += 1;
  const slug = (profile.linkedinUrl || '').split('/company/')[1]?.replace(/[^a-z0-9]/gi, '').toLowerCase() || '';
  const site = host(profile.website || '').split('.')[0].replace(/[^a-z0-9]/g, '');
  // A LinkedIn page that only starts with the name can be another company: "Minuteman" (a security integrator in the news) matched
  // minutemaninternational, a floor-cleaner maker (user, 2026-12-09). Its extra
  // words count only when they say nothing about the company or the source
  // uses the full name too.
  const longerFits = (longer, candidate) => NEUTRAL_EXTRA.test(longer.slice(candidate.length)) || (hints.sourceKey || '').includes(longer);
  for (const candidate of [key, hints.boardSlug].filter(Boolean)) {
    if (slug && (slug === candidate || (slug.startsWith(candidate) && longerFits(slug, candidate)))) score += 2;
    if (site && (site === candidate || candidate.startsWith(site))) score += 2;
  }
  const industryHint = INDUSTRY_HINTS[hints.industry];
  if (industryHint && industryHint.test(`${profile.linkedinIndustry || ''} ${profile.description || ''}`)) score += 2;
  return score;
}

const nameWords = (name) =>
  String(name || '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[\u0300-\u036f'’]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/**
 * Profiles whose name is the short name plus more words: "Inszone" in the news,
 * "Inszone Insurance Services" in the profile. Only when every such result is
 * the same company: "Ionic" finds Ionic Rare Earths and Ionic Real Estate, so
 * neither is taken. A guess all the same: the caller must confirm it.
 */
function fullerNameProfiles(profiles, companyName) {
  const short = nameWords(companyName);
  if (!short.length || short.join('').length < 4) return [];
  const longer = profiles
    .map((profile) => ({ profile, words: nameWords(profile.name) }))
    .filter(({ words }) => words.length > short.length && short.every((word, i) => words[i] === word));
  const families = new Set(longer.map(({ words }) => words.slice(short.length).find((word) => !NEUTRAL_EXTRA.test(word)) || ''));
  families.delete('');
  return families.size <= 1 ? longer.map(({ profile }) => profile) : [];
}

/**
 * @param {string} companyName
 * @param {{ industry?: string, sourceUrl?: string, text?: string, allowFullerName?: boolean }} [hints]
 *   text: the source's title and text, where a longer name ("Minuteman International") may appear.
 *   allowFullerName: when nothing has this exact name, return a company whose name starts with it,
 *   with `fullerName` set. The caller must check it is the right company.
 * @returns {Promise<object|null>} profile or null when nothing reliable was found.
 */
async function findCompanyProfile(companyName, hints = {}) {
  const key = nameKey(companyName);
  if (!key || configuredProviders().length === 0) return null;

  // Job-board account name, e.g. jobs.lever.co/eko-health -> "ekohealth".
  const board = (hints.sourceUrl || '').match(/(?:lever\.co|greenhouse\.io)\/([^/?#]+)/);
  const boardSlug = board ? board[1].replace(/[^a-z0-9]/gi, '').toLowerCase() : null;
  const industryWord = hints.industry && INDUSTRY_HINTS[hints.industry] ? hints.industry.toLowerCase() : '';

  const { results, provider, errors } = await searchWeb(
    `"${companyName}" ${industryWord} company official website LinkedIn revenue employees`,
    { depth: 'basic', maxResults: 8, backup: 'brave' }
  );
  // Every provider failed (limits, outage): throw so the caller retries later.
  if (!provider && errors.length) throw new Error(`Search unavailable: ${errors.map((e) => e.message).join('; ')}`);

  const profiles = [
    ...results.filter((r) => /tavily\.com\/knowledge\/company\//.test(r.url)).map(parseTavilyProfile),
    ...results
      .filter((r) => /linkedin\.com\/company\/[^/?#]+\/?$/.test(r.url))
      .map((r) => (/^#\s/.test(r.content || '') ? parseLinkedInCompany(r) : parseGenericLinkedIn(r))),
    // A page counts as the company's own site only when its domain resembles
    // the company's name (or job-board account): a page on someone else's site
    // with the company's name in its title is about the company, not by it.
    ...results
      .filter((r) => !notOfficial(r.url) && siteResemblesName(r.url, [key, boardSlug]))
      .map(parseOfficialSite)
      .filter(Boolean),
  ];
  const ranked = profiles
    .map((profile) => ({ profile, score: matchScore(profile, key, { boardSlug, industry: hints.industry, sourceKey: nameKey(hints.text) }) }))
    .filter((entry) => entry.score >= 3)
    .sort((a, b) => b.score - a.score);
  let fullerName = null;
  if (ranked.length === 0 && hints.allowFullerName) {
    const longer = fullerNameProfiles(profiles, companyName);
    ranked.push(...longer.map((profile) => ({ profile, score: 1 })));
    fullerName = longer[0]?.name || null;
  }
  if (ranked.length === 0) return null;

  // Merge: best match first, filling gaps from other matches for the same company.
  const best = ranked[0].profile;
  // Matches that don't point to a different LinkedIn company are the same company
  // (e.g. its own website result plus its LinkedIn page).
  const linkedInPath = (url) => (url || '').replace(/^https?:\/\/[^/]+/, '').replace(/\/$/, '');
  const sameCompany = ranked
    .map((entry) => entry.profile)
    .filter(
      (profile) =>
        profile === best ||
        !profile.linkedinUrl ||
        !best.linkedinUrl ||
        linkedInPath(best.linkedinUrl) === linkedInPath(profile.linkedinUrl)
    );
  const pick = (name) => sameCompany.map((profile) => profile[name]).find(Boolean) || null;

  const profile = {
    description: pick('description'),
    website: pick('website'),
    linkedinUrl: pick('linkedinUrl'),
    headquarters: pick('headquarters'),
    linkedinIndustry: pick('linkedinIndustry'),
    employees: pick('employees'),
    employeesRange: pick('employeesRange'),
    founded: pick('founded'),
    revenue: pick('revenue'),
  };
  // A LinkedIn "About us" can be just "Website: https://example.com": use the
  // site and don't show the leftover text as the description.
  const stated = (profile.description || '').match(/\bwebsite\s*[:\-]?\s*((?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+)/i);
  if (stated && !profile.website && !notOfficial(stated[1])) profile.website = toUrl(stated[1]);
  // A data vendor's page is never the company's website (a Tavily profile's
  // "Website:" field can point to one too).
  if (profile.website && notOfficial(profile.website)) profile.website = null;
  profile.description = cleanDescription(profile.description);
  if (!profile.website && !profile.linkedinUrl && !profile.description) return null;
  return { ...profile, ...(fullerName ? { fullerName } : {}), source: `Public company profile / LinkedIn (via ${provider})` };
}

/**
 * The company's LinkedIn industry and description, from its LinkedIn company
 * page as a search provider has indexed it (Tavily first: its results carry the
 * page's "Industry:" field). LinkedIn itself is never fetched: its robots.txt
 * disallows automated access. 1 search credit. Used when the profile has no
 * industry, to rule out IT / software companies (lib/techCompany.js).
 * @param {string} companyName
 * @returns {Promise<{ linkedinIndustry: string|null, linkedinDescription: string|null, linkedinUrl: string }|null>}
 */
async function findLinkedInIndustry(companyName) {
  const key = companyKey(companyName);
  if (!key || configuredProviders().length === 0) return null;
  const { results } = await searchWeb(`site:linkedin.com/company "${companyName}"`, { maxResults: 5, prefer: 'tavily' });
  for (const result of results) {
    const slug = ((result.url || '').match(/linkedin\.com\/company\/([^/?#]+)/) || [])[1];
    if (!slug) continue;
    const text = (result.content || '').replace(/\s+/g, ' ');
    const heading = (text.match(/^#\s*(.+?)\s+(?:Description|Industry|Website):/) || [])[1];
    const slugKey = companyKey(slug.replace(/-/g, ' '));
    // The page must be this company: its name, or a LinkedIn address made from it.
    const same = (heading && companyKey(heading) === key) || slugKey === key || (slugKey.startsWith(key) && key.length >= 4);
    if (!same) continue;
    const linkedinIndustry = field(text, 'Industry');
    // Some results are only the page's "About" text, without labels: use it as the description.
    // Its pieces are joined: "[...]" marks a gap, and the first piece can be a sentence fragment.
    const plain = !/\b(Description|Industry|Website):|#{2,}\s*(Description|Industry)\b/.test(text) ? text.replace(/\s*\[\.\.\.\]\s*/g, ' … ').slice(0, 700) : null;
    const linkedinDescription = cleanDescription(shorten(field(text, 'Description') || plain));
    if (linkedinIndustry || linkedinDescription) {
      return { linkedinIndustry, linkedinDescription, linkedinUrl: `https://www.linkedin.com/company/${slug}` };
    }
  }
  return null;
}

module.exports = { findCompanyProfile, parseTavilyProfile, fullerNameProfiles, matchScore, companyKey, findLinkedInIndustry, parseRevenue, parseCompanySize, parseLinkedInCompany, parseGenericLinkedIn, siteResemblesName, notOfficial, DATA_VENDOR_SITE };
