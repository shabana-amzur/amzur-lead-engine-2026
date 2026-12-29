// Eligibility agent: reads each opportunity in full and decides whether Amzur
// can apply for it or reach out (user, 2026-12-06, after Pennsylvania SERS, a
// planning-only state RFI with a passed deadline, showed as an open RFP).
//
// For every lead except website enquiries it reads the source page (RFP / tender
// notice, LinkedIn post, job ad, news story), gives the model Amzur's profile and
// what the rules already found, and stores a verdict with one finding (and a
// quote from the source) per check:
//
//   opportunity   a real, open way in: a solicitation accepting responses, a
//                 buyer asking for a provider, an open job, an upcoming project
//   timing        deadline / posting still open
//   buyer         a buyer Amzur sells to (not public bodies outside the USA,
//                 defence, IT services firms, big-tech units, resellers, non-profits)
//   service       the need is work Amzur delivers, in a region it serves
//   requirements  what the notice demands of vendors: set-asides, in-state
//                 presence, registrations, clearances, certifications, mandatory
//                 meetings, bonding, minimum experience
//   contact       a way to respond or reach out
//
// It also reports where the work happens (lib/workLocation.js): on site,
// hybrid, remote in one country or from anywhere, and any explicit onshore /
// nearshore / offshore / outsourcing wording, with a quote, and from that the
// delivery options for a dedicated team (2026-12-07).
//
// Verdict: not_eligible when any check fails; needs_review when a check can't
// be told from the source (contact excepted); else eligible. Badge only: the
// agent never moves a lead to Not relevant (user's decision, 2026-12-06).
// Stored as signals.eligibility. CommonJS so scripts and tests can use it.
const axios = require('axios');
const { LOB_SERVICES } = require('../config/lobServices');
const { leadPublicSectorReason, leadIsEducationRfp, leadInUsa } = require('./publicSector');
const { US_STATE_CODES } = require('./geography');
// The source places the buyer in the USA: "United States", "USA", or a state code
// before "US" ("SpecialDistrict · CA, US" on Starbridge, "Austin, TX, US").
const USA_IN_SOURCE = new RegExp(`\\b(United States|USA)\\b|\\b(${US_STATE_CODES}),\\s*US\\b`);
const { leadDefenseReason } = require('./defense');
const { techCompanyReason } = require('./techCompany');
const { leadProviderJobReason } = require('./providerHiring');
const { inTargetRegion, inCurrentWindow, stillOpen } = require('./leadVisibility');
const { regionAllows, isOutsideRegion } = require('./geography');
const { readLinkedInPost } = require('./linkedinPost');
const { cleanWorkLocation } = require('./workLocation');
const { ashbyPosting } = require('./jobBoard');
const { boardWorkLocation } = require('./boardWorkLocation');
const { checkIcp } = require('./icp');
const { isSalesLead } = require('./salesLeads');
const { restoredByTeam } = require('./notRelevant');
const { allLeads, newestFirst } = require('./allLeads');

// 2: the buyer check names what the organisation sells first (v1 passed SaaS
// companies such as Knack, Aircall and Prove as "private companies", 2026-12-06).
// 3: hardware / physical-product makers are buyers; "likely" / "may" is unknown, not fail
// (v2 failed Symbotic, Bright Machines and Fictiv on guesses).
// 4: records buyerKind; a software / IT / big-tech buyer always fails the buyer
// check, and lib/techCompany.js hides such leads like other software companies
// (user, 2026-12-06: "If they have IT team, then its not a good opportunity for
// us", narrowed to software / tech companies; v3 passed Prove, Yes Energy,
// Bluesight and RapidAI while describing their software).
// 5: buyerKind decided on what the company mainly sells; non-profits and
// public bodies outside Texas (outside the USA since 2026-12-08) always fail (v4 passed Wikimedia while calling it a
// non-profit, and called Bright Machines and Eko, makers of physical products,
// software companies).
// 6: software / SaaS product companies are buyers again (user, 2026-12-06: "we
// can consider SaaS companies"); IT services firms and big-tech units are not.
// 6 (kept): it_services narrowed to firms doing IT work / supplying IT staff for clients;
// product platforms for engineering / HR teams are software companies (Karat, 2026-12-06).
// 7: also reports the work-location requirement (lib/workLocation.js), so every
// lead is read once more for it (2026-12-07).
const VERSION = 7;
const TECH_BUYER_KINDS = new Set(['it_services', 'big_tech']);
const MODEL = process.env.OPENAI_ELIGIBILITY_MODEL || 'gpt-4o';
const CHECKS = ['opportunity', 'timing', 'buyer', 'service', 'requirements', 'contact'];
const CHECK_LABELS = {
  opportunity: 'Real opportunity',
  timing: 'Still open',
  buyer: 'Buyer Amzur sells to',
  service: 'Amzur service and region',
  requirements: 'Vendor requirements',
  contact: 'Way to respond',
};
const STATUSES = new Set(['pass', 'fail', 'unknown']);

