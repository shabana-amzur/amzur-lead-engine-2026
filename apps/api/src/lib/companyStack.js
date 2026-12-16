// The technologies a lead's company uses, for its products or its internal
// tools, and the legacy systems among them (user, 2026-12-16: "Tech stack that
// company is using in their company for whatever purpose (for example for their
// products, for their internal tools) by knowing this we can pitch them legacy
// modernization", then a builtwith.com profile: "I want something like"). Shown
// on the lead page as a technology profile by category, each technology with its
// description, like BuiltWith, legacy systems first with the Amzur pitch.
//
// Gathered from what the lead already holds, so it costs nothing to show:
//   - its website (signals.websiteTech, lib/websiteTech.js): the homepage matched
//     against the open-source Wappalyzer fingerprints;
//   - Apollo's company profile (signals.apollo.company.techStack), looked up
//     within the 100 credits a week (lib/autoEnrichCompanies.js);
//   - its own job ads: every posting on its board (signals.boardStack, or
//     signals.openItRoles for job leads), the posting itself;
//   - the post / enquiry text itself.
// CommonJS so scripts and tests can use it.
const { techStack, quoteFor } = require('./jobBoard');
const { legacyIn, pitchOf } = require('./legacyTech');
const { describe } = require('./websiteTech');

// Display categories, in order, and the source categories (Wappalyzer's and
// Apollo's) each one takes.
const CATEGORIES = [
  ['Business systems', /^(erp|crm|customer relationship management|hr solutions|accounting|accounting and finance|business intelligence|e-?commerce|e-commerce platforms|lms|education management software|payment processors|payments|supply chain management|project management|dms|customer data platform|recruitment|recruitment & staffing|issue trackers|documentation|wikis)$/i],
  ['Programming languages & frameworks', /^(programming languages|web frameworks|javascript frameworks|mobile frameworks|frameworks and programming languages)$/i],
  ['Databases & data', /^(databases?|database managers|data engineering and streaming|data management platform|data warehousing|search engines|search appliances)$/i],
  ['Cloud, hosting & DevOps', /^(paas|iaas|hosting|hosting panels|cdn|content delivery networks|web servers|web and application servers|web server extensions|reverse proxies|load balancers|caching|containers|ci|operating systems|development|developer tools|deployment tools|cloud services|enterprise storage|network storage|application integration and middleware|web performance monitoring|rum|performance|feature management|domain name services)$/i],
  ['AI', /^(artificial intelligence|ai and machine learning platforms)$/i],
  ['Website & content', /^(cms|blogs|page builders|wordpress themes|wordpress plugins|drupal themes|shopify themes|shopify apps|javascript libraries|ui frameworks|font scripts|fonts|widgets|rich text editors|static site generator|ecommerce frontends|translation|accessibility|form builders|video players|online video platforms|maps|photo galleries|javascript graphics|css and javascript libraries|digital asset management|comment systems|editors|web presentation tools|design and publishing software|content management platform)$/i],
  ['Analytics & marketing', /^(analytics|analytics and tracking|tag managers|tag management|advertising|advertising networks|marketing automation|email|email marketing|email delivery|seo|search marketing|retargeting|a\/b testing|personali[sz]ation|surveys|surveys and user research|live chat|chats|reviews|customer reviews|segmentation|affiliate programs|referral marketing|cookie compliance|consent and privacy management|appointment scheduling|loyalty & rewards|user onboarding|social login)$/i],
  ['Security', /^(security|authentication|ssl\/tls certificate authorities|ssl certificates|browser fingerprinting|captcha)$/i],
];
const ORDER = [...CATEGORIES.map(([name]) => name), 'Other'];
const displayCategory = (sourceCategories) => {
  for (const category of sourceCategories) {
    const found = CATEGORIES.find(([, pattern]) => pattern.test(String(category).trim()));
    if (found) return found[0];
  }
  return 'Other';
};

