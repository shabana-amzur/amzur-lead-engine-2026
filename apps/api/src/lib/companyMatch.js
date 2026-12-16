// Is the company a lead describes the company the news is about? (user,
// 2026-12-14: "build the company mix-up check".) News leads are looked up by
// name, and short names are shared: "Slice raises $100M" was an Indian bank but
// the lead described a New York pizza platform, "Pulse appoints a CFO" was Pulse
// Seismic in Calgary but the lead described an Ohio learning platform, and Amca,
// an aerospace parts maker, got a Milwaukee debt collector's details.
//
// What the story says is compared with the details found: what the company does,
// where it is, and its full name. Plain rules, no AI. The story's text is the
// excerpts of the free Brave search that finds the article anyway
// (lib/newsArticle.js): many news sites refuse scripts, so pages aren't read.
//
//   match     something specific agrees, and nothing says otherwise
//   mismatch  nothing agrees, and the name, or both the place and the business, differ
//   review    can't tell: saved, marked "Review required"
//
// CommonJS so scripts and tests can use it.
const { US_STATES, US_STATE_CODES, classifyGeography } = require('./geography');

// What a company does. Software, AI and "technology" are left out: nearly every
// company in the news says them, so sharing them proves nothing.
const TOPICS = [
  ['banking and payments', /\b(bank(s|ing)?|neobank|fintech|lend(er|ing)|loans?|financial institutions?|credit (cards?|unions?)|payments?|financial services|finance services|remittances?|brokerage|wealth management|asset management|hedge funds?|capital markets|investment (bank(ing)?|firm)|crypto(currency)?|digital assets?|bitcoin|blockchain)\b/i],
  ['debt collection', /\b(debt collect(ion|or)|collections? agency|accounts? receivables?)\b/i],
  ['insurance', /\b(insur(ance|er|ers|tech)|reinsurance|underwrit(ing|er|ers)|annuit(y|ies))\b/i],
  ['professional services', /\b(professional services|advisory|consulting|consultancy)\b/i],
  ['accounting and audit', /\b(accountan(cy|ts?)|accounting|audit(s|ing|ors?)?|payroll|bookkeeping)\b/i],
  ['healthcare', /\b(health ?care|healthtech|hospitals?|clinic(s|al|ians?)?|patients?|medical|medicine|nurs(e|es|ing)|telehealth|pharma(ceuticals?|cy)?|biotech(nology)?|therapeutics?|drug discovery|diagnostics?)\b/i],
  ['restaurants and food', /\b(restaurants?|pizza|pizzerias?|diners?|hospitality|food (and beverage|delivery|service)|foodservice|cater(ing|ers?)|grocer(y|ies)|beverages?)\b/i],
  ['energy', /\b(energy|oil (and|&) gas|natural gas|seismic|upstream|midstream|renewables?|solar|wind farms?|wave power|utilities|nuclear|biogas|drilling|electricity)\b/i],
  ['defence and aerospace', /\b(defen[cs]e|military|aerospace|aircraft|drones?|missiles?|munitions?|navy|army|space(craft|flight))\b/i],
  ['manufacturing', /\b(manufactur(e|es|er|ers|ing)|factor(y|ies)|machin(ery|ing)|industrial (supply|equipment|parts)|components?)\b/i],
  ['chips and computing hardware', /\b(chips?|semiconductors?|cpus?|gpus?|processors?|silicon|data cent(er|re)s?)\b/i],
  ['security systems', /\b(security (systems?|integrator|solutions)|access control|video surveillance|alarms?|life safety|nurse call)\b/i],
  ['cleaning equipment', /\b(floor (care|clean(ing|ers?)|scrubbers?)|janitorial|cleaning (equipment|products|services))\b/i],
  ['learning and training', /\b(learning (&|and|platform|management|experience)|e-?learning|training platform|sales enablement|schools?|students?|universit(y|ies)|tutor(s|ing)|education(al)?)\b/i],
  ['government', /\b(governor|state government|state agenc(y|ies)|city council|county|legislature|public sector|citizens)\b/i],
  ['retail and consumer goods', /\b(retail(er|ers)?|e-?commerce|apparel|fashion|footwear|cosmetics|beauty|consumer (goods|products)|shoppers?|merchants?)\b/i],
  ['property and construction', /\b(real estate|propert(y|ies) management|construction|homebuild(er|ers|ing)|contractors?|landlords?|tenants?|mortgages?)\b/i],
  ['transport and logistics', /\b(logistics|freight|trucking|shipping|shipments?|supply chains?|airlines?|railways?|warehous(e|es|ing)|couriers?)\b/i],
  ['media and games', /\b(gam(es?|ing)|gamers?|playable|entertainment|film|music|publish(er|ing)|news (platform|publisher)|stream(ing|ers?)|advertis(ing|ers?))\b/i],
  ['legal', /\b(law firms?|lawyers?|attorneys?|legal (tech|services|work|teams?)|litigation|contracts? review)\b/i],
  ['farming', /\b(farm(s|ers?|ing)?|agricultur(e|al)|crops?|agtech|livestock)\b/i],
  ['travel', /\b(travel(lers?|ers?)?|hotels?|tourism|vacation|airbnb)\b/i],
  ['telecoms', /\b(telecom(s|munications)?|broadband|wireless carrier|fib(er|re) network|satellites?)\b/i],
  ['translation', /\b(translation|locali[sz]ation|multilingual|interpret(ing|ers?))\b/i],
  ['precious metals', /\b(precious metals?|gold|silver|bullion|jewel(ry|lery|lers?))\b/i],
  ['cybersecurity', /\b(cyber ?security|threat (detection|intelligence)|vulnerabilit(y|ies)|ransomware|malware)\b/i],
  ['robotics and vehicles', /\b(robot(s|ics)?|autonomous (vehicles?|systems?|driving)|self-driving|automotive|electric vehicles?|evs?)\b/i],
  ['engineering simulation', /\b(cfd|fluid dynamics|finite element|simulation software|cad)\b/i],
];
// Words that say nothing about which company it is.
const GENERIC = new Set(
  `about above across advance advanced after against also among amount announced announcement annual another appointed appointment appoints around artificial based because become been before being best better billion
brand brands bring brings build builder builders building builds built business businesses capital capabilities career chief client clients closed cloud come comes community companies company complete completed completely continue create created creates creating current
customer customers data deliver delivers delivering deploy design designed develop developed developer developers development digital director dollars drive driven early effective empower empowers employees enable enables engineer engineering engineers enterprise enterprises ever every everything
executive expand expands expanding expansion experience experienced fast faster field financial financing find first firm focus focused follow following followers founded founder founders from full funding fund future generation getting global globally great group grow growing grows growth have headquarters
headquartered help helping helps high highly hire hiring holdings http https human improve including increase industries industry infrastructure inside innovation innovative integrated intelligence intelligent into investment investments investor investors join joined joins just know large largest launch launched
leader leaders leadership leading learn level limited linkedin local located long machine made major make makes making management manager many market marketing markets mission model models modern more most name named nation national need needs network never next number offer offering offers office officer offices online only operate
operates operating operations opportunities opportunity organization organizations other over owned participation partner partners partnership people performance place plan plans platform platforms power powered powerful premier president previously private process product production products professional program project projects proud provide provided provider
providers provides providing public quality raise raised raises reach read real release report reports research responsible result results right round round's scale secure senior series serve serves service services serving several share since single small smart software solution solutions some space specialized specializes speed start started startup state states
strategic strategy strong success successful support supports system systems team teams tech technologies technology than that their them there these they thing this those three through time today together tools total track transform transforming trusted under unique united until used user users uses using valuation value venture ventures very vision
want website well were expertise backed revenue information bringing function manage connect million spend include engagement moment trade status capacity control account finance co-founder veteran lifecycle resource resources feature features daily learning training backing what when where which while will with within without work working world worldwide would year years your january february march april june july august september october november december monday tuesday wednesday thursday friday saturday sunday north south east west street america american`.split(/\s+/)
);

