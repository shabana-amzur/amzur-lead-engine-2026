// Work out which region a lead is in. Target regions: USA, Canada, UAE, Europe
// and Africa (Africa: NetSuite / ERP only; was Kenya only until 2026-12-01;
// Canada added 2026-12-16 for every service, as the USA)
// (India was removed on 2026-12-01: still recognised, so Indian leads are excluded).
// Returns 'USA' | 'Canada' | 'UAE' | 'Europe' | 'India' | 'Africa' | 'Other' (known
// location outside these regions) | 'Unknown' (no location found).
// CommonJS so scripts can require it too.

const TARGET_REGIONS = ['USA', 'Canada', 'UAE', 'Europe', 'Africa'];
// Leads saved before Africa replaced Kenya.
const normalizeRegion = (region) => (region === 'Kenya' ? 'Africa' : region);

// Regions where Amzur only wants some kinds of work. Africa: ERP / NetSuite only.
const ERP_TEXT =
  /\b(erp|netsuite|net suite|enterprise resource planning|business central|dynamics 365|dynamics nav|sap|s\/4 ?hana|odoo|sage (x3|intacct|200|300|evolution)|oracle (fusion|cloud erp|e-business))\b/i;
// Services sold only in some regions: IT Staffing is USA only (ICP sheet), and
// Canada since 2026-12-16 (user: Canada gets every service, as the USA).
// A lead in another known region is ruled out; an unknown location is kept.
const SERVICE_REGIONS = {
  Staffing: ['USA', 'Canada'],
  Offshore: ['USA', 'Canada', 'Europe'],
  Extended: ['USA', 'Canada', 'Europe'],
  // Solutions / Software and Cloud & Managed Services: USA primary, UAE secondary (ICP sheet).
  Cloud: ['USA', 'Canada', 'UAE'],
  Solution: ['USA', 'Canada', 'UAE'],
  'Application Development': ['USA', 'Canada', 'UAE'],
  'Legacy Modernization': ['USA', 'Canada', 'UAE'],
};
const REGION_RULES = {
  Africa: { label: 'ERP / NetSuite only', allows: ({ lob, text }) => lob === 'ERP' && ERP_TEXT.test(text || '') },
};

const US_STATES = [
  'alabama', 'alaska', 'arizona', 'arkansas', 'california', 'colorado', 'connecticut', 'delaware', 'florida', 'georgia',
  'hawaii', 'idaho', 'illinois', 'indiana', 'iowa', 'kansas', 'kentucky', 'louisiana', 'maine', 'maryland',
  'massachusetts', 'michigan', 'minnesota', 'mississippi', 'missouri', 'montana', 'nebraska', 'nevada',
  'new hampshire', 'new jersey', 'new mexico', 'new york', 'north carolina', 'north dakota', 'ohio', 'oklahoma',
  'oregon', 'pennsylvania', 'rhode island', 'south carolina', 'south dakota', 'tennessee', 'texas', 'utah', 'vermont',
  'virginia', 'washington', 'west virginia', 'wisconsin', 'wyoming', 'district of columbia',
];
const US_STATE_CODES = 'AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC';
const US_CITIES = [
  'san francisco', 'los angeles', 'san diego', 'san jose', 'seattle', 'boston', 'chicago', 'austin', 'dallas',
  'houston', 'denver', 'atlanta', 'miami', 'phoenix', 'philadelphia', 'detroit', 'minneapolis', 'nashville',
  'charlotte', 'raleigh', 'pittsburgh', 'salt lake city', 'portland', 'new york city', 'nyc', 'brooklyn',
  'silicon valley', 'bay area', 'palo alto', 'mountain view', 'menlo park', 'cambridge, ma', 'el segundo', 'torrance',
  'irvine', 'san mateo', 'emeryville',
];

