// Distinct job titles: open roles are counted once per title, not once per
// posting. CommonJS so scripts and tests can use it.
// Distinct roles (user, 2026-12-08: "switch to distinct titles"): the same
// job advertised in several cities or boards is one role. A title's trailing or
// bracketed qualifier is dropped only when every word in it is a place (or a
// word of the posting's own location) or an employment term: "(Oakland, CA
// Office)", ", London", "(US Shift)", "(Czechia - b2b contract)". Seniority
// ("II" / "III", Senior / Staff) and team qualifiers (", Payments") stay.
const PLACE_WORDS = new Set(('remote hybrid onsite on site in office offices based anywhere worldwide global shift us usa u s united states america americas north south ' +
  'uk united kingdom gb britain emea apac latam lat am europe eu european canada india germany france spain ireland israel poland czechia czech republic brazil mexico ' +
  'portugal netherlands australia singapore japan argentina colombia romania ukraine sweden denmark norway finland switzerland austria italy belgium uae dubai ' +
  'nyc ny sf bay area east west coast central mountain pacific eastern time zone timezone est pst cst cet gmt utc emea apj').split(' '));
const EMPLOYMENT_WORDS = new Set('person contract contractor contractors b2b full part time fixed term fte temporary temp permanent month months year relocation assistance available visa sponsorship w2 only and or the of in to'.split(' '));

function isPlaceOrTerm(segment, locationWords) {
  const words = String(segment || '').toLowerCase().match(/[a-z0-9]+/g) || [];
  return words.length > 0 && words.every((word) => /^\d+$/.test(word) || PLACE_WORDS.has(word) || EMPLOYMENT_WORDS.has(word) || locationWords.has(word));
}

/** A job title reduced to the role: location / employment qualifiers dropped, spelling evened out. */
function roleKey(title, location = '') {
  const locationWords = new Set(String(location || '').toLowerCase().match(/[a-z0-9]+/g) || []);
  let value = String(title || '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  // Bracketed qualifiers anywhere: "(Oakland, CA Office)", "[Remote]".
  value = value.replace(/\s*[([]([^)\]]*)[)\]]/g, (whole, inside) => (isPlaceOrTerm(inside, locationWords) ? '' : whole));
  // Trailing qualifiers after " - ", " – ", " — ", ", ", " | ", " @ ".
  for (;;) {
    const match = value.match(/^(.*\S)\s*(?:\s[-–—|@]\s|,\s)\s*([^,|@–—]+)$/);
    if (!match || !isPlaceOrTerm(match[2], locationWords)) break;
    value = match[1];
  }
  return value
    .toLowerCase()
    .replace(/\bsr\b\.?/g, 'senior')
    .replace(/\bjr\b\.?/g, 'junior')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9+#]+/g, ' ')
    .trim();
}

/**
 * Postings grouped into distinct roles: one entry per role, with every
 * location it's advertised in and how many postings it has.
 * @param {{ title: string, location?: string, url?: string | null }[]} jobs
 */
function distinctRoles(jobs) {
  const byRole = new Map();
  for (const job of jobs || []) {
    const key = roleKey(job.title, job.location);
    if (!byRole.has(key)) byRole.set(key, { key, title: String(job.title || '').trim(), postings: 0, locations: [], urls: [] });
    const role = byRole.get(key);
    role.postings++;
    if (job.location && !role.locations.includes(job.location)) role.locations.push(job.location);
    if (job.url) role.urls.push(job.url);
  }
  return [...byRole.values()];
}

module.exports = { roleKey, distinctRoles };
