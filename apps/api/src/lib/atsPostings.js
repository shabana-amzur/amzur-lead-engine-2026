// Job postings on applicant-tracking sites other than Greenhouse, Lever and
// Ashby (user, 2026-12-09: "Use google search and other searches as well to
// fetch the IT Staffing leads"). Google (Serper) finds Salesforce / ServiceNow
// roles on these sites; this module reads each posting's employer, title,
// posting date, location, type and description, free:
//   Workday          {tenant}.wdN.myworkdayjobs.com: its public "cxs" JSON API
//   SmartRecruiters  jobs.smartrecruiters.com: api.smartrecruiters.com postings API
//   Workable         apply.workable.com: its public v2 job and v1 account APIs
//   Breezy, JazzHR (applytojob.com), Jobvite, iCIMS, and Workable's own job
//                    site (jobs.workable.com, 2026-12-14): the JobPosting data
//                    (schema.org JSON-LD) embedded in the job page
//   Rippling         ats.rippling.com: api.rippling.com public job board API
//   Oracle Recruiting Cloud  {host}.fa.{region}.oraclecloud.com Candidate
//                    Experience: its public recruitingCEJobRequisitionDetails
//                    REST API (no login); the employer from the site's name
// Rippling and Oracle added 2026-12-11 (user approved adding them; tested on
// AgentSync and Safaricom postings). BambooHR left out: Google lists almost no
// company BambooHR job pages, so there was nothing to find or test.
// Tested 2026-12-09 on live postings (MVW Services, ProMedia Group, Shepard
// Exposition Services, Gaggle Net, Yoga Alliance). CommonJS so scripts and
// tests can use it.
const axios = require('axios');

const TIMEOUT_MS = 10000;
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36' };