// Canada (2026-12-16). Province codes only after a comma ("Toronto, ON").
// Not "London" (Europe), "Victoria", "Hamilton", "Waterloo", "Halifax" (a UK
// bank too) or "Regina" / "Markham" (also names);
// "Vancouver, WA" stays in the USA because the state code is checked first.
const CANADA_PLACES = [
  'canada', 'ontario', 'quebec', 'québec', 'british columbia', 'alberta', 'manitoba', 'saskatchewan', 'nova scotia',
  'new brunswick', 'newfoundland', 'prince edward island', 'toronto', 'vancouver', 'calgary', 'montreal', 'montréal',
  'ottawa', 'edmonton', 'winnipeg', 'mississauga', 'brampton', 'burnaby', 'surrey, bc', 'quebec city', 'kitchener',
  'saskatoon',
];
const CANADA_PROVINCE_CODES = 'ON|QC|BC|AB|MB|SK|NS|NB|NL|PE';

// NetSuite ERP in Africa (ICP sheet). Tier 1: South Africa (Johannesburg /
// Gauteng), Nigeria (Lagos), Kenya (Nairobi), Egypt. Tier 2: Morocco, Ghana,
// Mauritius, Cote d'Ivoire (scores lower).
const AFRICA_TIER1_PLACES = [
  'south africa', 'johannesburg', 'gauteng', 'sandton', 'pretoria', 'cape town', 'durban',
  'nigeria', 'nigerian', 'lagos', 'abuja',
  'kenya', 'kenyan', 'nairobi', 'mombasa', 'kisumu', 'nakuru', 'eldoret', 'thika', 'westlands, nairobi',
  'egypt', 'egyptian', 'cairo', 'alexandria', 'giza',
];
const AFRICA_TIER2_PLACES = [
  'morocco', 'moroccan', 'casablanca', 'rabat', 'marrakech', 'tangier',
  'ghana', 'ghanaian', 'accra', 'kumasi',
  'mauritius', 'port louis', 'ebene',
  "cote d'ivoire", "côte d'ivoire", 'ivory coast', 'abidjan',
];

const UAE_PLACES = ['united arab emirates', 'uae', 'u.a.e', 'dubai', 'abu dhabi', 'sharjah', 'ajman', 'ras al khaimah', 'fujairah'];

const INDIA_PLACES = [
  'india', 'bengaluru', 'bangalore', 'hyderabad', 'pune', 'mumbai', 'chennai', 'new delhi', 'delhi', 'gurugram',
  'gurgaon', 'noida', 'kolkata', 'ahmedabad', 'kochi', 'visakhapatnam', 'vizag', 'jaipur', 'coimbatore',
  'thiruvananthapuram', 'trivandrum', 'indore', 'chandigarh', 'mysuru', 'mysore', 'nagpur', 'bhubaneswar',
  // States (government tenders name the state, not a city).
  'uttarakhand', 'uttar pradesh', 'maharashtra', 'karnataka', 'tamil nadu', 'telangana', 'andhra pradesh', 'kerala',
  'gujarat', 'rajasthan', 'haryana', 'bihar', 'west bengal', 'odisha', 'madhya pradesh', 'assam', 'jharkhand',
  'chhattisgarh', 'himachal pradesh', 'dehradun', 'lucknow', 'bhopal', 'patna',
];