// What Amzur is and can bid as. Keep in step with the rules in lib/ and the
// user's decisions (see what-counts-as-a-lead). Amzur facts confirmed by the
// user 2026-12-06: a US small business (SBA), no diversity certifications.
const AMZUR_PROFILE = `Amzur Technologies: a US technology services company.

Set-aside status: a US small business under SBA size standards, so small-business set-asides are open to it.
It holds NO 8(a), MBE / DBE / minority-owned, WOSB / EDWOSB, SDVOSB / VOSB, HUBZone or other diversity / veteran certification: an opportunity reserved for those is not eligible.
Not known (treat a hard requirement for these as "unknown", not "fail"): security clearances or US-citizen-only staffing, an office in a particular state or city, specific certifications (ISO 27001, CMMI, SOC 2, FedRAMP, StateRAMP), bid / performance bonds, a minimum years-in-business or revenue threshold, a state vendor registration.

Services Amzur delivers (lines of business): ${Object.entries(LOB_SERVICES)
  .map(([lob, service]) => `${service} (${lob})`)
  .join('; ')}. That covers software and application development, mobile and web applications (not websites), NetSuite ERP implementation / integration / support (NetSuite is the only ERP system Amzur works on), cloud migration and managed cloud, AI / ML and data engineering, process automation / RPA, legacy modernization (including VB6 applications and Oracle Forms 6i–12c with PL/SQL, to React with Java / .NET / Python), offshore and extended teams, and IT staffing (contract IT people).
Product engineering stack (amzur.com): React, Next.js, Node.js, Python, Java, .NET, AWS, Azure, Kubernetes, Docker, PostgreSQL, MongoDB, OpenAI / Google Gemini / Anthropic Claude, RAG pipelines, GitHub Copilot, Playwright; also modernizes Java EE, .NET Framework and Oracle systems. Forward Deployed Engineer roles at software companies are IT roles Amzur can staff. A job that asks for CAD / CAM software experience (even as one of several options) fails "service": Amzur has no CAD / CAM people. A Salesforce role (Salesforce developer, admin, consultant) or a Salesforce implementation fails "service": Amzur doesn't do Salesforce. Other IT roles that integrate with Salesforce among other systems are fine, and NetSuite work that integrates with Salesforce is still NetSuite work. An SAP role (SAP Basis, ABAP, S/4HANA, SuccessFactors, Ariba ...) or SAP work (implementation, upgrade, S/4HANA migration, support) fails "service": Amzur doesn't do SAP. Moving off SAP or any other ERP to NetSuite, or choosing a new ERP with no system picked yet, is ERP work Amzur can pitch NetSuite for. A project on another ERP system (Microsoft Dynamics 365 / Business Central, Odoo, Sage, Workday, Epicor, Infor, Acumatica, Oracle Fusion / EBS ...) fails "service"; contract people for those systems supplied as IT Staffing are fine (not SAP).
Amzur does NOT offer: cybersecurity (except contract cybersecurity analysts / IAM people supplied as IT Staffing), Shopify store work, low-code development, website-only work (websites, WordPress, landing pages, web design), fractional / interim executives (CTO, CIO ...), Salesforce (development, administration, implementation, consulting), SAP (implementation, upgrades, S/4HANA, support, SAP roles), any other ERP system except NetSuite (Dynamics, Odoo, Sage, Workday, Epicor, Infor, Oracle Fusion ...), CAD / CAM software and CNC work (SolidWorks, AutoCAD, Creo, CATIA, Mastercam, CNC programming), hardware, construction, telecoms infrastructure or other non-technology work.

Buyers Amzur sells to: private-sector companies (listed or privately held), including software / SaaS / platform / data / AI product companies, which can use Amzur's developers, extended teams and staff. Public bodies in the USA are buyers too: federal civilian agencies, states, counties, cities, special districts, public utilities and power agencies, public universities, school districts, public hospitals, public pension / retirement systems (Texas ones can also buy directly through Amzur's Texas DIR contracts). NOT buyers: governments and public bodies outside the USA (agencies, councils, ministries, public universities, schools, public hospitals, state utilities), EXCEPT education ERP RFPs: a school district, public school, school board, college or university asking for proposals (RFP / RFQ / tender) for an ERP / finance / HR / payroll system is a buyer anywhere in Amzur's regions (their other RFPs are not); defence and military; IT services, consulting and staffing firms (competitors: they sell the same work as Amzur); units of a big technology group (Google / Alphabet, Microsoft, Amazon, Meta, Apple, Oracle, Salesforce ...); resellers and middlemen finding providers for their own clients; churches and non-profits.

Regions: USA (first priority), Canada (every service, as the USA), UAE, Europe, and Africa for ERP / NetSuite only. IT Staffing is USA and Canada only; Extended / Offshore teams USA, Canada and Europe; Cloud, Solution Engineering, Application Development and Legacy Modernization USA, Canada and UAE. India and other regions are out.

Kinds of opportunity:
- RFP / RFQ / tender / RFI: must be accepting responses from vendors. An RFI or sources-sought notice that says it is for planning only / not a solicitation is not an opportunity to bid. A notice only announcing a future procurement is not open yet.
- LinkedIn post: the author must be a buyer asking for a provider for their own organisation, not a provider advertising, a job ad or someone finding vendors for others. Exception: an IT firm openly asking for engineering or delivery partners to work with it on its own projects ("looking for AI engineering partners to support upcoming engagements") is accepted as a partner opportunity.
- Job posting (IT Staffing / Extended Team leads): an open IT role at a company that is not itself an IT / staffing firm. IT Staffing is for companies hiring technical people for themselves on contract / contract-to-hire (Salesforce, ServiceNow, Microsoft Fabric, Databricks, Amzur's stack: Java, .NET, Python, React, Next.js, Node.js, mobile, AI / LLM, data, QA / test automation, DevOps, AWS / Azure / Kubernetes, databases, BA, IT PM; data platforms: Snowflake, ETL, BI / Power BI, data architects; integration: MuleSoft, Boomi, APIs; enterprise application specialists: Dynamics 365, Workday, Oracle Fusion / EBS; SharePoint, Ruby on Rails, ERP business systems analysts; cybersecurity analysts and Identity & Access Management (Okta, SailPoint, CyberArk), as IT Staffing only; not SAP): Amzur pitches contract / contract-to-hire developers (even though it doesn't take on Salesforce projects). Full-time roles are not IT Staffing opportunities, and Salesforce / ServiceNow / Microsoft Fabric consultancies hiring for their clients are competitors. Amzur does NOT apply for the job as a candidate: it approaches the hiring company to offer contract staff or a team. So candidate requirements (work authorisation, right to work, degrees, years of experience, location of the person) are NOT vendor requirements; only terms that shut out providers count ("no agencies", "no third parties", "no C2C", "W2 only", "direct hires only", "principals only"). The way in is the hiring company (its talent team or hiring manager), not the "Apply" button. A contract job is NOT by itself an IT Staffing opportunity (2026-12-11): a company that employs its contractors directly (medical / dental / vision, 401(k), paid leave, "employee of", W-2 with the company) is direct contract hiring, not a confirmed staffing need; an opportunity is confirmed only by evidence the company engages outside staffing vendors (staffing agencies welcome, C2C accepted, staff / resource augmentation, through our MSP or vendor partners, vendor submittals). Contract duration, hourly pay or the word "contract" never decide it; no benefits doesn't mean vendor hiring; when vendor intent isn't shown, treat it as a potential IT Staffing opportunity with vendor intent unverified, and say so in the reason.
- News / trigger event: an upcoming technology need with no vendor chosen yet.`;