const WORKDAY = /^https?:\/\/([^./]+)\.(wd\d+)\.myworkdayjobs\.com\/(?:[a-z]{2}-[A-Z]{2}\/)?([^/?#]+)\/(job\/(?:[^?#]+?))(?:\/apply(?:\/[^?#]*)?)?\/?(?:[?#]|$)/i;
const SMARTRECRUITERS = /^https?:\/\/jobs\.smartrecruiters\.com\/([^/?#]+)\/(\d+)/i;
const WORKABLE = /^https?:\/\/apply\.workable\.com\/([^/?#]+)\/j\/([A-Z0-9]+)/i;
const RIPPLING = /^https?:\/\/ats\.rippling\.com\/(?:[a-z]{2}-[A-Z]{2}\/)?([^/?#]+)\/jobs\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;
const ORACLE = /^https?:\/\/([a-z0-9-]+\.fa(?:\.[a-z0-9-]+)?\.oraclecloud\.com)\/hcmUI\/CandidateExperience\/[a-z-]+\/sites\/([^/?#]+)\/(?:[^?#]*\/)?job\/(\d+)/i;
const JSON_LD_SITES = /^https?:\/\/([^/]+\.)?(breezy\.hr|applytojob\.com|jobs\.jobvite\.com|icims\.com|jobs\.workable\.com)\//i;

/** The applicant-tracking sites this module reads, by host. */
const ATS_HOST = /(^|\.)(myworkdayjobs\.com|jobs\.smartrecruiters\.com|apply\.workable\.com|breezy\.hr|applytojob\.com|jobs\.jobvite\.com|icims\.com|jobs\.workable\.com|ats\.rippling\.com|fa(\.[a-z0-9-]+)?\.oraclecloud\.com)$/i;

/** True when the URL is a job posting on one of these sites. */
function isAtsUrl(url) {
  const link = String(url || '');
  return WORKDAY.test(link) || SMARTRECRUITERS.test(link) || WORKABLE.test(link) || RIPPLING.test(link) || ORACLE.test(link) || JSON_LD_SITES.test(link);
}

const stripHtml = (html) =>
  String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

const place = (...parts) => parts.map((part) => String(part || '').trim()).filter(Boolean).join(', ') || null;

// "pl" -> "Poland", "US" -> "United States": the region check reads country
// names, not codes. Only for a value known to be a country ("CA" could be California).
const COUNTRY_NAMES = new Intl.DisplayNames(['en'], { type: 'region' });
function countryName(country) {
  const value = String(country || '').trim();
  if (!/^[a-z]{2}$/i.test(value)) return value;
  if (/^us$/i.test(value)) return 'United States';
  try {
    return COUNTRY_NAMES.of(value.toUpperCase()) || value;
  } catch {
    return value;
  }
}

// Workday answers 429 when asked several times in a row: wait and try again.
async function withRetry(call, tries = 3) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await call();
    } catch (error) {
      const status = error.response && error.response.status;
      if (status !== 429 || attempt >= tries) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
    }
  }
}

// Each Workday company's job site name ("HuronCareers", "External"), by
// "tenant.pod", learnt from real links or found by trying the usual names.
const workdaySites = new Map();
const NOT_A_SITE = /^(job|jobs|apply|applymanually|details|login|search|\.\.\.|[a-z]{2}-[a-z]{2})$/i;
const usualSiteNames = (tenant) => {
  const cap = tenant[0].toUpperCase() + tenant.slice(1);
  return [cap + 'Careers', 'External', cap, 'Careers', cap + '_Careers', tenant, 'External_Career_Site', tenant + '_careers'];
};

function workdayJobs(tenant, pod, site, searchText, limit = 20) {
  return withRetry(() =>
    axios.post(
      `https://${tenant}.${pod}.myworkdayjobs.com/wday/cxs/${tenant}/${site}/jobs`,
      { appliedFacets: {}, limit, offset: 0, searchText },
      { timeout: TIMEOUT_MS, headers: { ...HEADERS, Accept: 'application/json', 'Content-Type': 'application/json' } }
    )
  ).then((response) => response.data);
}

async function workdaySite(tenant, pod, shown) {
  const key = `${tenant}.${pod}`.toLowerCase();
  if (shown && !NOT_A_SITE.test(shown)) return shown;
  if (workdaySites.has(key)) return workdaySites.get(key);
  let found = null;
  for (const site of usualSiteNames(tenant)) {
    try {
      await workdayJobs(tenant, pod, site, '', 1);
      found = site;
      break;
    } catch {
      // not this name
    }
  }
  workdaySites.set(key, found);
  return found;
}

// Workday names the employing entity with its internal code first ("UM01
// University of Maryland College Park (UMCP)", "611 salesforce.com India
// Private Limited"): the name without it.
function workdayCompany(name) {
  const value = String(name || '').trim();
  return value.replace(/^(\d{3,}|[A-Z]{1,4}\d{2,})\s+(?=\S)/, '') || null;
}

async function fromWorkday(url) {
  const [, tenant, pod, site, path] = url.match(WORKDAY);
  workdaySites.set(`${tenant}.${pod}`.toLowerCase(), site);
  const { data } = await withRetry(() =>
    axios.get(`https://${tenant}.${pod}.myworkdayjobs.com/wday/cxs/${tenant}/${site}/${path}`, {
      timeout: TIMEOUT_MS,
      headers: { ...HEADERS, Accept: 'application/json' },
    })
  );
  const job = (data && data.jobPostingInfo) || {};
  return {
    from: 'Workday job posting',
    company: workdayCompany(data.hiringOrganization && data.hiringOrganization.name),
    title: job.title || null,
    postedAt: job.startDate || null,
    location: place(job.location, job.country && job.country.descriptor),
    employmentType: job.timeType || null,
    descriptionHtml: job.jobDescription || '',
  };
}

async function fromSmartRecruiters(url) {
  const [, company, id] = url.match(SMARTRECRUITERS);
  const { data } = await axios.get(`https://api.smartrecruiters.com/v1/companies/${company}/postings/${id}`, { timeout: TIMEOUT_MS, headers: HEADERS });
  const sections = (data.jobAd && data.jobAd.sections) || {};
  const location = data.location || {};
  return {
    from: 'SmartRecruiters job posting',
    company: (data.company && data.company.name && data.company.name.trim()) || null,
    title: data.name || null,
    postedAt: data.releasedDate || null,
    location: place(location.city, location.region, countryName(location.country)),
    employmentType: (data.typeOfEmployment && data.typeOfEmployment.label) || null,
    descriptionHtml: ['companyDescription', 'jobDescription', 'qualifications', 'additionalInformation']
      .map((key) => sections[key] && `<h3>${sections[key].title || ''}</h3>${sections[key].text || ''}`)
      .filter(Boolean)
      .join('\n'),
  };
}

async function fromWorkable(url) {
  const [, account, shortcode] = url.match(WORKABLE);
  const [{ data: job }, account_] = await Promise.all([
    axios.get(`https://apply.workable.com/api/v2/accounts/${account}/jobs/${shortcode}`, { timeout: TIMEOUT_MS, headers: HEADERS }),
    axios.get(`https://apply.workable.com/api/v1/accounts/${account}`, { timeout: TIMEOUT_MS, headers: HEADERS }).catch(() => ({ data: null })),
  ]);
  const location = job.location || {};
  return {
    from: 'Workable job posting',
    company: (account_.data && account_.data.name) || null,
    title: job.title || null,
    postedAt: job.published || null,
    location: place(location.city, location.region, countryName(location.country)),
    employmentType: job.type ? String(job.type).replace(/_/g, '-') : null,
    descriptionHtml: [job.description, job.requirements, job.benefits].filter(Boolean).join('\n'),
  };
}

const ripplingApi = (board, id) => `https://api.rippling.com/platform/api/ats/v1/board/${board}/jobs${id ? `/${id}` : ''}`;

async function fromRippling(url) {
  const [, board, id] = url.match(RIPPLING);
  const { data } = await axios.get(ripplingApi(board, id), { timeout: TIMEOUT_MS, headers: HEADERS });
  const description = data.description || {};
  return {
    from: 'Rippling job posting',
    company: data.companyName || (data.board && data.board.companyName) || null,
    title: data.name || null,
    postedAt: data.createdOn || null,
    location: [].concat(data.workLocations || []).join('; ') || null,
    employmentType: (data.employmentType && (data.employmentType.id || data.employmentType.label)) || null,
    descriptionHtml: [description.company, description.role].filter(Boolean).join('\n'),
  };
}

const oracleApi = (host, site, id) =>
  `https://${host}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22${id}%22,siteNumber=${site}`;

// "Safaricom Candidate Experience site", "Acme Careers": the employer.
function oracleCompany(siteName) {
  const name = String(siteName || '')
    .replace(/&amp;/g, '&')
    .replace(/\s*[-–|]?\s*(candidate experience( site)?|external careers?( site)?|careers?( site| page| portal)?|jobs?( site)?)\s*$/i, '')
    .trim();
  return name || null;
}

// "Kenya" + KE -> "Kenya"; "Austin, TX" + US -> "Austin, TX, United States".
function oracleLocation(primary, code) {
  const where = String(primary || '').trim();
  const country = code ? countryName(code) : '';
  if (!where) return country || null;
  return country && !where.toLowerCase().includes(country.toLowerCase()) ? `${where}, ${country}` : where;
}

async function fromOracle(url) {
  const [, host, site, id] = url.match(ORACLE);
  const [{ data }, page] = await Promise.all([
    axios.get(oracleApi(host, site, id), { timeout: TIMEOUT_MS, headers: { ...HEADERS, Accept: 'application/json' } }),
    axios.get(url, { timeout: TIMEOUT_MS, headers: HEADERS, responseType: 'text' }).catch(() => ({ data: '' })),
  ]);
  const job = (data && data.items && data.items[0]) || null;
  if (!job) return null; // closed or removed
  const siteName = (String(page.data || '').match(/property="og:site_name"\s+content="([^"]*)"/i) || String(page.data || '').match(/<title>([^<]*)/i) || [])[1];
  return {
    from: 'Oracle Recruiting job posting',
    company: oracleCompany(job.LegalEmployer) || oracleCompany(siteName),
    title: job.Title || null,
    postedAt: job.ExternalPostedStartDate || null,
    location: oracleLocation(job.PrimaryLocation, job.PrimaryLocationCountry),
    employmentType: [job.JobSchedule, job.WorkerType, job.ContractType, job.JobType].filter(Boolean).join(', ') || null,
    descriptionHtml: [job.CorporateDescriptionStr, job.ExternalDescriptionStr, job.ExternalResponsibilitiesStr, job.ExternalQualificationsStr].filter(Boolean).join('\n'),
  };
}

/** The first schema.org JobPosting in a page's JSON-LD, or null. */
function jobPostingFromHtml(html) {
  const blocks = String(html || '').match(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi) || [];
  for (const block of blocks) {
    try {
      const json = JSON.parse(block.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '').trim());
      const items = [].concat(json, json && json['@graph'] ? json['@graph'] : []);
      const posting = items.find((item) => item && /JobPosting/i.test(String(item['@type'] || '')));
      if (posting) return posting;
    } catch {
      // not JSON, or another kind of data: try the next block
    }
  }
  return null;
}

async function fromJsonLd(url) {
  // iCIMS serves the posting inside a frame; ?in_iframe=1 is the frame's own page.
  const page = /icims\.com\//i.test(url) && !/in_iframe=1/.test(url) ? `${url}${url.includes('?') ? '&' : '?'}in_iframe=1` : url;
  const { data: html } = await axios.get(page, { timeout: TIMEOUT_MS, headers: HEADERS, responseType: 'text' });
  const posting = jobPostingFromHtml(html);
  if (!posting) return null;
  const address = [].concat(posting.jobLocation || [])[0]?.address || {};
  const country = typeof address.addressCountry === 'object' ? address.addressCountry.name : address.addressCountry;
  const site = (url.match(JSON_LD_SITES) || [])[2] || 'job site';
  return {
    from: `${site} job posting`,
    company: (posting.hiringOrganization && (posting.hiringOrganization.name || posting.hiringOrganization)) || null,
    title: posting.title || null,
    postedAt: posting.datePosted || null,
    location: place(address.addressLocality, address.addressRegion, countryName(country)) || (posting.jobLocationType === 'TELECOMMUTE' ? place('Remote', countryName([].concat(posting.applicantLocationRequirements || [])[0]?.name)) : null),
    employmentType: [].concat(posting.employmentType || []).join(', ') || null,
    descriptionHtml: posting.description || '',
  };
}

const cache = new Map();

/**
 * The posting behind a job link on one of these sites, or null (another kind
 * of link, nothing readable, a closed posting or a network error). Cached per link.
 * @returns {Promise<{ from: string, company: string|null, title: string|null, postedAt: string|null, location: string|null, employmentType: string|null, descriptionHtml: string } | null>}
 */
function atsPosting(url) {
  const link = String(url || '');
  if (!isAtsUrl(link)) return Promise.resolve(null);
  if (!cache.has(link)) {
    cache.set(
      link,
      readPosting(link).catch(() => {
        cache.delete(link); // not kept: a later call may get through
        return null;
      })
    );
  }
  return cache.get(link);
}

function readPosting(link) {
  if (WORKDAY.test(link)) return fromWorkday(link);
  if (SMARTRECRUITERS.test(link)) return fromSmartRecruiters(link);
  if (WORKABLE.test(link)) return fromWorkable(link);
  if (RIPPLING.test(link)) return fromRippling(link);
  if (ORACLE.test(link)) return fromOracle(link);
  return fromJsonLd(link);
}

/** Jobs on Workable's public job site (jobs.workable.com) for a search, every company's. */
async function workableListings(query) {
  const { data } = await axios.get('https://jobs.workable.com/api/v1/jobs', { params: { query }, timeout: TIMEOUT_MS, headers: HEADERS });
  return ((data && data.jobs) || []).map((job) => ({
    title: job.title || '',
    company: (job.company && job.company.title) || '',
    url: job.url || null,
    locations: [].concat(job.locations || []).map(String).filter((where) => where !== 'TELECOMMUTE'),
  }));
}

/** The API address that answers 404 once the posting is closed, or null. */
function atsJobApiUrl(url) {
  const link = String(url || '');
  const workday = link.match(WORKDAY);
  if (workday) return `https://${workday[1]}.${workday[2]}.myworkdayjobs.com/wday/cxs/${workday[1]}/${workday[3]}/${workday[4]}`;
  const smart = link.match(SMARTRECRUITERS);
  if (smart) return `https://api.smartrecruiters.com/v1/companies/${smart[1]}/postings/${smart[2]}`;
  const workable = link.match(WORKABLE);
  if (workable) return `https://apply.workable.com/api/v2/accounts/${workable[1]}/jobs/${workable[2]}`;
  const rippling = link.match(RIPPLING);
  if (rippling) return ripplingApi(rippling[1], rippling[2]);
  return null;
}

/**
 * The real link of a job when Google gave a google.com/goto link it won't let
 * us follow: Serper's display link names the site and company ("jobs.smartrecruiters.com
 * › NBCUniversal", "mymvw.wd5.myworkdayjobs.com › MVW › job", "apply.workable.com
 * › shepard-exposition-services"), and the company's job list gives the posting
 * with the same title. Free. Null when it can't be found.
 */
async function findOnAts(displayedLink, title) {
  const shown = String(displayedLink || '');
  const wanted = normalize(title);
  if (!wanted) return null;
  try {
    const smart = shown.match(/jobs\.smartrecruiters\.com\s*›\s*([^\s›]+)/i);
    if (smart) {
      const { data } = await axios.get(`https://api.smartrecruiters.com/v1/companies/${smart[1]}/postings`, {
        params: { q: cleanTitle(title), limit: 20 },
        timeout: TIMEOUT_MS,
        headers: HEADERS,
      });
      const job = pick((data.content || []).map((p) => ({ title: p.name, url: `https://jobs.smartrecruiters.com/${smart[1]}/${p.id}` })), wanted);
      return job && job.url;
    }
    const workday = shown.match(/([^\s›/]+)\.(wd\d+)\.myworkdayjobs\.com(?:\s*›\s*(?:[a-z]{2}-[A-Z]{2}\s*›\s*)?([^\s›]+))?/i);
    if (workday) {
      const [, tenant, pod, shownSite] = workday;
      const site = await workdaySite(tenant, pod, shownSite);
      if (!site) return null;
      const data = await workdayJobs(tenant, pod, site, cleanTitle(title));
      const job = pick((data.jobPostings || []).map((p) => ({ title: p.title, url: `https://${tenant}.${pod}.myworkdayjobs.com/${site}${p.externalPath}` })), wanted);
      return job && job.url;
    }
    const rippling = shown.match(/ats\.rippling\.com\s*›\s*(?:[a-z]{2}-[A-Z]{2}\s*›\s*)?([^\s›]+)/i);
    if (rippling) {
      const { data } = await axios.get(ripplingApi(rippling[1]), { timeout: TIMEOUT_MS, headers: HEADERS });
      const job = pick([].concat(data || []).map((p) => ({ title: p.name, url: p.url || `https://ats.rippling.com/${rippling[1]}/jobs/${p.uuid}` })), wanted);
      return job && job.url;
    }
    const workable = shown.match(/apply\.workable\.com\s*›\s*([^\s›]+)/i);
    // Workable's own job site: "Director of Engineering | Libra Solutions".
    const [jobName, employer] = String(title || '').split(/\s+\|\s+/);
    if (/jobs\.workable\.com/i.test(shown) && employer) {
      const key = (name) => String(name).toLowerCase().replace(/[^a-z0-9]/g, '');
      const job = pick((await workableListings(`${jobName} ${employer}`)).filter((item) => key(item.company) === key(employer)), normalize(jobName));
      return job && job.url;
    }
    // Google cuts long company addresses short ("kooner-fleet-management..."):
    // Workable's own job search gives the company and its posting.
    const cut = workable && workable[1].match(/^(.+?)(?:\.{3}|…)$/);
    if (cut) {
      const start = cut[1].toLowerCase().replace(/[^a-z0-9]/g, '');
      const jobs = (await workableListings(cleanTitle(title))).filter((job) => job.company.toLowerCase().replace(/[^a-z0-9]/g, '').startsWith(start));
      // One job listed in several countries: the US listing first, India's last.
      const order = (job) => (/united states/i.test(job.locations.join()) ? 0 : /\bindia\b/i.test(job.locations.join()) ? 2 : 1);
      const job = pick(jobs.sort((a, b) => order(a) - order(b)), wanted);
      return job && job.url;
    }
    if (workable) {
      const { data } = await axios.post(
        `https://apply.workable.com/api/v3/accounts/${workable[1]}/jobs`,
        { query: cleanTitle(title), location: [], department: [], worktype: [], remote: [] },
        { timeout: TIMEOUT_MS, headers: { ...HEADERS, 'Content-Type': 'application/json' } }
      );
      const job = pick((data.results || []).map((p) => ({ title: p.title, url: `https://apply.workable.com/${workable[1]}/j/${p.shortcode}` })), wanted);
      return job && job.url;
    }
  } catch {
    // site unavailable: leave the Google link
  }
  return null;
}

// "Senior Salesforce Developer - Shepard Exposition Services", "NBCUniversal
// Salesforce Developer", "Lead Salesforce Developer - Myworkdayjobs.com": the role.
const cleanTitle = (title) =>
  String(title || '')
    .replace(/\s*[-–|]\s*(myworkdayjobs\.com|careers?.*|jobs?.*|smartrecruiters|workable)\s*$/i, '')
    .replace(/\s+[-–|]\s+[^-–|]+$/, '')
    .trim();
const normalize = (title) => cleanTitle(title).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function pick(jobs, wanted) {
  return (
    jobs.find((job) => normalize(job.title) === wanted) ||
    jobs.find((job) => wanted.endsWith(normalize(job.title)) && normalize(job.title).length > 8) ||
    jobs.find((job) => normalize(job.title).includes(wanted) && wanted.length > 8) ||
    null
  );
}

module.exports = { ATS_HOST, isAtsUrl, atsPosting, atsJobApiUrl, findOnAts, workableListings, jobPostingFromHtml, countryName, usualSiteNames, workdayCompany, oracleCompany };