const EUROPE_PLACES = [
  'europe', 'european union', 'united kingdom', 'uk', 'u.k.', 'england', 'scotland', 'wales', 'northern ireland',
  'ireland', 'germany', 'france', 'spain', 'portugal', 'italy', 'netherlands', 'the netherlands', 'belgium',
  'luxembourg', 'switzerland', 'austria', 'denmark', 'sweden', 'norway', 'finland', 'iceland', 'poland',
  'czech republic', 'czechia', 'slovakia', 'hungary', 'romania', 'bulgaria', 'greece', 'croatia', 'slovenia',
  'serbia', 'estonia', 'latvia', 'lithuania', 'malta', 'cyprus', 'ukraine',
  'london', 'manchester', 'birmingham', 'edinburgh', 'glasgow', 'dublin', 'berlin', 'munich', 'hamburg', 'frankfurt',
  'cologne', 'stuttgart', 'paris', 'lyon', 'madrid', 'barcelona', 'lisbon', 'porto', 'rome', 'milan', 'amsterdam',
  'rotterdam', 'the hague', 'eindhoven', 'brussels', 'antwerp', 'zurich', 'geneva', 'vienna', 'copenhagen',
  'stockholm', 'oslo', 'helsinki', 'warsaw', 'krakow', 'prague', 'budapest', 'bucharest', 'athens', 'tallinn',
  // UK / EU notices that name only a county, a currency or the tender service
  // (Exa RFP searches, 2026-12-10: "Cheshire Peaks & Plains Housing Trust ...
  // Estimated value £600,000 ... Source Find a Tender" read as Unknown).
  '£', '€', 'find a tender', 'contracts finder', 'cheshire', 'yorkshire', 'lancashire', 'merseyside', 'west midlands',
  'east midlands', 'greater manchester', 'cornwall', 'devon', 'somerset', 'hampshire', 'northumberland',
];

// Known places outside the target regions (to tell "Other" from "Unknown").
const OTHER_PLACES = [
  'mexico', 'brazil', 'argentina', 'chile', 'colombia', 'peru', 'australia', 'new zealand', 'sydney',
  'melbourne', 'singapore', 'malaysia', 'indonesia', 'philippines', 'vietnam', 'thailand', 'china', 'hong kong',
  'japan', 'tokyo', 'south korea', 'korea', 'taiwan', 'pakistan', 'bangladesh', 'sri lanka', 'nepal',
  'saudi arabia', 'riyadh', 'qatar', 'doha', 'kuwait', 'bahrain', 'oman', 'israel', 'tel aviv', 'turkey', 'istanbul',
  'angola', 'luanda', 'russia',
  'rwanda', 'kigali', 'uganda', 'kampala', 'tanzania', 'dar es salaam', 'ethiopia', 'addis ababa',
];

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordList = (places) => new RegExp(`(^|[^a-z])(${places.map(escape).join('|')})([^a-z]|$)`, 'i');