// Categories for the technologies the job ads and posts name (lib/jobBoard.js TECH).
const NAME_CATEGORIES = [
  ['Business systems', /^(salesforce|servicenow|netsuite|suitescript|suitetalk|celigo|boomi|mulesoft)$/i],
  ['Databases & data', /^(sql|postgresql|mysql|mongodb|redis|kafka|snowflake|databricks|spark|airflow|dbt)$/i],
  ['Cloud, hosting & DevOps', /^(aws|azure|gcp|google cloud|kubernetes|docker|terraform|playwright|cypress|selenium)$/i],
  ['AI', /^(llms|rag|pytorch|tensorflow)$/i],
];
const nameCategory = (name) => (NAME_CATEGORIES.find(([, pattern]) => pattern.test(name)) || ['Programming languages & frameworks'])[0];

// Web page basics, not a technology anyone chose.
const NOT_A_STACK = /^(html5?|css3?|mobile friendly|viewport meta|less|sass|\/db|bing|google|hsts|http\/[23]|open graph|ajax|json|xml)$/i;
// One entry per cloud family: "AWS Lambda", "Amazon S3" are listed under AWS.
const FAMILIES = [
  ['Amazon Web Services', /^(aws|amazon)\b(?!.*\b(ses|associates|pay)\b)/i],
  ['Microsoft Azure', /^(microsoft )?azure\b/i],
  ['Google Cloud', /^(google cloud|gcp|google app engine|google bigquery|bigquery)\b/i],
];
const SHORT_NAMES = /^(aws|amazon aws|aws cloud|amazon web services|azure|microsoft azure|gcp|google cloud)$/i;
const familyOf = (name) => (FAMILIES.find(([, pattern]) => pattern.test(name)) || [null])[0];

// The lead's own text: what the post, enquiry or job ad says.
function sourceText(lead) {
  const s = lead.signals || {};
  const r = s.requirement || {};
  return [r.headline, r.summary, ...(r.sections || []).flatMap((section) => section.bullets || []), s.inbound?.message]
    .filter(Boolean)
    .join('\n');
}

// What a technology is used for, for its products or applications (user,
// 2026-12-16: "how they are using the technology I mean for which products or
// applications"). Only what a source says: the page it runs on (their public
// website, or an application the homepage links to, like a client portal), or
// the sentence of a job ad or the post that names it. Apollo lists names only.
const MAX_USES = 2;
const hostOf = (url) => {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return null;
  }
};
function websiteUse(usedOn) {
  const host = hostOf(usedOn.url);
  if (usedOn.page === 'app') return { text: `Their application at ${host}${usedOn.label ? ` (“${usedOn.label}” on their homepage)` : ''}`, url: usedOn.url, from: 'website' };
  return { text: `Their public website${host ? `, ${host}` : ''}`, url: usedOn.url, from: 'website' };
}
const jobUse = (found) => found && { text: `${found.title ? `Their “${found.title}” job ad` : 'Their job ad'}: “${found.quote}”`, url: found.url || null, from: 'job ads' };

/**
 * @returns {{
 *   categories: { name: string, technologies: { name: string, version: string | null, description: string | null, tags: string[], from: string[], includes: string[], usedFor: { text: string, url: string | null, from: string }[] }[] }[],
 *   legacy: { name: string, pitch: string, from: string[], where?: string }[],
 *   total: number, sources: string[],
 *   apollo: 'found' | 'not_found' | 'not_checked',
 *   website: { url: string | null, found: boolean } | null,
 *   noWebsite: boolean,
 *   board: { url: string, jobs: number | null } | null, jobAdsChecked: boolean }}
 */