const PROMPT = `You are Amzur's opportunity validation agent. Decide whether Amzur Technologies can apply for, or reach out about, this opportunity. Read the whole source, not keywords. Quote the source for each finding.

${AMZUR_PROFILE}

For each check give status "pass", "fail" or "unknown" (the source doesn't say), a short finding in plain English, and a short verbatim quote from the SOURCE TEXT (the page or post, never the lead details listed above it) when there is one, else null:
- opportunity: is there a real, open way in for a provider (see "Kinds of opportunity")?
- timing: is it still open on today's date (response deadline, closing date, posting still live)? A passed deadline fails. No deadline stated: "unknown" for RFPs, "pass" for other kinds if recent.
- buyer: first name what the organisation sells or does, from the source (e.g. "Knack sells a no-code app-building SaaS product"), then decide. An IT services / consulting / staffing firm (one whose clients pay it to do IT work or to place IT people with them) or a unit of a big technology group fails (LinkedIn asks excepted). A company whose clients pay for its own software, platform, or assessments / interviews run on that platform is a product company and passes, even if it calls itself a talent or workforce "partner". Software / SaaS product companies pass, as do companies running any other business.
- service: is the need work Amzur delivers, in a region Amzur serves for that service?
- requirements: do the vendor requirements stated in the notice allow Amzur (set-asides, location / in-state presence, registrations, clearances, certifications, mandatory pre-bid meetings already held, bonding, experience thresholds)? "pass" when none stated or all met; "fail" when one rules Amzur out; "unknown" when one is required that Amzur may not meet.
- contact: is there a way to respond or reach out (a portal, procurement contact, the post's author, the hiring company)?

Only use "fail" when the source clearly rules Amzur out. If you would write "likely", "may", "might" or "possibly", the status is "unknown". A requirement Amzur may not meet (clearances, citizenship, export control, certifications) is "unknown", never "fail".

Also give "summary": one or two sentences saying whether Amzur can apply / reach out and why, and "nextStep": what the team should do next (or null when not eligible).

Also give "buyerKind". Decide it by asking what the company mainly sells to its customers: mainly software, a digital platform or app, data / analytics, or AI → "software_company"; mainly physical products (manufactured goods, equipment, medical devices, vehicles, energy) or a non-software service (insurance, healthcare, finance, retail, travel, research, advisory) → "other_business", even when the company describes itself as AI-enabled or tech-led. Exactly one of: "software_company", "it_services" (a firm whose business is doing IT / software work or supplying IT staff for its clients: IT consultancies, dev shops, digital agencies, staffing and recruitment firms; a company that sells its own software product or platform is "software_company" even when its customers are engineering, IT or HR teams, e.g. a hiring, interviewing or developer-tools platform. Judge by what clients pay for: IT work delivered or IT people placed with them → "it_services"; software, a platform, or assessments / interviews run on the company's own platform → "software_company", whatever "partner" or "workforce" wording it uses), "big_tech" (part of Google / Alphabet, Microsoft, Amazon, Meta, Apple ...), "public_sector", "non_profit", "other_business" (any other company), "individual" (a person whose organisation isn't named), "unknown".

Also give "workLocation": where the person or team must work, from the SOURCE TEXT only.
- mode: exactly one of "on_site" (must work at a stated office / site), "hybrid" (part of the week in an office), "remote_in_country" (remote, but only from a stated country or region, e.g. "Remote - US", "must reside in the United States"), "remote_anywhere" (remote with no country limit: "work from anywhere", "remote - worldwide"), "not_stated".
- place: the city / state / country the person must be in, as the source gives it, or null.
- wording: the delivery words the source itself uses, any of "onshore", "nearshore", "offshore", "outsourcing", "staff_augmentation", "dedicated_team", "time_zone_overlap" (asks for working hours that overlap theirs, or a time zone such as "EST hours"); [] when none.
- quote: a short verbatim quote from the SOURCE TEXT that shows the mode or wording, or null. For "remote_anywhere" quote the sentence that says anywhere / worldwide / global (e.g. "Work from anywhere"), not the "Location: Remote" header.
"Remote" alone, with no country, is "not_stated" unless the source says anywhere / worldwide. A location in the job header ("Location: Austin, TX") with no remote option is "on_site". The company's headquarters alone is "not_stated". Never guess: when the source doesn't say, use "not_stated", [] and null.

Return only JSON: {"buyerKind": "...", "checks": {"opportunity": {"status": "...", "finding": "...", "quote": "..."}, "timing": {...}, "buyer": {...}, "service": {...}, "requirements": {...}, "contact": {...}}, "summary": "...", "nextStep": "...", "workLocation": {"mode": "...", "place": "...", "wording": [], "quote": "..."}}`;

