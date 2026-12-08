// NetSuite hiring signals (decided 2026-12-03): a company hiring for a job
// whose title names NetSuite, SuiteScript or SuiteCloud may need NetSuite
// help. It is a potential opportunity, not a confirmed requirement, and is
// labelled that way. It is the one kind of job posting filed under NetSuite
// ERP; every other job posting is an IT Staffing / Extended Team lead only.
// The usual rules still apply (no software companies, NetSuite partners or
// other IT services firms, public bodies or defence).
//
// For each posting: the role type and the Amzur service it maps to (from the
// title), whether the company already runs NetSuite or is adopting it (from
// the job text, never the title alone; AI when available, else rules), the
// skills and likely challenges, and how many NetSuite roles are open on the
// company's careers page. CommonJS so scripts and tests can use it.

const NETSUITE_TITLE = /\b(net ?suite|suitescript|suitecloud|suiteapps?|suiteflow)\b/i;

// The spec's mapping, most specific first. Service names match lib/websiteServices.js.
const ROLES = [
  [/\bdata migration\b/i, 'Data migration', 'NetSuite Data Migration'],
  [/\bintegration/i, 'Integration', 'NetSuite Integration'],
  [/\barchitect/i, 'ERP architecture', 'ERP Advisory & Consulting'],
  [/\b(project manager|program manager|implementation|functional consultant)\b/i, 'Implementation', 'Oracle NetSuite Implementation'],
  [/\b(developer|engineer|suitescript|suitecloud|suiteapp|programmer)\b/i, 'Development', 'NetSuite Customization'],
  [/\b(administrator|admin|support|specialist)\b/i, 'Administration / support', 'NetSuite Support Services'],
];
const DEFAULT_ROLE = ['ERP management', 'NetSuite Consulting'];

/** Role type and the Amzur NetSuite service the job title maps to. */
function netsuiteRole(title) {
  const found = ROLES.find(([pattern]) => pattern.test(String(title || '')));
  const [roleType, service] = found ? found.slice(1) : DEFAULT_ROLE;
  return { roleType, service };
}

// ERPs and accounting systems companies move to NetSuite from (SAP, Oracle and
// Dynamics 365 / NAV added 2026-12-07; moving off SAP is still ERP work Amzur does).
const FROM_SYSTEMS =
  '(quickbooks( online| desktop| enterprise)?|sage( intacct| 50| 100| 200| 300| x3)?|intacct|xero|tally( prime)?|zoho books|peachtree|acumatica|sap( business one| b1| ecc| s\\/4 ?hana| r\\/3)?|oracle( ebs| e-business suite| fusion( cloud)?( erp)?| jd edwards)?|jd edwards|microsoft dynamics( 365| nav| gp| ax)?|dynamics( 365| nav| gp| ax)?( business central)?|business central|great plains|navision|epicor|infor|odoo|spreadsheets|excel)';
// Adopting NetSuite: implementing it, moving to it. ("NetSuite implementation
// experience" is a skill asked for, not a project.)
const ADOPTING = new RegExp(
  String.raw`\b(implement(ing)? net ?suite|implementation of net ?suite|net ?suite implementation(?!s? (experience|background|projects?\b|skills?))|(migrat\w+|mov(e|ing)|transition(ing)?|switch(ing)?|convert(ing)?) (from [\w\s/.&-]{1,40}? )?to net ?suite|${FROM_SYSTEMS} to net ?suite|new net ?suite (instance|implementation|rollout|environment)|net ?suite (go[- ]live|rollout|roll-out|launch)|recently (selected|purchased|chose) net ?suite)\b`,
  'i'
);
// Already running NetSuite.
const EXISTING =
  /\b(our (current |existing )?net ?suite|existing net ?suite|(administer|maintain|support|optimi[sz]e|enhance|own|manage)\w* (our |the |and \w+ )?net ?suite|net ?suite (administrator|administration|environment|instance|roadmap|enhancements|optimi[sz]ation)|primary net ?suite)\b/i;