// "Solutions", "Inc": words a full name adds that don't make it another company.
const NEUTRAL_NAME = /^(solutions|software|group|holdings?|labs?|global|international|limited|plc|gmbh|ag|sa|bv|pty|io|hq|app|ai|the|inc|llc|ltd|corp|corporation|co|company|technologies|technology|tech|com|us|usa|systems|and|of|for)$/i;
const LEGAL = '(?:Inc|LLC|L\\.L\\.C|Ltd|Limited|Corp|Corporation|PLC|plc|GmbH|S\\.A|N\\.V|B\\.V|Pty|LP|LLP|Co)';
// Capitalised words after a name that start a headline or a job title, not a longer name.
const NOT_A_NAME =
  /^(raises?|raised|secures?|secured|lands?|closes?|closed|bags|nabs|gets|announces?|announced|appoints?|appointed|names?|named|taps|hires?|hired|acquires?|acquired|completes?|completed|launches|expands?|to|for|and|in|on|of|at|as|by|with|from|is|has|was|will|series|seed|ceo|cto|cfo|cio|coo|co-?founders?|founders?|president|chief|chairman|chair|board|new|the|a|an|its|joins?|adds?|welcomes?|promotes?|selects?|january|february|march|april|may|june|july|august|september|october|november|december|linkedin|news|press|about|careers|jobs|inc|llc|ltd|corp)$/i;