// ---- reading the source ----

const TIMEOUT_MS = 12000;
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml',
};
const MAX_PAGE_CHARS = 14000;

function pageText(html) {
  return String(html || '')
    .replace(/<(script|style|noscript|svg|nav|footer|header)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr|td|section)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;?/g, ' ')
    .replace(/&#39;|&rsquo;/g, '’')
    .replace(/&quot;|&ldquo;|&rdquo;/g, '"')
    .replace(/&[a-z]+;/gi, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

/** The full source text of the lead's page, or null when it can't be read. */
async function readSource(url) {
  if (!url) return null;
  try {
    if (url.includes('linkedin.com/posts/')) {
      const { post } = await readLinkedInPost(url);
      return post?.body ? { text: post.body.slice(0, MAX_PAGE_CHARS), from: 'LinkedIn post (full text)' } : null;
    }
    // Ashby pages are drawn by JavaScript: the HTML holds only the title, so the
    // posting comes from Ashby's public API (Camunda, 2026-12-07: "Fully remote
    // and global" and "Work from anywhere" were never read).
    if (url.includes('ashbyhq.com')) {
      const posting = await ashbyPosting(url, { timeout: TIMEOUT_MS });
      if (posting) {
        const header = [
          posting.title,
          posting.location && `Location: ${posting.location}`,
          ...(posting.secondaryLocations || []).map((place) => place && (place.location || place) && `Also: ${place.location || place}`),
          posting.workplaceType && `Workplace: ${posting.workplaceType}`,
          posting.employmentType && `Type: ${posting.employmentType}`,
        ].filter((line) => typeof line === 'string');
        const text = `${header.join('\n')}\n${pageText(posting.descriptionHtml || '')}`;
        if (text.length > 200) return { text: text.slice(0, MAX_PAGE_CHARS), from: 'Ashby job posting (full text)' };
      }
    }
    const { data } = await axios.get(url, { timeout: TIMEOUT_MS, headers: HEADERS, responseType: 'text', maxContentLength: 5_000_000 });
    const text = typeof data === 'string' ? pageText(data) : '';
    return text.length > 200 ? { text: text.slice(0, MAX_PAGE_CHARS), from: 'Source page' } : null;
  } catch {
    return null;
  }
}

// What the lead already holds: headline, requirement, search snippet.
function storedText(lead) {
  const s = lead.signals || {};
  const r = s.requirement || {};
  return [
    r.headline && `Headline: ${r.headline}`,
    r.summary && `Summary: ${r.summary}`,
    ...(r.facts || []).map((f) => f && `${f.label}: ${f.value}`),
    ...(r.sections || []).flatMap((section) => (section.bullets || []).map((b) => `${section.title}: ${b}`)),
    s.searchContext && `Search snippet: ${s.searchContext}`,
  ]
    .filter(Boolean)
    .join('\n');
}

// ---- rules that settle a check without the model ----

function deadlineOf(lead) {
  return lead.signals?.rfp?.deadline || lead.signals?.rfp?.detectedDeadline || null;
}

function deadlinePassed(lead, now = Date.now()) {
  const deadline = deadlineOf(lead);
  if (!deadline) return false;
  const end = new Date(`${deadline}T23:59:59`).getTime();
  return !Number.isNaN(end) && end < now;
}

const BUYER_KINDS = new Set(['software_company', 'it_services', 'big_tech', 'public_sector', 'non_profit', 'other_business', 'individual', 'unknown']);

const CLOSED_VENDOR_STATUSES = new Set(['selected', 'awarded', 'partnership', 'done', 'caseStudy', 'closed', 'notTech', 'notRequirement', 'inPlace', 'notSolicitation']);

/** Findings from the existing rules: a failed check each, keyed by check. */
// saas: the model found a SaaS product company, so LinkedIn's "IT services" label alone doesn't fail the buyer.
function ruleFindings(lead, now = Date.now(), { saas = false } = {}) {
  const s = lead.signals || {};
  const found = {};
  const fail = (check, finding) => {
    if (!found[check]) found[check] = { status: 'fail', finding, quote: null, by: 'rules' };
  };
  if (deadlinePassed(lead, now)) fail('timing', `Deadline passed (${deadlineOf(lead)})${s.rfp?.deadlineQuote ? `: "${s.rfp.deadlineQuote}"` : ''}`);
  if (s.jobOpen === false) fail('timing', 'The job posting has closed');
  if (s.linkedinPost?.removed) fail('timing', 'The LinkedIn post was deleted');
  // The vendor-intent check (lib/vendorIntent.js) found no open call.
  if (CLOSED_VENDOR_STATUSES.has(s.vendorCheck?.status)) fail('opportunity', s.vendorCheck.reason || 'Vendor already chosen or no open call');
  const publicSector = leadPublicSectorReason(lead);
  if (publicSector) fail('buyer', `Public sector (${publicSector}): Amzur doesn't sell to public bodies outside the USA`);
  const defense = leadDefenseReason(lead);
  if (defense) fail('buyer', `Defence / military (${defense})`);
  // Without the agent's earlier verdict, which techCompanyReason also reads.
  const tech = techCompanyReason({ ...lead, signals: { ...s, eligibility: saas ? { buyerKind: 'software_company' } : undefined } });
  if (tech) fail('buyer', `${tech}: not a buyer`);
  const providerJob = leadProviderJobReason(lead);
  if (providerJob) fail('buyer', providerJob);
  // The region alone (inTargetRegion also applies the buyer rules above).
  const regionText = [lead.intentSignal, s.sourceTitle, s.searchContext, s.requirement?.headline, s.requirement?.summary].filter(Boolean).join(' ');
  const region = isOutsideRegion(s.geography) ? { ok: false, reason: `${s.geography} is outside Amzur's regions` } : regionAllows(s.geography, { lob: lead.lob, text: regionText });
  if (!s.addedManually && !region.ok) fail('service', `Region: ${region.reason}`);
  return found;
}

/** Overall verdict from the checks. */
function verdictOf(checks) {
  const list = CHECKS.map((key) => checks[key]).filter(Boolean);
  if (list.some((c) => c.status === 'fail')) return 'not_eligible';
  if (CHECKS.filter((key) => key !== 'contact').some((key) => !checks[key] || checks[key].status === 'unknown')) return 'needs_review';
  return 'eligible';
}

// ---- the model ----

let openai = null;
let modelDisabled = !process.env.OPENAI_API_KEY;
// Why the model is off, for the lead page's "Run check" message.
let modelProblem = modelDisabled ? 'OPENAI_API_KEY is not set' : null;

/** What the model is given about one lead (also scripts/eligibility-in-chat.js). */
function modelInput({ lead, source, rules, today }) {
  const s = lead.signals || {};
  return [
    `Today: ${today}`,
    `Lead type: ${s.leadType || (s.tender ? 'tender' : s.rfp ? 'rfp' : 'web')}`,
    `Organisation: ${lead.companyName}`,
    `Line of business: ${lead.lob || 'unknown'} (${LOB_SERVICES[lead.lob] || lead.recommendedService || 'service unknown'})`,
    `Region: ${s.geography || 'unknown'}${s.location ? ` (${s.location})` : ''}`,
    `Posted: ${s.postedAt ? String(s.postedAt).slice(0, 10) : 'unknown'}`,
    deadlineOf(lead) ? `Deadline found earlier: ${deadlineOf(lead)}` : null,
    `Source URL: ${s.tavilyUrl || 'none'}`,
    Object.keys(rules).length ? `Amzur's rules already found: ${Object.entries(rules).map(([k, v]) => `${k}: ${v.finding}`).join('; ')}` : null,
    '',
    `Saved details:\n${storedText(lead) || '(none)'}`,
    '',
    source ? `${source.from}:\n${source.text}` : 'Source page: could not be read; judge from the saved details.',
  ]
    .filter((line) => line !== null)
    .join('\n');
}

async function askModel({ lead, source, rules, today }) {
  if (modelDisabled) return null;
  if (!openai) {
    const OpenAI = require('openai');
    openai = new (OpenAI.default || OpenAI)({ apiKey: process.env.OPENAI_API_KEY, timeout: 45000, maxRetries: 1 });
  }
  const user = modelInput({ lead, source, rules, today });
  try {
    const completion = await openai.chat.completions.create({
      model: MODEL,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: PROMPT },
        { role: 'user', content: user },
      ],
    });
    return JSON.parse(completion.choices[0].message.content || '{}');
  } catch (error) {
    if (error?.status === 401 || error?.status === 403 || error?.status === 404 || ['insufficient_quota', 'billing_not_active'].includes(error?.code)) {
      modelDisabled = true;
      modelProblem = error?.code === 'billing_not_active' ? "the OpenAI account's billing is inactive" : error?.code === 'insufficient_quota' ? 'the OpenAI account is out of credits' : `OpenAI refused the key (${error.status})`;
      console.warn(`Eligibility model unavailable (${error.status || error.code}).`);
    } else {
      console.warn('Eligibility check failed:', error.message);
    }
    return null;
  }
}