// NetSuite and integration skills a posting asks for (user, 2026-12-07, NetSuite
// opportunity spec item 4), read by rules so they show even without the AI
// summary, and added to the AI's list when it left them out.
const NETSUITE_SKILLS = [
  ['SuiteScript 2.x', /\bsuite ?script\s*2(\.[01x])?\b/i],
  ['SuiteScript 1.0', /\bsuite ?script\s*1(\.0)?\b/i],
  ['SuiteScript', /\bsuite ?scripts?\b/i],
  ['SuiteTalk', /\bsuite ?talk\b/i],
  ['SuiteFlow', /\bsuite ?flow\b/i],
  ['SuiteBuilder', /\bsuite ?builder\b/i],
  ['SuiteCloud / SDF', /\b(suite ?cloud|sdf)\b/i],
  ['SuiteQL', /\bsuite ?ql\b/i],
  ['SuiteAnalytics', /\bsuite ?analytics\b/i],
  ['RESTlets', /\brestlets?\b/i],
  ['NetSuite REST / SOAP APIs', /\b(rest|soap)\b[^.]{0,40}\b(api|web services)\b|\b(rest|soap) web services\b/i],
  ['Celigo', /\bceligo\b/i],
  ['Boomi', /\bboomi\b/i],
  ['MuleSoft', /\bmule ?soft\b/i],
];

/** NetSuite / integration skills named in a posting, in the list's order. */
function netsuiteSkills(text) {
  const value = String(text || '');
  const found = NETSUITE_SKILLS.filter(([, pattern]) => pattern.test(value)).map(([name]) => name);
  // A specific SuiteScript version makes the plain "SuiteScript" redundant.
  return found.filter((name) => name !== 'SuiteScript' || !found.some((other) => /^SuiteScript \d/.test(other)));
}

/** The AI's skills plus rule-found ones it didn't name, at most `max`. */
function mergeSkills(aiSkills, ruleSkills, max = 8) {
  const key = (skill) => skill.toLowerCase().replace(/[^a-z]/g, '').replace(/\d.*$/, '');
  const named = (aiSkills || []).map(key);
  // Already named when one name contains the other ("SDF" and "SuiteCloud / SDF").
  const extra = (ruleSkills || []).filter((skill) => !named.some((n) => n.includes(key(skill).slice(0, 8)) || (n.length >= 3 && key(skill).includes(n))));
  return [...(aiSkills || []), ...extra].slice(0, max);
}

// Words about the candidate, not the company.
const CANDIDATE_EXPERIENCE = /\b(experience|experienced|preferabl[ey]|background|familiar(ity)?|track record|proven|years)\b/i;

// The job title without the company or location (shared with other job leads).
const { cleanJobTitle } = require('./jobIntent');

function statusByRules(text) {
  const clean = String(text || '').replace(/\s+/g, ' ');
  const adopting = clean.match(ADOPTING);
  if (adopting) return { status: 'adopting', evidence: quoteAround(clean, adopting) };
  const existing = clean.match(EXISTING);
  if (existing) return { status: 'existing', evidence: quoteAround(clean, existing) };
  return { status: 'unclear', evidence: null };
}

function quoteAround(text, match) {
  const stop = text.lastIndexOf('. ', match.index);
  const start = stop === -1 ? 0 : stop + 2;
  const end = text.indexOf('. ', match.index + match[0].length);
  return text.slice(start, end === -1 ? undefined : end + 1).trim().slice(0, 220);
}

let openai = null;
let aiDisabled = !process.env.OPENAI_API_KEY;
const PROMPT = `You read a job posting whose title names NetSuite, for an IT services firm that offers NetSuite implementation, customization, integration, data migration and managed support.
Return only JSON:
{"status": "adopting" | "existing" | "unclear",
 "evidence": "<the words from the posting that show the status, or null>",
 "skills": ["<up to 6 NetSuite / technical skills asked for>"],
 "challenges": ["<up to 3 business challenges or projects the posting points to, e.g. 'moving from SAP to NetSuite', 'moving off QuickBooks', 'integrating Shopify orders'>"],
 "summary": "<two sentences: what they are hiring for and what it suggests about their NetSuite needs>"}
"adopting": they are implementing or moving to NetSuite. "existing": they already run NetSuite. "unclear": the posting doesn't say. Judge from the posting text, not the title alone. Wording about the candidate ("experience with NetSuite implementations", "preferably with ERP implementations", "background in") describes skills, not the company's own project.`;

async function analyseByAi({ company, title, text }) {
  if (aiDisabled) return null;
  try {
    if (!openai) {
      const OpenAI = require('openai');
      openai = new (OpenAI.default || OpenAI)({ apiKey: process.env.OPENAI_API_KEY });
    }
    const completion = await openai.chat.completions.create({
      model: process.env.OPENAI_INTENT_MODEL || 'gpt-4o-mini',
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: PROMPT },
        { role: 'user', content: `Company: ${company}\nJob title: ${title}\n\n${String(text || '').slice(0, 6000)}` },
      ],
    });
    const parsed = JSON.parse(completion.choices[0].message.content || '{}');
    const list = (value, max) => (Array.isArray(value) ? value.map((item) => String(item).slice(0, 80)).filter(Boolean).slice(0, max) : []);
    return {
      status: ['adopting', 'existing', 'unclear'].includes(parsed.status) ? parsed.status : 'unclear',
      evidence: parsed.evidence ? String(parsed.evidence).slice(0, 220) : null,
      skills: list(parsed.skills, 6),
      challenges: list(parsed.challenges, 3),
      summary: parsed.summary ? String(parsed.summary).slice(0, 400) : null,
    };
  } catch (error) {
    if ([401, 403, 404].includes(error?.status) || ['insufficient_quota', 'billing_not_active'].includes(error?.code)) aiDisabled = true;
    return null;
  }
}