const plain = (text) =>
  String(text || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#39;|&rsquo;|’|‘/g, "'")
    .replace(/&quot;|&ldquo;|&rdquo;|“|”/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const squash = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// ---- places ----

const CODES = US_STATE_CODES.split('|');
const STATE_CODE = new Map(
  Object.entries({
    alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA', colorado: 'CO', connecticut: 'CT', delaware: 'DE', florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA', kansas: 'KS', kentucky: 'KY', louisiana: 'LA', maine: 'ME', maryland: 'MD', massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS', missouri: 'MO', montana: 'MT', nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY', 'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK', oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI', 'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT', virginia: 'VA', washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI', wyoming: 'WY', 'district of columbia': 'DC',
    // As press releases shorten them: "ANDOVER, Mass.--"
    ala: 'AL', ariz: 'AZ', ark: 'AR', calif: 'CA', colo: 'CO', conn: 'CT', del: 'DE', fla: 'FL', ga: 'GA', ill: 'IL', ind: 'IN', kan: 'KS', ky: 'KY', md: 'MD', mass: 'MA', mich: 'MI', minn: 'MN', miss: 'MS', mo: 'MO', mont: 'MT', neb: 'NE', nev: 'NV', okla: 'OK', ore: 'OR', pa: 'PA', tenn: 'TN', tex: 'TX', va: 'VA', vt: 'VT', wash: 'WA', wis: 'WI', wyo: 'WY',
  })
);
const CITY_STATE = {
  'san francisco': 'CA', 'los angeles': 'CA', 'san diego': 'CA', 'san jose': 'CA', 'el segundo': 'CA', torrance: 'CA', irvine: 'CA', 'san mateo': 'CA', emeryville: 'CA', 'palo alto': 'CA', 'mountain view': 'CA', 'menlo park': 'CA', 'redwood city': 'CA', sunnyvale: 'CA', 'santa clara': 'CA', 'santa monica': 'CA', oakland: 'CA', berkeley: 'CA', 'silicon valley': 'CA', 'bay area': 'CA', seattle: 'WA', bellevue: 'WA', boston: 'MA', chicago: 'IL', austin: 'TX', dallas: 'TX', houston: 'TX', plano: 'TX', 'san antonio': 'TX', denver: 'CO', boulder: 'CO', atlanta: 'GA', miami: 'FL', tampa: 'FL', orlando: 'FL', phoenix: 'AZ', scottsdale: 'AZ', philadelphia: 'PA', pittsburgh: 'PA', detroit: 'MI', minneapolis: 'MN', nashville: 'TN', charlotte: 'NC', raleigh: 'NC', 'salt lake city': 'UT', 'new york city': 'NY', nyc: 'NY', manhattan: 'NY', brooklyn: 'NY', milwaukee: 'WI', cleveland: 'OH', cincinnati: 'OH', 'st. louis': 'MO', 'kansas city': 'MO', baltimore: 'MD', 'las vegas': 'NV', indianapolis: 'IN', 'new orleans': 'LA',
};

/** "Plano, Texas, United States" -> { region: 'USA', state: 'TX' }; null when no place is recognised. */
function placeOf(text) {
  const value = plain(text);
  if (!value) return null;
  const region = classifyGeography({ locations: [value] }).region;
  let state = null;
  const parts = value.split(/[,;|/()]+/).map((part) => part.trim().replace(/\.$/, ''));
  for (const part of parts) {
    const lower = part.toLowerCase();
    if (STATE_CODE.has(lower) && (lower.length > 2 || /[.]/.test(value) || /^[A-Z]{2}$/.test(part))) state = state || STATE_CODE.get(lower);
    else if (/^[A-Z]{2}$/.test(part) && CODES.includes(part) && parts.length > 1) state = state || part;
  }
  if (!state) for (const part of parts) state = state || CITY_STATE[part.toLowerCase()] || null;
  if (state && (region === 'USA' || region === 'Unknown')) return { region: 'USA', state };
  // "Georgia" alone or "Washington" can be elsewhere; with another region named, that wins.
  return region === 'Unknown' ? null : { region, state: region === 'USA' ? state : null };
}

// "The Indian lender", "a Canadian startup": the country, said of the company itself.
const NATIONALITY = {
  American: 'USA', 'U.S.': 'USA', US: 'USA', Emirati: 'UAE', UAE: 'UAE', Indian: 'India',
  British: 'Europe', UK: 'Europe', English: 'Europe', Scottish: 'Europe', Irish: 'Europe', French: 'Europe', German: 'Europe', Dutch: 'Europe', Belgian: 'Europe', Swiss: 'Europe', Austrian: 'Europe', Swedish: 'Europe', Danish: 'Europe', Norwegian: 'Europe', Finnish: 'Europe', Icelandic: 'Europe', Estonian: 'Europe', Polish: 'Europe', Spanish: 'Europe', Portuguese: 'Europe', Italian: 'Europe', Greek: 'Europe',
  Nigerian: 'Africa', Kenyan: 'Africa', Egyptian: 'Africa', Moroccan: 'Africa', Ghanaian: 'Africa', 'South African': 'Africa',
  Canadian: 'Canada', Australian: 'Other', Israeli: 'Other', Singaporean: 'Other', Chinese: 'Other', Japanese: 'Other', Korean: 'Other', 'South Korean': 'Other', Brazilian: 'Other', Mexican: 'Other', Indonesian: 'Other', Saudi: 'Other', Turkish: 'Other', Pakistani: 'Other', Malaysian: 'Other',
};
const COMPANY_NOUN = '(?:banks?|lender|company|start-?up|scale-?up|firm|fintech|insurer|insurtech|retailer|maker|manufacturer|developer|provider|platform|group|business|unicorn|operator)';

// Same city: the same state (or region) and a shared city name. Sharing only a state proves little.
const cityOf = (place) => plain(place.said).split(',')[0].trim().toLowerCase();
const sameState = (a, b) => a.region === b.region && a.region === 'USA' && !!a.state && a.state === b.state;
const sameCity = (a, b) => a.region === b.region && (a.region !== 'USA' || sameState(a, b)) && cityOf(a).length > 3 && cityOf(a) === cityOf(b);
const differentPlace = (a, b) => a.region !== b.region || (a.region === 'USA' && !!a.state && !!b.state && a.state !== b.state);

const MONTH = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\\.?';
// "CALGARY, Alberta, Dec. 09, 2026 (GLOBE NEWSWIRE) --", "PLANO, Texas--(BUSINESS WIRE)--", "ANDOVER, Mass.—"
const DATELINE = new RegExp(`(?:^|[.…·|"-]\\s?|\\s)([A-Z][A-Za-z.' ]{2,28}(?:,\\s*[A-Z][A-Za-z. ]{1,20}){0,2}),?\\s*(?:(?:${MONTH}\\s+\\d{1,2},?\\s+\\d{4})\\s*)?(?:,?\\s*\\((?:GLOBE|BUSINESS|PR|ACCESS|EIN)[^)]{0,20}\\)\\s*)?(?:--|—|–|\\s-\\s)`, 'g');

/** Places the story gives for this company, not for others it names. */
function storyPlaces(text, name) {
  const found = [];
  const add = (value) => {
    const place = placeOf(value);
    if (place) found.push({ ...place, said: value.trim().replace(/^the\s+/i, '') });
  };
  for (const match of text.matchAll(DATELINE)) {
    // The dateline opens the release: the company's name follows it closely.
    const after = text.slice(match.index + match[0].length, match.index + match[0].length + 220);
    // "... Management platform. NEW YORK": the city starts after the last sentence.
    if (after.includes(name)) add(match[1].replace(/^.*[a-z]{2,}\.\s+/, ''));
  }
  const n = escape(name);
  const BASED = `((?:[A-Z][A-Za-z.']+[ ,]+){0,3}[A-Z][A-Za-z.']+)[- ](?:based|headquartered)`;
  for (const match of text.matchAll(new RegExp(`${BASED}\\b(?:\\s+[a-z][\\w-]*){0,5}\\s+${n}\\b`, 'g'))) add(match[1]);
  for (const match of text.matchAll(new RegExp(`\\b${n}(?:\\s+[A-Z][\\w&.]*){0,4}(?:\\s*\\([^)]{0,40}\\))*,\\s+(?:an?|the)\\s+(?:[a-z][\\w-]*\\s+){0,2}${BASED}`, 'g'))) add(match[1]);
  for (const match of text.matchAll(new RegExp(`\\b${n}\\b[^.]{0,80}\\b(?:headquartered|based) in ((?:[A-Z][A-Za-z.']+[ ,]*){1,4})`, 'g'))) add(match[1]);
  for (const match of text.matchAll(new RegExp(`\\b(?:[Tt]he|[Aa]n?)\\s+(${Object.keys(NATIONALITY).map(escape).join('|')})\\s+(?:[a-z][\\w-]*\\s+){0,3}${COMPANY_NOUN}\\b`, 'g'))) {
    found.push({ region: NATIONALITY[match[1]], state: null, said: match[0].replace(/^(the|an?)\s+/i, '') });
  }
  return found;
}

// ---- names ----

/**
 * Fuller names the story gives the company: "Pulse Seismic Inc. (TSX:PSD)" ->
 * ["Pulse Seismic"]. Only where the text shows it is a name: a legal ending,
 * brackets after it, or ordinary prose following ("Minuteman Security & Life
 * Safety has acquired").
 */
function fullerNames(text, name) {
  const pattern = new RegExp(`\\b${escape(name)}((?:\\s+(?:&|and|of)?\\s*[A-Z][\\w'&-]*){1,5})(\\.?,?\\s*\\(|\\s+(?:has|have|is|was|today|announced|said|will|provides|develops|operates)\\b|,?\\s+${LEGAL}\\b)`, 'g');
  const names = new Map();
  for (const match of text.matchAll(pattern)) {
    const words = match[1].trim().split(/\s+/).filter((word) => !new RegExp(`^${LEGAL}$`).test(word));
    if (words.some((word) => NOT_A_NAME.test(word) && !/^(and|of)$/i.test(word))) continue;
    const extra = words.filter((word) => !NEUTRAL_NAME.test(word) && word !== '&' && word.length > 1);
    if (!extra.length) continue;
    const full = `${name} ${words.join(' ')}`;
    const entry = names.get(full) || { full, extra, times: 0, legal: false };
    entry.times++;
    if (/\(|Inc|LLC|Ltd|Limited|Corp|PLC|plc/.test(match[2])) entry.legal = true;
    names.set(full, entry);
  }
  // "Baseten Inference Stack is ..." once could be a product: a legal form, brackets or a repeat makes it a name.
  return [...names.values()].filter((entry) => entry.legal || entry.times >= 2);
}

// ---- business ----

/** Topics a text names, leaving out the company's own name ("Insurance Insider", "Mee Industries"). */
const topicsOf = (text, name = '') => {
  const rest = name ? String(text).split(name).join(' ') : String(text);
  return TOPICS.filter(([, pattern]) => pattern.test(rest)).map(([topic]) => topic);
};

const topicCount = (text, topic, name) => {
  const pattern = TOPICS.find(([label]) => label === topic)[1];
  return (text.split(name).join(' ').match(new RegExp(pattern.source, 'gi')) || []).length;
};

/** Telling words of a text: not generic, not the company's own name. */
function tellingWords(text, name) {
  const own = squash(name);
  const words = new Set();
  for (const raw of String(text).toLowerCase().match(/[a-z][a-z-]{4,}/g) || []) {
    const word = raw.replace(/-+$/, '').replace(/(ies)$/, 'y').replace(/(?<!s)s$/, '');
    if (word.length < 5 || GENERIC.has(word) || GENERIC.has(`${word}s`) || GENERIC.has(raw) || own.includes(squash(word)) || squash(word).includes(own)) continue;
    if (US_STATES.includes(word) || CITY_STATE[word]) continue;
    words.add(word);
  }
  return words;
}

const hostOf = (url) => {
  try {
    return new URL(String(url).startsWith('http') ? url : `https://${url}`).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
};

/**
 * Compare the story with details found elsewhere.
 * @param {{ name: string, story: string, about: string, places?: string[], links?: string[] }} input
 *   about: what the details say the company does; places: where they say it is;
 *   links: its website and LinkedIn page
 * @returns {{ status: 'match' | 'mismatch' | 'review', agrees: string[], differs: string[], story: object, found: object }}
 */
function compareCompany({ name, story, about, places = [], links = [] }) {
  // Each copy of the story stays apart, so a headline doesn't run into a dateline.
  const text = plain(String(story || '').replace(/\s*\n\s*/g, ' | '));
  const details = plain(about);
  const agrees = [];
  const differs = [];

  const said = storyPlaces(text, name);
  const known = places.map((value) => ({ ...(placeOf(value) || {}), said: plain(value) })).filter((place) => place.region);
  const placeAgrees = said.some((a) => known.some((b) => sameCity(a, b)));
  const placeDiffers = !placeAgrees && said.length > 0 && known.length > 0 && said.every((a) => known.every((b) => differentPlace(a, b)));
  if (placeAgrees) agrees.push('place');
  if (placeDiffers) differs.push('place');

  const storyTopics = topicsOf(text, name);
  const foundTopics = topicsOf(details, name);
  const shared = storyTopics.filter((topic) => foundTopics.includes(topic));
  const foundWords = tellingWords(details, name);
  const sharedWords = [...tellingWords(text, name)].filter((word) => foundWords.has(word));
  // Said once, a topic can be in passing ("experience in manufacturing").
  const main = shared.filter((topic) => topicCount(text, topic, name) >= 2);
  const businessAgrees = main.length > 0 || sharedWords.length >= 2;
  if (businessAgrees) agrees.push('business');
  else if (storyTopics.length && foundTopics.length && !shared.length) differs.push('business');

  const hosts = links.map(hostOf).filter((host) => /\.[a-z]{2,}$/.test(host) && !/linkedin\.com$/.test(host)); // not "https://www.rogo"
  if (hosts.some((host) => new RegExp(`(^|[^a-z0-9.-])(www\\.)?${escape(host)}([^a-z0-9-]|$)`, 'i').test(text))) agrees.push('website');

  const fuller = fullerNames(text, name);
  const foundName = squash(`${details} ${links.join(' ')}`);
  const nameAgrees = fuller.some((entry) => entry.extra.some((word) => foundName.includes(squash(word))));
  if (nameAgrees) agrees.push('name');
  else if (fuller.length) differs.push('name');

  // Nothing to compare on one side: say so, rather than guess.
  let status = 'review';
  // Two companies in one line of work can share a name: with another place (or
  // another line of work in the same city) it takes the website or several
  // telling words to call it the same one.
  const sure = agrees.includes('website') || sharedWords.length >= 3;
  if (agrees.length && !differs.includes('name') && (!differs.length || sure)) status = 'match';
  else if (!agrees.length && (differs.includes('name') || (differs.includes('place') && differs.includes('business')))) status = 'mismatch';
  return {
    status,
    agrees,
    differs,
    story: { name: fuller[0]?.full || null, place: said[0]?.said || null, business: storyTopics.slice(0, 3) },
    found: { place: known[0]?.said || null, business: foundTopics.slice(0, 3) },
    shared: [...shared, ...sharedWords].slice(0, 8),
  };
}

/** What a careers board says about its company: the sentences of its job posts that name it. */
function aboutFromBoard(jobs, name) {
  const seen = new Set();
  let out = '';
  for (const job of (jobs || []).slice(0, 12)) {
    for (const sentence of plain(job.text).split(/(?<=[.!?])\s+/)) {
      if (!sentence.includes(name) || sentence.length < 30 || seen.has(sentence)) continue;
      // Benefits name healthcare and insurance at every company.
      if (/\b(benefits?|401\(?k|dental|salary|compensation|equal opportunity|accommodations?|applicants?)\b/i.test(sentence)) continue;
      seen.add(sentence);
      if (out.length + sentence.length > 2500) return out;
      out += `${sentence} `;
    }
  }
  return out.trim();
}

const profileText = (profile) => [profile?.linkedinIndustry, profile?.description, profile?.linkedinDescription].filter(Boolean).join('. ');

/** One plain sentence on why the details may be another company's. */
function reasonFor(name, result) {
  const { story, found, differs } = result;
  if (differs.includes('name') && story.name) return `The news is about ${story.name}. The details found are for a different company called ${name}.`;
  if (differs.includes('place') && story.place && found.place) return `The news says ${/^[A-Z][a-z]+ .*[a-z]+$/.test(story.place) && !story.place.includes(',') && NATIONALITY[story.place.split(' ')[0]] ? `${name} is an ${story.place}`.replace(/ an (?![AEIOU])/, ' a ') : `${name} is in ${story.place}`}, but the details found say ${found.place}.`;
  if (differs.includes('business')) return `What the news says ${name} does doesn't match the details found.`;
  return `The news doesn't say enough about ${name} to confirm the details found are for the same company.`;
}

/**
 * The verdict for a news lead, from its company profile and (funded companies)
 * its careers board, which is also found by name and can be a namesake's:
 *   skip     the careers board, or a lead that rests on its profile, is another company's
 *   profileWrong  save without the profile: only its details are another company's
 * @param {{ name: string, story: string, profile?: object | null, board?: { jobs: object[] } | null }} input
 * @returns {{ status: 'match' | 'mismatch' | 'review', skip: boolean, profileWrong: boolean, reason: string | null }}
 */
function checkCompany({ name, story, profile = null, board = null }) {
  const onBoard = board
    ? compareCompany({ name, story, about: aboutFromBoard(board.jobs, name), places: board.jobs.map((job) => job.location).filter(Boolean) })
    : null;
  const onProfile = profile
    ? compareCompany({ name, story, about: profileText(profile), places: [profile.headquarters].filter(Boolean), links: [profile.website, profile.linkedinUrl].filter(Boolean) })
    : null;
  const verdict = (status, result, extra = {}) => ({ status, skip: false, profileWrong: false, reason: status === 'match' || !result ? null : reasonFor(name, result), ...extra });

  if (onBoard?.status === 'mismatch') return verdict('mismatch', onBoard, { skip: true });
  if (onProfile?.status === 'mismatch') {
    if (!onBoard) return verdict('mismatch', onProfile, { skip: true });
    // The jobs are the right company's: only the looked-up details are not.
    return verdict(onBoard.status, onBoard, { profileWrong: true });
  }
  if (onProfile?.status === 'match') return verdict('match', onProfile);
  // Details too thin to compare, but the board is confirmed and nothing differs.
  if (onBoard?.status === 'match' && !onProfile?.differs.length) return verdict('match', onBoard);
  return verdict('review', onProfile?.differs.length ? onProfile : onBoard || onProfile || { story: {}, found: {}, differs: [] });
}

module.exports = { checkCompany, compareCompany, aboutFromBoard, storyPlaces, fullerNames, placeOf, topicsOf };
