// Requirement agent (user, 2026-12-28): reads an opportunity's source and
// (1) picks the Amzur service it is for, with the reason, and (2) writes the
// requirement in plain words for "What they need" on the lead page. The scans
// guess the service from the search that found the opportunity and copy a
// paragraph from the page, which went wrong for Shawnee County's "Electronic
// Medical Record Application RFP": filed as Cloud, summarised with a council
// meeting transcript.
//
// No AI API budget (user, 2026-12-08), so Claude runs it in a Claude Code chat:
// scripts/requirement-in-chat.js prep / save. This file holds the instructions,
// the input for each opportunity and the checks on each answer.
// CommonJS for scripts and tests.
const { LOB_SERVICES } = require('../config/lobServices');
const { AMZUR_PROFILE, storedText, readSource } = require('./eligibilityAgent');
const { shownInMainList } = require('./leadVisibility');
const { checkIcp } = require('./icp');
const { isSalesLead } = require('./salesLeads');

const VERSION = 1;

// Hiring opportunities keep their service: it follows the job and hiring type
// (contract roles are IT Staffing, outside-team wording Extended Team ...).
const HIRING_LOBS = new Set(['Staffing', 'Extended', 'Offshore']);
// Services the agent may give a non-hiring opportunity.
const PROJECT_LOBS = Object.keys(LOB_SERVICES).filter((lob) => !HIRING_LOBS.has(lob));
const DETAIL = new Set(['full', 'brief', 'thin']);

const MAX_DESCRIPTION = 900;
const MAX_SCOPE = 6;
const MAX_ITEM = 220;

const PROMPT = `You are Amzur's requirement agent. Read the opportunity's SOURCE TEXT and say, in plain English for Amzur's sales team, what the buyer wants and which Amzur service it is for.

${AMZUR_PROFILE}

Service keys you may choose from: ${PROJECT_LOBS.map((lob) => `"${lob}" = ${LOB_SERVICES[lob]}`).join('; ')}.
How to choose:
- Decide by the work the buyer needs done, read from the whole source, not by one keyword or by the search that found it. A new or replacement software application (an electronic medical record, case management, permitting, student information, portal, mobile app) is "Application Development", unless it is a NetSuite / ERP / finance system ("ERP") or the point is moving off an old system ("Legacy Modernization"). Hosting, infrastructure, managed IT, help desk and cloud migration are "Cloud". AI, machine learning, analytics and data platforms are "AI". RPA and workflow automation are "Process Automation". Integration between existing systems, or a technical design / architecture engagement, is "Solution".
- "alsoServices": other keys the same requirement clearly needs too (e.g. a new application that must be hosted and supported: "Cloud"), at most two; [] when none.
- If none of Amzur's services fits (website-only work, cybersecurity, Salesforce, SAP or another non-NetSuite ERP, hardware, non-technology work), set "service" to null and say why in "serviceReason".

The description:
- Describe ONLY this buyer's requirement. Listing pages also show other buyers' RFPs ("Similar active RFPs"), meeting transcripts, sign-up blurbs and contact cards: ignore them.
- "headline": what they want, in at most 12 words (e.g. "New electronic medical record system for the county health department").
- "description": two to four sentences: who the buyer is, what they want built or done and why, the main scope, and any deadline, budget, term or contract detail the source states. Use only facts in the source; never invent scope. When the source gives little detail, say what it does say and that the full RFP document holds the rest.
- "scope": up to ${MAX_SCOPE} short bullets of what is asked for (modules, integrations, users, services, deliverables), from the source only; [] when it lists none.
- "detail": "full" (the source sets out the scope), "brief" (a paragraph or two) or "thin" (little more than a title).
- "quote": a short verbatim quote from the SOURCE TEXT that shows the requirement, or null.

Return only JSON: {"service": "...", "alsoServices": [], "serviceReason": "...", "headline": "...", "description": "...", "scope": [], "detail": "...", "quote": "..."}`;