// Limits long enough that a detailed finding isn't cut mid-word (DRJTBC's vendor requirements, 2026-12-08).
function cleanCheck(raw) {
  if (!raw || !STATUSES.has(raw.status)) return null;
  const quote = typeof raw.quote === 'string' && raw.quote.trim() ? raw.quote.trim().slice(0, 500) : null;
  return { status: raw.status, finding: String(raw.finding || '').slice(0, 1200), quote, by: 'agent' };
}

/**
 * Check one lead. Returns the eligibility record to store in
 * signals.eligibility, or null when the model can't be reached (the lead is
 * tried again next time).
 */
async function checkEligibility(lead, { now = Date.now(), readPage = readSource, ask = askModel, readBoard = boardWorkLocation } = {}) {
  const s = lead.signals || {};
  const today = new Date(now).toISOString().slice(0, 10);
  const rules = ruleFindings(lead, now);
  const source = await readPage(s.tavilyUrl);
  const answer = await ask({ lead, source, rules, today });
  if (!answer || !answer.checks) return null;
  const buyerKind = BUYER_KINDS.has(answer.buyerKind) ? answer.buyerKind : 'unknown';
  // A SaaS product company: LinkedIn's "IT services" label alone is not a reason to fail it.
  const finalRules = buyerKind === 'software_company' ? ruleFindings(lead, now, { saas: true }) : rules;
  const checks = {};
  for (const key of CHECKS) checks[key] = finalRules[key] || cleanCheck(answer.checks[key]) || { status: 'unknown', finding: 'Not assessed', quote: null, by: 'agent' };
  // An IT services firm or big-tech unit is never a buyer (LinkedIn asks excepted), whatever status the model gave.
  if (TECH_BUYER_KINDS.has(buyerKind) && s.leadType !== 'linkedin_post' && checks.buyer.status !== 'fail') {
    checks.buyer = { ...checks.buyer, status: 'fail', finding: `${checks.buyer.finding} ${buyerKind === 'it_services' ? 'An IT services firm is a competitor' : 'A big-tech unit'}: not an Amzur buyer.`.trim() };
  }
  // Non-profits, and public bodies outside the USA, are never buyers either, except a
  // school, district, college or university's ERP RFP (user, 2026-12-07). US public
  // bodies are buyers (user, 2026-12-08; only Texas ones before): placed in the USA by
  // the lead, or by the source ("SpecialDistrict · CA, US", "Washington, DC, United States").
  const usa = leadInUsa(lead) || USA_IN_SOURCE.test(source ? source.text : '');
  if ((buyerKind === 'non_profit' || (buyerKind === 'public_sector' && !usa && !leadIsEducationRfp(lead))) && checks.buyer.status !== 'fail') {
    checks.buyer = { ...checks.buyer, status: 'fail', finding: `${checks.buyer.finding} ${buyerKind === 'non_profit' ? 'A non-profit' : 'A public body outside the USA'} is not an Amzur buyer.`.trim() };
  }
  const verdict = verdictOf(checks);
  // Kept only where its quote is in what the model read.
  let workLocation = cleanWorkLocation(answer.workLocation, `${source ? source.text : ''}\n${storedText(lead)}`, { region: s.geography });
  // Not stated: the job board's own fields may say it (lib/boardWorkLocation.js).
  if (workLocation.mode === 'not_stated') workLocation = (await readBoard(s.tavilyUrl, { region: s.geography })) || workLocation;
  return {
    version: VERSION,
    verdict,
    buyerKind,
    checks,
    workLocation,
    summary: String(answer.summary || '').slice(0, 1200),
    nextStep: verdict === 'not_eligible' ? null : answer.nextStep ? String(answer.nextStep).slice(0, 600) : null,
    sourceRead: source ? source.from : null,
    model: MODEL,
    checkedAt: new Date(now).toISOString(),
  };
}