function companyStack(lead) {
  const s = lead.signals || {};
  const items = new Map(); // key: lower-case name
  const add = ({ name: raw, version = null, description = null, tags = [], category, from, uses = [] }) => {
    if (!raw || NOT_A_STACK.test(raw)) return;
    const family = familyOf(raw);
    const name = family || raw;
    // A cloud family is listed under cloud, whatever product of it was found ("Azure Active Directory": security).
    if (family) category = 'Cloud, hosting & DevOps';
    const key = name.toLowerCase();
    const item = items.get(key) || { name, version: null, description: null, tags: [], category, from: [], includes: [], usedFor: [] };
    for (const use of uses) if (use && !item.usedFor.some((u) => u.text === use.text)) item.usedFor.push(use);
    // The family's own short name ("AWS", "Azure") is the family, not a product in it.
    if (family && !SHORT_NAMES.test(raw) && family.toLowerCase() !== raw.toLowerCase() && !item.includes.includes(raw)) item.includes.push(raw);
    if (version && !item.version) item.version = version;
    if (description && !item.description) item.description = description;
    for (const tag of tags) if (tag && !item.tags.includes(tag)) item.tags.push(tag);
    // A website or Apollo category is more precise than a guess from the name.
    if (from !== 'job ads' && from !== 'the post' && item.category !== category && category !== 'Other') item.category = category;
    if (!item.from.includes(from)) item.from.push(from);
    items.set(key, item);
  };
  const legacy = new Map();
  const addLegacy = (name, from, where, use = null) => {
    const item = legacy.get(name) || { name, pitch: pitchOf(name), from: [], usedFor: [] };
    if (!item.from.includes(from)) item.from.push(from);
    if (where && !item.where) item.where = where;
    if (use && !item.usedFor.some((u) => u.text === use.text)) item.usedFor.push(use);
    legacy.set(name, item);
  };

  // Their website.
  const site = s.websiteTech?.found ? s.websiteTech : null;
  for (const tech of site?.technologies || []) {
    // Scans before 2026-12-16 kept no page: the homepage.
    const uses = (tech.usedOn || [{ page: 'website', url: site.url }]).map(websiteUse);
    add({ name: tech.name, version: tech.version, description: tech.description, tags: tech.categories, category: displayCategory(tech.categories), from: 'website', uses });
    for (const name of legacyIn(tech.name)) addLegacy(name, 'website', 'their website', uses[0]);
    // X-AspNet-Version is sent only by the old .NET Framework; IIS before 8.5 runs on old Windows servers.
    if (/asp\.net/i.test(tech.name) && /^[1-4]\./.test(tech.version || '')) addLegacy('.NET Framework', 'website', `their website (ASP.NET ${tech.version})`);
    if (/^iis$/i.test(tech.name) && parseFloat(tech.version) < 8.5) addLegacy('Old Windows / SQL Server', 'website', `their website (IIS ${tech.version})`);
  }

  // Apollo's profile.
  const apolloTech = s.apollo?.company?.techStack || [];
  for (const tech of apolloTech) {
    add({ name: tech.name, description: describe(tech.name), tags: [tech.category], category: displayCategory([tech.category]), from: 'Apollo' });
    for (const name of legacyIn(tech.name)) addLegacy(name, 'Apollo');
  }

  // Their job ads: the whole board, each IT role, the posting itself.
  const roles = s.openItRoles || {};
  const board = s.boardStack?.found ? s.boardStack : {};
  const usedIn = { ...(roles.usedIn || {}), ...(board.usedIn || {}) };
  const jobAd = (name) => add({ name, description: describe(name), category: nameCategory(name), from: 'job ads', uses: [jobUse(usedIn[name])] });
  for (const name of [...(roles.companyStack || []), ...(board.companyStack || [])]) jobAd(name);
  for (const role of roles.roles || []) for (const name of role.stack || []) jobAd(name);
  for (const found of [...(roles.legacy || []), ...(board.legacy || [])]) {
    addLegacy(found.name, 'job ads', found.title ? `their "${found.title}" job ad` : null, found.quote ? jobUse(found) : null);
  }
  if (s.requirement?.kind === 'job') for (const name of s.requirement.stack || []) jobAd(name);

  // The post / enquiry / job ad text.
  const text = sourceText(lead);
  const textFrom = s.requirement?.kind === 'job' ? 'job ads' : 'the post';
  const textUse = (name) => {
    const quote = quoteFor(text, name);
    if (!quote) return null;
    return textFrom === 'job ads' ? jobUse({ title: s.requirement?.headline || null, url: s.tavilyUrl || null, quote }) : { text: `The post: “${quote}”`, url: s.tavilyUrl || null, from: 'the post' };
  };
  for (const name of techStack(text, Infinity)) add({ name, description: describe(name), category: nameCategory(name), from: textFrom, uses: [textUse(name)] });
  for (const name of legacyIn(text)) addLegacy(name, textFrom, textFrom === 'the post' ? 'the post' : null, textUse(name));

  // Products of a family already listed: "New Relic APM" under "New Relic".
  const keys = [...items.keys()];
  for (const key of keys) {
    const parentKey = keys.find((other) => other !== key && items.has(other) && key.startsWith(`${other} `));
    if (!parentKey) continue;
    const parent = items.get(parentKey);
    const child = items.get(key);
    if (!parent.includes.includes(child.name)) parent.includes.push(child.name);
    for (const f of child.from) if (!parent.from.includes(f)) parent.from.push(f);
    for (const use of child.usedFor) if (!parent.usedFor.some((u) => u.text === use.text)) parent.usedFor.push(use);
    items.delete(key);
  }

  // Job ads and the post say most about what it's for, then the website's
  // applications, then the public website. Apollo lists names only: those are
  // counted (usesUnknown) and said once on the page, not on every row.
  const rank = (use) => (use.from === 'website' ? (/^Their application/.test(use.text) ? 1 : 2) : 0);
  for (const item of [...items.values(), ...legacy.values()]) item.usedFor = item.usedFor.sort((a, b) => rank(a) - rank(b)).slice(0, MAX_USES);

  // A legacy system shows once, at the top, not again in its category.
  const legacyNames = new Set([...legacy.keys()]);
  const listed = [...items.values()].filter((item) => !legacyIn(item.name).some((name) => legacyNames.has(name)));
  const categories = ORDER.map((name) => ({
    name,
    technologies: listed
      .filter((item) => item.category === name)
      // Seen in more places first, then by name.
      .sort((a, b) => b.from.length - a.from.length || a.name.localeCompare(b.name))
      .map(({ category, ...item }) => item),
  })).filter((category) => category.technologies.length > 0);

  const sources = [];
  if (site) sources.push('their website');
  if (apolloTech.length) sources.push('Apollo company profile');
  if (listed.some((item) => item.from.includes('job ads')) || [...legacy.values()].some((item) => item.from.includes('job ads'))) sources.push('their job ads');
  if (listed.some((item) => item.from.includes('the post')) || [...legacy.values()].some((item) => item.from.includes('the post'))) sources.push('the post');

  return {
    categories,
    legacy: [...legacy.values()],
    total: listed.length,
    usesUnknown: listed.filter((item) => item.usedFor.length === 0).length,
    sources,
    apollo: s.apollo?.company ? 'found' : s.apolloAuto && !s.apolloAuto.found ? 'not_found' : 'not_checked',
    website: s.websiteTech ? { url: s.websiteTech.url || null, found: !!s.websiteTech.found } : null,
    // Looked for a website and none could be confirmed (lib/techStackLookups.js).
    noWebsite: !s.websiteTech && !s.company?.website && !s.apollo?.company?.website && s.websiteLookup?.found === false,
    board: board.url ? { url: board.url, jobs: board.jobs } : roles.boardUrl ? { url: roles.boardUrl, jobs: roles.totalRoles || null } : null,
    jobAdsChecked: !!(s.boardStack || roles.stackRule),
  };
}

module.exports = { companyStack, legacyIn, displayCategory };