/** What Claude reads for one opportunity. */
function modelInput({ lead, source }) {
  const s = lead.signals || {};
  return [
    `Company / buyer: ${lead.companyName}`,
    `Service the scan filed it under: ${LOB_SERVICES[lead.lob] || lead.lob || 'none'} (${lead.lob || 'none'})`,
    `Location: ${s.location || lead.hq || s.geography || 'unknown'}`,
    `Source title: ${s.sourceTitle || ''}`,
    `Source link: ${s.tavilyUrl || s.articleUrl || ''}`,
    s.rfp && (s.rfp.deadline || s.rfp.detectedDeadline) ? `Deadline: ${s.rfp.deadline || s.rfp.detectedDeadline}` : null,
    '',
    `SOURCE TEXT (${source ? source.from : 'saved details only: the page could not be read'}):`,
    source ? source.text : storedText(lead) || '(nothing saved)',
  ]
    .filter((line) => line !== null)
    .join('\n');
}

const squash = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const cleanText = (value, max) => {
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  return text ? text.slice(0, max) : null;
};

/**
 * The answer checked and tidied, or null when it is unusable.
 * A quote not found in what was read is dropped; unknown service keys are refused.
 */
function cleanBrief(answer, { sourceText = '' } = {}) {
  if (!answer || typeof answer !== 'object') return null;
  const description = cleanText(answer.description, MAX_DESCRIPTION);
  if (!description) return null;
  const service = answer.service === null || answer.service === undefined ? null : PROJECT_LOBS.includes(answer.service) ? answer.service : undefined;
  if (service === undefined) return null;
  const alsoServices = (Array.isArray(answer.alsoServices) ? answer.alsoServices : [])
    .filter((lob) => PROJECT_LOBS.includes(lob) && lob !== service)
    .filter((lob, i, all) => all.indexOf(lob) === i)
    .slice(0, 2);
  const scope = (Array.isArray(answer.scope) ? answer.scope : []).map((item) => cleanText(item, MAX_ITEM)).filter(Boolean).slice(0, MAX_SCOPE);
  const quote = cleanText(answer.quote, 300);
  return {
    version: VERSION,
    service,
    alsoServices,
    serviceReason: cleanText(answer.serviceReason, 400),
    headline: cleanText(answer.headline, 120),
    description,
    scope,
    detail: DETAIL.has(answer.detail) ? answer.detail : 'brief',
    quote: quote && squash(sourceText).includes(squash(quote)) ? quote : null,
  };
}

/** Whether an opportunity is due a brief: listed on the dashboard, not a hiring or sales lead, none yet. */
function needsBrief(lead, { force = false } = {}) {
  const s = lead.signals || {};
  if (s.leadType === 'inbound_form' || isSalesLead(lead) || HIRING_LOBS.has(lead.lob)) return false;
  if (!shownInMainList(lead, checkIcp(lead))) return false;
  return force || !s.requirementBrief || (s.requirementBrief.version || 0) < VERSION;
}

/**
 * The lead's new fields once a brief is saved: the brief in signals, and the
 * service when the agent chose another one (the scan's choice is kept as
 * previousLob). Hiring leads and "no Amzur service" answers keep their service.
 */
function applyBrief(lead, brief, { by = 'Claude (in chat)', now = new Date() } = {}) {
  const s = lead.signals || {};
  const refile = brief.service && brief.service !== lead.lob && !HIRING_LOBS.has(lead.lob);
  const saved = { ...brief, by, at: now.toISOString(), ...(refile ? { previousLob: lead.lob } : {}) };
  return {
    ...(refile ? { lob: brief.service, recommendedService: LOB_SERVICES[brief.service] } : {}),
    signals: { ...s, requirementBrief: saved },
  };
}

module.exports = { PROMPT, VERSION, PROJECT_LOBS, HIRING_LOBS, modelInput, cleanBrief, needsBrief, applyBrief, readSource };