/**
 * The stored record as of now: a deadline that has passed since the check
 * (or a job closed, a post deleted) fails "timing" without asking the model again.
 */
function currentEligibility(lead, now = Date.now()) {
  const stored = lead?.signals?.eligibility;
  if (!stored || !stored.checks) return null;
  const rules = ruleFindings(lead, now);
  const result = !rules.timing || stored.checks.timing?.status === 'fail'
    ? stored
    : { ...stored, checks: { ...stored.checks, timing: rules.timing }, verdict: verdictOf({ ...stored.checks, timing: rules.timing }) };
  return keptByTeam(lead, result);
}

// A lead the team chose to keep (verified by marketing, or moved back after a
// cleanup) is not shown as "Not eligible" (user, 2026-12-16: G2i showed
// "Qualified" on the dashboard and "Not eligible" on its page). The failed
// checks stay visible; the verdict becomes Needs review.
function keptByTeam(lead, result) {
  if (result.verdict !== 'not_eligible') return result;
  if (!lead?.signals?.workflow?.verified && !restoredByTeam(lead)) return result;
  return {
    ...result,
    verdict: 'needs_review',
    keptByTeam: true,
    summary: `Kept by the team. The check found: ${String(result.summary || 'a reason Amzur may not be able to apply').replace(/^Not eligible:\s*/i, '')}`,
  };
}