const MATCHERS = [
  ['UAE', wordList(UAE_PLACES)],
  ['Africa', wordList([...AFRICA_TIER1_PLACES, ...AFRICA_TIER2_PLACES])],
  ['India', wordList(INDIA_PLACES)],
  // The country named outright decides; then US state codes, so "Vancouver, WA"
  // is the USA and "Vancouver, BC" Canada; then the place names.
  ['Canada', wordList(['canada'])],
  ['USA', wordList(['united states', 'united states of america', 'usa', 'u.s.', 'u.s.a.', 'us-based'])],
  ['USA', new RegExp(`,\\s*(${US_STATE_CODES})(\\b|$)`)], // "Austin, TX"
  ['Canada', new RegExp(`,\\s*(${CANADA_PROVINCE_CODES})(\\b|$)`)], // "Toronto, ON"
  ['Canada', wordList(CANADA_PLACES)],
  ['USA', wordList([...US_STATES, ...US_CITIES])],
  ['USA', /\b(remote|anywhere)\s*[-–(,]\s*(us|usa|united states)\b|\(us\)/i],
  ['Europe', wordList(EUROPE_PLACES)],
  ['Other', wordList(OTHER_PLACES)],
];

// Region of a single location string, or null.
function regionOf(text) {
  if (!text) return null;
  const value = String(text);
  // "Canada" etc. must win over a state-name collision like "Georgia" only when it's the country.
  for (const [region, pattern] of MATCHERS) {
    if (pattern.test(value)) return region;
  }
  return null;
}

/**
 * @param {{ locations?: string[], text?: string }} input
 *   locations: explicit location fields, most reliable first (job location, HQ).
 *   text: free text to scan when no explicit location is known.
 * @returns {{ region: string, location: string|null }}
 */
function classifyGeography({ locations = [], text = '' } = {}) {
  for (const location of locations.filter(Boolean)) {
    const region = regionOf(location);
    if (region) return { region, location: String(location) };
  }
  // Free text: count mentions per region and take the most mentioned.
  const counts = {};
  for (const [region, pattern] of MATCHERS) {
    const global = new RegExp(pattern.source, pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`);
    const hits = (String(text).match(global) || []).length;
    if (hits) counts[region] = (counts[region] || 0) + hits;
  }
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return best ? { region: best[0], location: null } : { region: 'Unknown', location: null };
}

const isTargetRegion = (region) => TARGET_REGIONS.includes(normalizeRegion(region));
// A known place outside the target regions ('Other', 'India'); 'Unknown' isn't.
const isOutsideRegion = (region) => !!region && region !== 'Unknown' && !isTargetRegion(region);

// ISO country codes (as LinkedIn uses them in profile addresses and in
// country links like in.linkedin.com) -> target region. LinkedIn uses "uk" for
// the United Kingdom. Any other country code is 'Other'.
const EUROPE_CODES = [
  'GB', 'UK', 'IE', 'DE', 'FR', 'ES', 'PT', 'IT', 'NL', 'BE', 'LU', 'CH', 'AT', 'DK', 'SE', 'NO', 'FI', 'IS', 'PL',
  'CZ', 'SK', 'HU', 'RO', 'BG', 'GR', 'HR', 'SI', 'RS', 'EE', 'LV', 'LT', 'MT', 'CY', 'UA',
];
const AFRICA_CODES = ['ZA', 'NG', 'KE', 'EG', 'MA', 'GH', 'MU', 'CI'];
const COUNTRY_REGIONS = { US: 'USA', CA: 'Canada', AE: 'UAE', IN: 'India', ...Object.fromEntries(AFRICA_CODES.map((code) => [code, 'Africa'])), ...Object.fromEntries(EUROPE_CODES.map((code) => [code, 'Europe'])) };

/** Region of a two-letter country code, or null when it isn't one. */
function regionOfCountryCode(code) {
  if (!/^[a-z]{2}$/i.test(code || '')) return null;
  return COUNTRY_REGIONS[code.toUpperCase()] || 'Other';
}

/**
 * Region check for a LinkedIn post. Two places are checked:
 * - where the author is based (their LinkedIn profile location), and
 * - where the work is needed (places named in the post).
 * Either one known to be outside the target regions rules the post out, as do
 * region rules (Africa: ERP only) for either. Unknown places don't rule it out.
 * The lead's region is the author's when known, else the post's.
 * @param {{ author?: { country?: string|null, locality?: string|null }|null, text?: string, lob?: string }} input
 * @returns {{ ok: boolean, reason?: string, region: string, location: string|null, profileRegion: string, needRegion: string }}
 */
// "IN" -> "India"; LinkedIn's "UK" is ISO "GB".
function countryName(code) {
  if (!/^[a-z]{2}$/i.test(code || '')) return code || null;
  const iso = code.toUpperCase() === 'UK' ? 'GB' : code.toUpperCase();
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(iso) || iso;
  } catch {
    return iso;
  }
}

function linkedInGeography({ author, text = '', lob } = {}) {
  const authorPlace = (author && (author.locality || countryName(author.country))) || null;
  const profileRegion = (author && (regionOfCountryCode(author.country) || regionOf(author.locality))) || 'Unknown';
  const need = classifyGeography({ text });
  // India named in a post is usually where the team should be ("a dedicated
  // team in India"): Amzur delivers from India, so it doesn't rule a post out.
  const needRegion = need.region === 'India' ? 'Unknown' : need.region;
  const known = profileRegion !== 'Unknown';
  const result = {
    region: known ? profileRegion : needRegion,
    location: known ? authorPlace : needRegion === 'Unknown' ? null : need.location,
    profileRegion,
    needRegion,
  };
  if (isOutsideRegion(profileRegion)) return { ...result, ok: false, reason: `author based in ${authorPlace}, outside target regions` };
  if (isOutsideRegion(needRegion)) return { ...result, ok: false, reason: 'post names a place outside target regions' };
  for (const region of new Set([profileRegion, needRegion])) {
    const allowed = regionAllows(region, { lob, text });
    if (!allowed.ok) return { ...result, ok: false, reason: allowed.reason };
  }
  return { ...result, ok: true };
}

/**
 * Whether a lead in this region is the kind of work Amzur wants there.
 * Africa: only ERP / NetSuite (ERP line of business and ERP named in the text).
 * Other regions: everything.
 * @param {string} region
 * @param {{ lob?: string, text?: string }} lead
 * @returns {{ ok: boolean, reason?: string }}
 */
function regionAllows(region, lead = {}) {
  const r = normalizeRegion(region);
  const onlyIn = SERVICE_REGIONS[lead.lob];
  const serviceName = { Staffing: 'IT Staffing', Offshore: 'Offshore Extended Teams', Extended: 'Extended Teams', Solution: 'Solution Engineering', Cloud: 'Cloud & Managed Services' }[lead.lob] || lead.lob;
  if (onlyIn && r && r !== 'Unknown' && !onlyIn.includes(r)) return { ok: false, reason: `${serviceName}: ${onlyIn.join(' / ')} only` };
  const rule = REGION_RULES[r];
  if (!rule || rule.allows(lead)) return { ok: true };
  return { ok: false, reason: `${r}: ${rule.label}` };
}

/**
 * Region of a lead from its most reliable location data: the job location,
 * the company's headquarters, the stored HQ, then the source text.
 */
function leadGeography({ requirement, profile, hq, text }) {
  const facts = (requirement && requirement.facts) || [];
  const jobLocation = (facts.find((fact) => /location|place/i.test(fact.label)) || {}).value;
  // Old leads stored "USA" as a placeholder HQ, not real data.
  const storedHq = hq && hq !== 'USA' ? hq : null;
  return classifyGeography({
    locations: [jobLocation, profile && profile.headquarters, storedHq],
    text: [text, requirement && requirement.headline, requirement && requirement.summary].filter(Boolean).join(' '),
  });
}

// Africa tier 2 (Morocco, Ghana, Mauritius, Cote d'Ivoire) scores lower than tier 1.
const AFRICA_TIER2 = wordList(AFRICA_TIER2_PLACES);
const isAfricaTier2 = (location) => AFRICA_TIER2.test(String(location || '')) || /^(MA|GH|MU|CI)$/i.test(String(location || '').trim());

// Extended Teams in Europe: UK, Nordics and Benelux first, Iceland for energy (ICP sheet).
const ET_PRIORITY_EUROPE = wordList([
  'united kingdom', 'uk', 'england', 'scotland', 'wales', 'london', 'manchester', 'edinburgh', 'gb',
  'denmark', 'sweden', 'norway', 'finland', 'iceland', 'copenhagen', 'stockholm', 'oslo', 'helsinki', 'reykjavik',
  'netherlands', 'the netherlands', 'belgium', 'luxembourg', 'amsterdam', 'rotterdam', 'brussels',
]);
const isExtendedTeamsPriorityEurope = (location) => ET_PRIORITY_EUROPE.test(String(location || ''));

module.exports = { US_STATES, US_STATE_CODES, normalizeRegion, isAfricaTier2, isExtendedTeamsPriorityEurope, classifyGeography, leadGeography, linkedInGeography, regionOfCountryCode, isTargetRegion, isOutsideRegion, regionAllows, TARGET_REGIONS };
