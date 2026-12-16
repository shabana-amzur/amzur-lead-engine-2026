// Open roles on a company's public Greenhouse / Lever / Ashby job board (free,
// no key). "3+ open IT roles" is the main Extended Teams trigger in the ICP
// sheet, and a strong staffing signal; funded companies are checked for 2+.
// CommonJS so scripts and tests can use it.
const axios = require('axios');
const { isItRole, hardwareRole, contractPosting } = require('./staffing');
const { NETSUITE_TITLE } = require('./netsuiteHiring');
const { salesforceRole, sapRole } = require('./linkedinFilters');
const { noAgencyNotice } = require('./agencyNotice');
const { clearanceRequirement } = require('./clearance');
const { roleKey, distinctRoles } = require('./distinctRoles');
const { boardHiringSignals } = require('./hiringSignals');
const { classifyHiring } = require('./hiringType');
const { INDIA_PLACE } = require('./indiaPlaces');
const { legacyIn, LEGACY } = require('./legacyTech');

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
 * @returns {Promise<{ title: string, location: string, text: string, url: string | null, postedAt: string | null, requisition: string | null }[] | null>}
 *   postedAt: when the posting went up (for long-open roles); requisition: Greenhouse's
 *   requisition id (two postings with one id are one vacancy), else null.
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
          return data.jobs.map((job) => ({
            title: job.title || '',
            location: job.location?.name || '',
            text: withText ? plain(plain(job.content)) : '',
            url: job.id ? `https://job-boards.greenhouse.io/${slug}/jobs/${job.id}` : null,
            postedAt: job.first_published || job.updated_at || null,
            requisition: job.requisition_id || job.internal_job_id ? String(job.requisition_id || job.internal_job_id) : null,
          }));
        }
        if (kind === 'lever') {
          const { data } = await axios.get(`https://api.lever.co/v0/postings/${slug}?mode=json`, { timeout });
          if (!Array.isArray(data)) return null;
          return data.map((job) => ({
            title: job.text || '',
            location: job.categories?.location || '',
            text: withText ? [job.descriptionPlain, ...(job.lists || []).map((list) => plain(list.content)), job.additionalPlain].filter(Boolean).join(' ') : '',
            url: job.hostedUrl || null,
            postedAt: typeof job.createdAt === 'number' ? new Date(job.createdAt).toISOString() : null,
            requisition: null,
          }));
        }
        if (kind === 'ashby') {
          const { data } = await axios.get(`https://api.ashbyhq.com/posting-api/job-board/${slug}`, { timeout });
          if (!data || !Array.isArray(data.jobs)) return null;
          return data.jobs.map((job) => ({
            title: job.title || '',
            location: job.location || '',
            text: withText ? job.descriptionPlain || plain(job.descriptionHtml) : '',
            url: job.jobUrl || null,
            postedAt: job.publishedAt || null,
            requisition: null,
          }));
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

/**
 * Drop a board's kept copy, so the next read is fresh. The copies live as long
 * as the server process, which can serve more than one day's scan.
 */
function forgetBoard(kind, slug) {
  for (const part of ['text', 'titles']) cache.delete(`${kind}:${String(slug).toLowerCase()}:${part}`);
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

const MAX_COMPANY_STACK = 15;
const MAX_QUOTE = 240;

/** The pattern a technology or legacy system is found by (TECH or LEGACY), not global. */
function patternOf(name) {
  const found = TECH.find(([tech]) => tech === name) || LEGACY.find(([legacy]) => legacy === name);
  return found ? new RegExp(found[1].source, found[1].flags.replace('g', '')) : null;
}

/**
 * The sentence of a text that names a technology, which usually says what it is
 * used for ("Build our payments platform in React"), clipped around the name.
 * null when no sentence names it.
 */
function quoteFor(text, name) {
  const pattern = patternOf(name);
  if (!pattern || !text) return null;
  const sentences = String(text)
    .replace(/<[^>]+>/g, ' ')
    .split(/(?<=[.!?])\s+|\n+|\s+[•·▪]\s+/)
    .map((sentence) => sentence.replace(/^[\s\-*•·▪]+/, '').replace(/\s+/g, ' ').trim())
    .filter((sentence) => sentence.length >= 12);
  const sentence = sentences.find((candidate) => pattern.test(candidate));
  if (!sentence) return null;
  if (sentence.length <= MAX_QUOTE) return sentence;
  const at = Math.max(0, sentence.search(pattern) - 80);
  const clipped = sentence.slice(at, at + MAX_QUOTE).replace(/^\S*\s/, '').replace(/\s\S*$/, '');
  return `${at > 0 ? '…' : ''}${clipped}…`;
}

/** The first posting that names it, with the sentence: what the technology is used for. */
function usedInJobs(jobs, name) {
  for (const job of jobs || []) {
    const quote = quoteFor(job.text, name);
    if (quote) return { title: job.title || null, url: job.url || null, quote };
  }
  return null;
}

/** The board's stack and legacy systems, from every posting's text, each with the job ad that names it. */
function boardStack(jobs) {
  const text = (jobs || []).map((job) => job.text || '').join('\n');
  const legacy = [];
  for (const job of jobs || []) {
    for (const name of legacyIn(job.text)) {
      if (!legacy.some((found) => found.name === name)) legacy.push({ name, title: job.title || null, url: job.url || null, quote: quoteFor(job.text, name) });
    }
  }
  const companyStack = techStack(text, MAX_COMPANY_STACK);
  // What each technology is used for, in the words of the ad that names it (2026-12-16).
  const usedIn = {};
  for (const name of companyStack) {
    const found = usedInJobs(jobs, name);
    if (found) usedIn[name] = found;
  }
  return { companyStack, legacy, usedIn, stackRule: BOARD_STACK_RULE };
}
// 2: each technology keeps the job ad and sentence that name it (signals.*.usedIn).
const BOARD_STACK_RULE = 'board-v2';

/**
 * The postings on a board counted as IT roles: IT titles, not hardware work,
 * and (unless asked) not Salesforce or SAP roles, which Amzur doesn't do.
 * @param {{ title: string, text?: string }[]} jobs
 */
function itBoardJobs(jobs, { includeSalesforceSap = false } = {}) {
  const it = (jobs || []).filter((job) => isItRole(job.title) && !hardwareRole(job.title, job.text));
  return includeSalesforceSap ? it : it.filter((job) => !salesforceRole(job.title) && !sapRole(job.title));
}

/**
 * Open IT roles on the company's board, with the titles and the careers page
 * so the count can be checked.
 * @param {string} url A Greenhouse / Lever / Ashby job link.
 * @returns {Promise<{ itRoles: number, itPostings: number, itLocations: number, estimatedPositions: number, sameRole: { title: string, positions: number } | null, urgentRoles: number, longOpenRoles: number, countRule: string, salesforceRoles: number, sapRoles: number, totalRoles: number, roles: { title: string, location: string | null, postings: number, url: string | null, stack: string[] }[], boardUrl: string, board: string } | null>}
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
  // Counted once per distinct title (lib/distinctRoles.js): the same role
  // advertised in five cities is one role (user, 2026-12-08). Postings and
  // locations are kept alongside.
  const distinct = distinctRoles(it);
  const firstJob = new Map(it.map((job) => [roleKey(job.title, job.location), job]).reverse());
  // Positions per role, urgent wording and long-open roles (lib/hiringSignals.js, 2026-12-13).
  const postingsOf = new Map();
  for (const job of it) {
    const key = roleKey(job.title, job.location);
    if (!postingsOf.has(key)) postingsOf.set(key, []);
    postingsOf.get(key).push(job);
  }
  const hiring = boardHiringSignals(distinct.map((role) => ({ title: role.title, postings: postingsOf.get(role.key) || [] })));
  // Outside help (2026-12-13): distinct IT roles on contract, or whose posting
  // uses staffing-vendor wording (lib/hiringType.js). Without either, every IT
  // role is a direct hire and the company is no Extended Team opportunity.
  let contractRoles = 0;
  let vendorRoles = 0;
  let outsideHelp = null;
  for (const role of distinct) {
    const postings = postingsOf.get(role.key) || [];
    // A contract role the company employs itself (benefits, "employee of": Direct
    // Contract) isn't outside help: Sony's benefit-paying contracts were marked
    // Not relevant by the team ("they will not hire through a vendor like Amzur").
    const contracts = postings.filter((job) => contractPosting({ title: job.title, text: job.text }));
    if (contracts.some((job) => classifyHiring({ title: job.title, text: job.text, contract: true }).type !== 'direct_contract')) contractRoles++;
    const vendor = postings.map((job) => classifyHiring({ title: job.title, text: job.text, contract: true })).find((h) => h.vendorSignals.length);
    if (vendor) {
      vendorRoles++;
      outsideHelp = outsideHelp || vendor.vendorSignals[0];
    }
  }
  const distinctNetsuite = distinctRoles(netsuite);
  // IT roles open in India (lib/hiringSignals.js indiaHiring). Salesforce and SAP
  // roles count here: they are part of an India IT team all the same.
  const india = distinctRoles(itAll.filter((job) => INDIA_PLACE.test(job.location || '')));
  const salesforceJobs = itAll.filter((job) => !it.includes(job) && !sap.includes(job));
  const itLocations = new Set(it.map((job) => String(job.location || '').trim().toLowerCase()).filter(Boolean));
  return {
    itRoles: distinct.length,
    itPostings: it.length,
    itLocations: itLocations.size,
    countRule: 'distinct-title',
    // Distinct titles and estimated positions are counted separately (2026-12-13):
    // "3 distinct IT roles · 12 positions". sameRole: the role with the most positions (2+).
    estimatedPositions: hiring.estimatedPositions,
    sameRole: hiring.sameRole,
    urgentRoles: hiring.urgentRoles,
    urgentWording: hiring.urgentWording,
    longOpenRoles: hiring.longOpenRoles,
    longOpenDays: hiring.longOpenDays,
    contractRoles,
    vendorRoles,
    outsideHelp,
    signalsRule: 'positions-v3',
    indiaItRoles: india.length,
    indiaTitles: india.slice(0, 5).map((role) => role.title),
    salesforceRoles: distinctRoles(salesforceJobs).length,
    sapRoles: distinctRoles(sap).length,
    salesforceRule: 'title',
    sapRule: 'title',
    // Security, office network, hardware test and power engineers left out, then
    // control systems, embedded / firmware, and hardware-context Systems / Test
    // Engineers (judged on the job text), then controls software, robotics,
    // security leadership, CRM marketing and Salesforce product roles, firmware QA,
    // then product specialists, customer / partner success and e-learning, then
    // developer relations, security leads, chip validation and auditors (2026-12-08).
    engineeringRule: 'funded-review',
    netsuiteRoles: distinctNetsuite.length,
    netsuitePostings: netsuite.length,
    netsuiteTitles: distinctNetsuite.slice(0, MAX_ROLES_KEPT).map((role) => role.title),
    totalRoles: jobs.length,
    // The company's stack from every posting on the board, IT or not (a finance
    // job naming QuickBooks, an ops job naming AS/400), most-mentioned first, and
    // the legacy systems with the first job that names each (lead page Tech stack
    // box, lib/companyStack.js, 2026-12-16).
    ...boardStack(jobs),
    roles: distinct.slice(0, MAX_ROLES_KEPT).map((role, index) => {
      const job = firstJob.get(role.key);
      const signals = hiring.roles[index];
      return {
        title: role.title,
        location: role.locations.join('; ') || null,
        postings: role.postings,
        url: role.urls[0] || null,
        stack: stackOf(job),
        positions: signals.positions,
        daysOpen: signals.daysOpen,
        ...(signals.urgent ? { urgent: signals.urgent } : {}),
      };
    }),
    boardUrl: boardUrl(board.kind, board.slug),
    board: board.kind,
    // The posting's own refusal of outside staffing / recruiting firms (lib/agencyNotice.js), or null.
    agencyNotice: posting ? noAgencyNotice(posting.text) : null,
    // The posting's own security-clearance requirement (lib/clearance.js), or null.
    clearance: posting ? clearanceRequirement(posting.text) : null,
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

module.exports = { BOARD_STACK_RULE, quoteFor, boardStack, openItRoles, itBoardJobs, roleKey, distinctRoles, countItRoles, jobBoardOf, boardJobs, forgetBoard, boardUrl, slugsFor, findCareersBoard, ashbyPosting, techStack };