/**
 * The company's size decides first (user, 2026-12-07: "until a company meets
 * our requirement it's a waste of time"): no model call for a company outside
 * the ICP, nor for one whose size Apollo hasn't looked up yet
 * (lib/autoEnrichCompanies.js runs first in each scan).
 */
function waitsForSize(lead) {
  const s = lead.signals || {};
  const size = checkIcp(lead).checks.size.status;
  if (size !== 'unknown') return false;
  const website = s.company?.website || s.apollo?.company?.website;
  return !!website && !s.apollo?.company && !s.apolloAuto;
}

/** Leads the agent looks at: everything the team can see, except website enquiries. */
function needsCheck(lead, { force = false } = {}) {
  const s = lead.signals || {};
  if (s.leadType === 'inbound_form' || isSalesLead(lead)) return false;
  if (s.workflow?.status === 'not_relevant') return false;
  if (!inCurrentWindow(lead) || !inTargetRegion(lead) || !stillOpen(lead)) return false;
  if (checkIcp(lead).status === 'outside' || waitsForSize(lead)) return false;
  return force || !s.eligibility || (s.eligibility.version || 0) < VERSION;
}

// A batch takes up to ~20 s (page read + model): no new batch starts within that of `until`.
const BATCH_MS = 20000;
async function inBatches(items, size, task, until) {
  for (let i = 0; i < items.length; i += size) {
    if (until && Date.now() > until - BATCH_MS) return false;
    await Promise.all(items.slice(i, i + size).map(task));
  }
  return true;
}