/** The recommended next step, from what was found. */
function nextAction({ status, netsuiteRoles, roleType }) {
  if (status === 'adopting') return 'They are implementing NetSuite: contact the finance / ERP lead about implementation and data migration support before the team is fully staffed in-house.';
  if (netsuiteRoles >= 2) return `${netsuiteRoles} NetSuite roles open: offer NetSuite team augmentation or managed services alongside the hires.`;
  if (roleType === 'Administration / support') return 'Offer NetSuite managed support and optimization as an alternative or back-up to the hire.';
  if (roleType === 'Development' || roleType === 'Integration') return 'Offer SuiteScript / integration capacity while the role is open.';
  return 'Confirm the need with the hiring manager, and position Amzur as a complement to the hire.';
}

/**
 * The NetSuite hiring profile for one job posting.
 * @param {{ company: string, title: string, text?: string, openRoles?: { netsuiteRoles?: number, netsuiteTitles?: string[] } | null }} job
 *   openRoles: lib/jobBoard.js openItRoles() for the company's careers page.
 */
async function analyseNetSuiteJob({ company, title, text = '', openRoles = null }) {
  const { roleType, service } = netsuiteRole(title);
  const netsuiteTitles = (openRoles && openRoles.netsuiteTitles) || [];
  // At least this posting (the careers page may not be readable).
  const netsuiteRoles = Math.max((openRoles && openRoles.netsuiteRoles) || 0, 1);
  const byAi = await analyseByAi({ company, title, text });
  const byRules = statusByRules(text);
  // The rules' quote backs the AI's answer when they agree; a rule match the AI missed still counts.
  let status = byAi ? (byAi.status === 'unclear' && byRules.status !== 'unclear' ? byRules.status : byAi.status) : byRules.status;
  // "Adopting" must rest on the company's project, not the candidate's experience.
  if (status === 'adopting' && byRules.status !== 'adopting' && CANDIDATE_EXPERIENCE.test((byAi && byAi.evidence) || '')) status = 'unclear';
  const evidence = (byAi && byAi.status === status && byAi.evidence) || (byRules.status === status ? byRules.evidence : null);
  return {
    jobTitle: cleanJobTitle(title, company),
    roleType,
    service,
    status,
    evidence,
    skills: mergeSkills(byAi ? byAi.skills : [], netsuiteSkills(`${title} ${text}`)),
    challenges: byAi ? byAi.challenges : [],
    summary: byAi ? byAi.summary : null,
    netsuiteRoles,
    netsuiteRoleTitles: netsuiteTitles.slice(0, 8),
    nextAction: nextAction({ status, netsuiteRoles, roleType }),
    method: byAi ? 'ai' : 'rules',
    checkedAt: new Date().toISOString(),
  };
}

/**
 * The intent line for a NetSuite hiring signal: the full NetSuite job title and
 * the NetSuite roles open (not the company's IT roles), e.g.
 * "Hiring Senior Software Engineer, NetSuite · 2 open NetSuite roles".
 */
function netsuiteIntent(title, company, netsuiteRoles = 1) {
  const job = cleanJobTitle(title, company) || 'a NetSuite role';
  return `Hiring ${job}${netsuiteRoles >= 2 ? ` · ${netsuiteRoles} open NetSuite roles` : ''}`;
}

/** Whether a saved lead is a NetSuite hiring signal (a NetSuite-titled job filed under ERP). */
function isNetSuiteHiringLead(lead) {
  const s = (lead && lead.signals) || {};
  if (lead.lob !== 'ERP') return false;
  return !!s.netsuiteHiring || NETSUITE_TITLE.test([s.sourceTitle, s.requirement && s.requirement.headline].filter(Boolean).join(' '));
}

module.exports = { NETSUITE_TITLE, FROM_SYSTEMS, netsuiteSkills, mergeSkills, cleanJobTitle, netsuiteIntent, netsuiteRole, statusByRules, analyseNetSuiteJob, isNetSuiteHiringLead, nextAction };
