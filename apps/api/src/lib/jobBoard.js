// Open roles on a company's public Greenhouse / Lever / Ashby job board (free,
// no key). "3+ open IT roles" is the main Extended Teams trigger in the ICP
// sheet, and a strong staffing signal; funded companies are checked for 2+.
// CommonJS so scripts and tests can use it.
const axios = require('axios');
const { isItRole, hardwareRole } = require('./staffing');
const { NETSUITE_TITLE } = require('./netsuiteHiring');
const { salesforceRole, sapRole } = require('./linkedinFilters');
const { noAgencyNotice } = require('./agencyNotice');

const TIMEOUT_MS = 10000;
const cache = new Map(); // "kind:slug:text" -> Promise<jobs | null>

/** The board behind a job link: { kind: 'greenhouse' | 'lever' | 'ashby', slug } or null. */
function jobBoardOf(url) {
  const link = String(url || '');
  const greenhouse = link.match(/(?:job-boards|boards)(?:\.eu)?\.greenhouse\.io\/([^/?#]+)/i);
  if (greenhouse) return { kind: 'greenhouse', slug: greenhouse[1] };
  const lever = link.match(/jobs\.(?:eu\.)?lever\.co\/([^/?#]+)/i);
  if (lever) return { kind: 'lever', slug: lever[1] };
  const ashby = link.match(/jobs\.ashbyhq\.com\/([^/?#]+)/i);
  if (ashby) return { kind: 'ashby', slug: ashby[1] };
  return null;
}

/** A posting's id in its link (Greenhouse number, Lever / Ashby UUID), to find it on its board. */
function postingId(url) {
  return String(url || '').match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\b\d{6,}\b)/i)?.[1]?.toLowerCase() || null;
}

/** The public careers page for a board. */
function boardUrl(kind, slug) {
  return { greenhouse: `https://job-boards.greenhouse.io/${slug}`, lever: `https://jobs.lever.co/${slug}`, ashby: `https://jobs.ashbyhq.com/${slug}` }[kind];
}

const plain = (html) =>
  String(html || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Every open job on a board, or null when the board doesn't exist / can't be read.
 * @param {'greenhouse' | 'lever' | 'ashby'} kind
 * @param {string} slug
 * @param {{ withText?: boolean, timeout?: number }} [options] withText: include job descriptions (for skills).
 * @returns {Promise<{ title: string, location: string, text: string, url: string | null }[] | null>}
 */
function boardJobs(kind, slug, { withText = false, timeout = TIMEOUT_MS } = {}) {
  const key = `${kind}:${String(slug).toLowerCase()}:${withText ? 'text' : 'titles'}`;
  if (!cache.has(key)) {
    const request = (async () => {
      try {
        if (kind === 'greenhouse') {
          const { data } = await axios.get(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs${withText ? '?content=true' : ''}`, { timeout });
          if (!data || !Array.isArray(data.jobs)) return null;
          // The standard Greenhouse link, not the company's own careers-page URL.
          return data.jobs.map((job) => ({ title: job.title || '', location: job.location?.name || '', text: withText ? plain(plain(job.content)) : '', url: job.id ? `https://job-boards.greenhouse.io/${slug}/jobs/${job.id}` : null }));
        }
        if (kind === 'lever') {
          const { data } = await axios.get(`https://api.lever.co/v0/postings/${slug}?mode=json`, { timeout });
          if (!Array.isArray(data)) return null;
          return data.map((job) => ({
            title: job.text || '',
            location: job.categories?.location || '',
            text: withText ? [job.descriptionPlain, ...(job.lists || []).map((list) => plain(list.content)), job.additionalPlain].filter(Boolean).join(' ') : '',
            url: job.hostedUrl || null,
          }));
        }
        if (kind === 'ashby') {
          const { data } = await axios.get(`https://api.ashbyhq.com/posting-api/job-board/${slug}`, { timeout });
          if (!data || !Array.isArray(data.jobs)) return null;
          return data.jobs.map((job) => ({ title: job.title || '', location: job.location || '', text: withText ? job.descriptionPlain || plain(job.descriptionHtml) : '', url: job.jobUrl || null }));
        }
        return null;
      } catch {
        return null;
      }
    })();
    cache.set(key, request);
  }
  return cache.get(key);
}

/** Count IT roles among job titles (internships and non-IT roles don't count). */
function countItRoles(titles) {
  return (titles || []).filter((title) => isItRole(title)).length;
}

// Role titles kept on the lead as proof of the count (the careers page link
// shows the rest).
const MAX_ROLES_KEPT = 40;

// Technologies a role asks for, read from its description: the one-line tech
// stack shown for each of the company's other open IT roles on the lead page
// (user, 2026-12-07). Most-mentioned first. Case-sensitive where the word is
// also an ordinary English word (React, Go, Swift, Spring, Spark, Rust).
const TECH = [
  ['Python', /\bpython\b/gi],
  ['Java', /\bjava\b(?!\s*script)/gi],
  ['TypeScript', /\btypescript\b/gi],
  ['JavaScript', /\bjavascript\b/gi],
  ['Go', /\bGolang\b|\bGo\b(?=\s*(,|\/|\)| and | or ))/g],
  ['Rust', /\bRust\b/g],
  ['C++', /\bc\+\+/gi],
  ['C#', /\bc#/gi],
  ['.NET', /\.net\b/gi],
  ['Ruby on Rails', /\b(ruby|rails)\b/gi],
  ['PHP', /\bphp\b/gi],
  ['Scala', /\bscala\b/gi],
  ['Kotlin', /\bkotlin\b/gi],
  ['Swift', /\bSwift(UI)?\b/g],
  ['React', /\bReact(\.js|JS| Native)?\b(?! to\b)/g],
  ['Next.js', /\bnext\.?js\b/gi],
  ['Angular', /\bangular\b/gi],
  ['Vue', /\bvue(\.js)?\b/gi],
  // "Node.js" / "NodeJS", not "node" alone (Panthalassa's ocean "Node", 2026-12-08).
  ['Node.js', /\bnode\.?js\b/gi],
  ['Django', /\bdjango\b/gi],
  ['FastAPI', /\bfastapi\b/gi],
  ['Spring', /\bSpring( Boot)?\b/g],
  ['GraphQL', /\bgraphql\b/gi],
  ['AWS', /\b(aws|amazon web services)\b/gi],
  ['Azure', /\bazure\b/gi],
  ['GCP', /\b(gcp|google cloud)\b/gi],
  ['Kubernetes', /\b(kubernetes|k8s)\b/gi],
  ['Docker', /\bdocker\b/gi],
  ['Terraform', /\bterraform\b/gi],
  ['PostgreSQL', /\b(postgres(ql)?)\b/gi],
  ['MySQL', /\bmysql\b/gi],
  ['MongoDB', /\bmongo(db)?\b/gi],
  ['Redis', /\bredis\b/gi],
  ['Kafka', /\bkafka\b/gi],
  ['Snowflake', /\bsnowflake\b/gi],
  ['Databricks', /\bdatabricks\b/gi],
  ['Spark', /\b(Spark|PySpark)\b(?! Capital)/g],
  ['Airflow', /\bairflow\b/gi],
  ['dbt', /\bdbt\b/gi],
  ['SQL', /\bSQL\b/g],
  ['LLMs', /\b(llms?|large language models?|genai|generative ai)\b/gi],
  ['RAG', /\b(RAG|retrieval[- ]augmented)\b/g],
  ['PyTorch', /\bpytorch\b/gi],
  ['TensorFlow', /\btensorflow\b/gi],
  ['Salesforce', /\bsalesforce\b/gi],
  ['ServiceNow', /\bservicenow\b/gi],
  // NetSuite and integration platforms (2026-12-07).
  ['SuiteScript', /\bsuite ?scripts?\b/gi],
  ['SuiteTalk', /\bsuite ?talk\b/gi],
  ['Celigo', /\bceligo\b/gi],
  ['Boomi', /\bboomi\b/gi],
  ['MuleSoft', /\bmule ?soft\b/gi],
  ['Playwright', /\bplaywright\b/gi],
  ['Cypress', /\bcypress\b/gi],
  ['Selenium', /\bselenium\b/gi],
];
const MAX_STACK = 6;

/** The technologies a job description asks for, most-mentioned first (at most 6 by default). */
function techStack(text, max = MAX_STACK) {
  const value = String(text || '');
  return TECH.map(([name, pattern], order) => ({ name, order, count: (value.match(pattern) || []).length }))
    .filter((tech) => tech.count > 0)
    .sort((a, b) => b.count - a.count || a.order - b.order)
    .slice(0, max)
    .map((tech) => tech.name);
}

/**
 * The postings on a board counted as IT roles: IT titles, not hardware work,
 * and (unless asked) not Salesforce or SAP roles, which Amzur doesn't do.
 * @param {{ title: string, text?: string }[]} jobs
 */
function itBoardJobs(jobs, { includeSalesforceSap = false } = {}) {
  const it = (jobs || []).filter((job) => isItRole(job.title) && !hardwareRole(job.title, job.text));
  return includeSalesforceSap ? it : it.filter((job) => !salesforceRole(job.title) && !sapRole(job.title));
}

// Distinct roles (proposed 2026-12-08, not yet used for counting): the same
// job advertised in several cities is one role. A title's trailing or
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

/**
 * Open IT roles on the company's board, with the titles and the careers page
 * so the count can be checked.
 * @param {string} url A Greenhouse / Lever / Ashby job link.
 * @returns {Promise<{ itRoles: number, salesforceRoles: number, sapRoles: number, totalRoles: number, roles: { title: string, location: string | null, url: string | null, stack: string[] }[], boardUrl: string, board: string } | null>}
 *   null when it isn't a job board link or the board can't be read.
 */
async function openItRoles(url) {
  const board = jobBoardOf(url);
  if (!board) return null;
  // With descriptions, for each role's tech stack; titles only if the full board can't be read.
  const jobs = (await boardJobs(board.kind, board.slug, { withText: true })) || (await boardJobs(board.kind, board.slug));
  if (!jobs) return null;
  const itAll = itBoardJobs(jobs, { includeSalesforceSap: true });
  // Technologies named in (nearly) every posting on the board come from the
  // company's shared blurb, not the role ("backed by Spark Capital" on all of
  // Eve's postings), so they are left out of each role's stack.
  const stacks = jobs.map((job) => techStack(job.text, Infinity));
  const minShared = Math.max(4, Math.ceil(jobs.length * 0.8));
  const shared = new Set(
    jobs.length >= 4 ? [...new Set(stacks.flat())].filter((tech) => stacks.filter((stack) => stack.includes(tech)).length >= minShared) : []
  );
  const stackOf = (job) => techStack(job.text, Infinity).filter((tech) => !shared.has(tech)).slice(0, MAX_STACK);
  // Salesforce and SAP roles aren't counted: Amzur doesn't do either. Judged on
  // the title; other IT roles that integrate with them stay (user, 2026-12-07).
  const it = itBoardJobs(jobs);
  const sap = itAll.filter((job) => sapRole(job.title) && !salesforceRole(job.title));
  // NetSuite roles among all jobs (a "NetSuite Financial Analyst" isn't counted as IT).
  const netsuite = jobs.filter((job) => NETSUITE_TITLE.test(job.title || ''));
  // The posting itself, when it's on the board: does it refuse outside staffing firms?
  const id = postingId(url);
  const posting = id ? jobs.find((job) => postingId(job.url) === id) : null;
  return {
    itRoles: it.length,
    salesforceRoles: itAll.length - it.length - sap.length,
    sapRoles: sap.length,
    salesforceRule: 'title',
    sapRule: 'title',
    // Security, office network, hardware test and power engineers left out, then
    // control systems, embedded / firmware, and hardware-context Systems / Test
    // Engineers (judged on the job text), then controls software, robotics,
    // security leadership, CRM marketing and Salesforce product roles, firmware QA (2026-12-08).
    engineeringRule: 'agency',
    netsuiteRoles: netsuite.length,
    netsuiteTitles: netsuite.slice(0, MAX_ROLES_KEPT).map((job) => job.title.trim()),
    totalRoles: jobs.length,
    roles: it.slice(0, MAX_ROLES_KEPT).map((job) => ({ title: job.title.trim(), location: job.location || null, url: job.url || null, stack: stackOf(job) })),
    boardUrl: boardUrl(board.kind, board.slug),
    board: board.kind,
    // The posting's own refusal of outside staffing / recruiting firms (lib/agencyNotice.js), or null.
    agencyNotice: posting ? noAgencyNotice(posting.text) : null,
  };
}

/** Board slugs to try for a company name: "Q-CTRL" -> ['qctrl', 'q-ctrl']. */
function slugsFor(name) {
  const base = String(name || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\b(inc|llc|ltd|limited|corp|corporation|co|gmbh|plc)\b\.?/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim();
  if (!base) return [];
  const words = base.split(/[\s-]+/).filter(Boolean);
  // Only full-name slugs: a first-word guess ("nova") too often finds another company.
  return [...new Set([words.join(''), words.join('-')])].filter((slug) => slug.length >= 3);
}

/**
 * The company's careers board, found by name (free). Tries Greenhouse, Lever
 * and Ashby with full-name slugs; the board with the most jobs wins.
 * @param {string} name
 * @returns {Promise<{ kind: string, slug: string, url: string, jobs: { title: string, location: string, text: string }[] } | null>}
 */
async function findCareersBoard(name) {
  const tries = slugsFor(name).flatMap((slug) => ['greenhouse', 'lever', 'ashby'].map((kind) => ({ kind, slug })));
  const found = await Promise.all(tries.map(async ({ kind, slug }) => ({ kind, slug, jobs: await boardJobs(kind, slug, { withText: true, timeout: 7000 }) })));
  // The board must be this company's: its job descriptions name the company
  // (a "genesis" board can belong to another Genesis).
  const key = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const nameKey = key(name);
  const isTheirs = (jobs) => !jobs.some((job) => job.text) || jobs.some((job) => key(job.text).includes(nameKey));
  const best = found
    .filter((board) => board.jobs && board.jobs.length && isTheirs(board.jobs))
    .sort((a, b) => b.jobs.length - a.jobs.length)[0];
  return best ? { kind: best.kind, slug: best.slug, url: boardUrl(best.kind, best.slug), jobs: best.jobs } : null;
}

/**
 * One Ashby posting, read from the company's public board (Ashby has no
 * per-job API). Forward Deployed Engineer roles are mostly on Ashby boards.
 * @param {string} url An Ashby job link (jobs.ashbyhq.com/<board>/<job id>).
 * @returns {Promise<object | null | undefined>} the posting; null when the board
 *   was read and the job isn't on it (closed); undefined when it isn't an Ashby
 *   job link or the board can't be read (unknown).
 */
async function ashbyPosting(url, { timeout = TIMEOUT_MS } = {}) {
  const match = String(url || '').match(/jobs\.ashbyhq\.com\/([^/?#]+)\/([0-9a-f-]{36})/i);
  if (!match) return undefined;
  const key = `ashby-postings:${match[1].toLowerCase()}`;
  if (!cache.has(key)) {
    cache.set(
      key,
      axios
        .get(`https://api.ashbyhq.com/posting-api/job-board/${match[1]}`, { timeout })
        .then(({ data }) => (data && Array.isArray(data.jobs) ? data.jobs : undefined))
        .catch(() => undefined)
    );
  }
  const jobs = await cache.get(key);
  if (!jobs) return undefined;
  return jobs.find((job) => String(job.id).toLowerCase() === match[2].toLowerCase()) || null;
}

module.exports = { openItRoles, itBoardJobs, roleKey, distinctRoles, countItRoles, jobBoardOf, boardJobs, boardUrl, slugsFor, findCareersBoard, ashbyPosting, techStack };