/**
 * Check leads that have no verdict yet (newest first), up to `limit`.
 * Used at the end of every scan (with `until`, the time the scan must finish
 * by: leads left over are checked by the next scan) and by scripts/validate-leads.js.
 */
async function validatePendingLeads(prisma, { limit = 40, force = false, ids = null, dryRun = false, until = null, log = console.log } = {}) {
  const leads = ids ? await prisma.lead.findMany({ where: { id: { in: ids } }, orderBy: { discoveredAt: 'desc' } }) : (await allLeads(prisma)).sort(newestFirst);
  const due = leads.filter((lead) => (ids ? lead.signals?.leadType !== 'inbound_form' : needsCheck(lead, { force }))).slice(0, limit);
  const result = { due: due.length, checked: 0, failed: 0, outOfTime: false, verdicts: { eligible: 0, needs_review: 0, not_eligible: 0 } };
  if (dryRun) {
    due.forEach((lead) => log(`would check: ${lead.companyName} (${lead.lob || '-'})`));
    return result;
  }
  const finished = await inBatches(due, 4, async (lead) => {
    const eligibility = await checkEligibility(lead);
    if (!eligibility) {
      result.failed++;
      return;
    }
    // Re-read so a change made meanwhile (e.g. marked not relevant) isn't overwritten.
    const fresh = await prisma.lead.findUnique({ where: { id: lead.id }, select: { signals: true } });
    await prisma.lead.update({ where: { id: lead.id }, data: { signals: { ...(fresh?.signals || lead.signals), eligibility } } });
    result.checked++;
    result.verdicts[eligibility.verdict]++;
    log(`${eligibility.verdict.padEnd(12)} ${lead.companyName}: ${eligibility.summary}`);
  }, until);
  result.outOfTime = !finished;
  return result;
}

module.exports = {
  AMZUR_PROFILE,
  storedText,
  checkEligibility,
  modelUnavailable: () => (modelDisabled ? modelProblem : null),
  modelInput,
  readSource,
  PROMPT,
  currentEligibility,
  validatePendingLeads,
  needsCheck,
  ruleFindings,
  verdictOf,
  pageText,
  CHECKS,
  CHECK_LABELS,
  VERSION,
  TECH_BUYER_KINDS,
};
