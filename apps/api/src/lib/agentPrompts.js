// "Ask an agent" chat on the dashboard (user, 2026-12-28): pick one of the
// agents / manual checks, ask a question, and the dashboard builds the prompt to
// paste into the person's own Claude chat. No AI API is called (no budget:
// user chose "Copy to my Claude chat (free)"). This file lists the agents and
// builds each one's prompt from the opportunity's saved data and source text.
// CommonJS for scripts and tests.
const { LOB_SERVICES } = require('../config/lobServices');
const eligibility = require('./eligibilityAgent');
const requirement = require('./requirementAgent');
const { promptFor: nextStepsPrompt } = require('./nextStepsPrompt');
const { isSalesLead } = require('./salesLeads');

const MAX_SOURCE = 12000;
const MAX_LIST = 150;

/** The agents in the dropdown. needs: 'lead' (one opportunity), 'rfp', 'sales' or null (optional). */
const AGENTS = [
  { key: 'ask', name: 'Ask about opportunities', needs: null, saves: false, description: 'Any question about the dashboard’s opportunities, or about one opportunity when picked.' },
  { key: 'requirement', name: 'Requirement agent', needs: 'lead', saves: true, description: 'What the buyer wants, in plain words, and which Amzur service it is for. The answer can be saved under "What they need".' },
  { key: 'eligibility', name: 'Can Amzur apply? (eligibility)', needs: 'lead', saves: false, description: 'Checks the opportunity, timing, buyer, service, vendor requirements and contact, quoting the source.' },
  { key: 'rfpFee', name: 'RFP fee check', needs: 'rfp', saves: false, description: 'Finds the buyer’s full RFP document and checks for an application fee, paid documents or a bid bond.' },
  { key: 'outreach', name: 'Outreach messages', needs: 'lead', saves: false, description: 'A personalised outreach sequence (LinkedIn, email, call) for this opportunity.' },
  { key: 'nextSteps', name: 'Next steps (sales leads)', needs: 'sales', saves: false, description: 'What to do next with someone the sales team met.' },
];
const AGENT_KEYS = new Set(AGENTS.map((agent) => agent.key));

const RFP_FEE_INSTRUCTIONS = `You are Amzur's RFP fee checker. Amzur only applies to RFPs that are free to apply for (team rule, 2026-12-19 and 2026-12-21).
Find the buyer's own full RFP document (its procurement page, bid portal notice or attached PDF), not just a listing site's summary: search the web for it using the buyer, title and solicitation number below. Read the whole document and any addenda.
Money to apply rules it out: an application / bid / tender / registration fee, RFP documents that must be bought, or a bid bond / bid security / proposal guarantee / bid deposit / earnest money every bidder must give. Not counted: performance or payment bonds the winner gives after the award, insurance the winner needs, fees the system being bought has to handle (permit fees, student fees), and "bond not required / may be requested".
Also note anything else that would stop Amzur bidding: a mandatory pre-bid meeting (and whether it has passed), a set-aside Amzur doesn't hold (8(a), MBE, WOSB, SDVOSB, HUBZone), in-state office or registration requirements, paid vendor registration.
Answer with: a label ("Free to apply", "Fee to apply: <amount>" or "Fee not confirmed"), the reason in one or two sentences with a short quote from the document, the document's link, and any other blockers. If you can't reach the full document, say "Fee not confirmed" and why (login portal, not posted).`;

const OUTREACH_INSTRUCTIONS = `You are writing Amzur Technologies' outreach to this opportunity. Write a short sequence: Day 1 LinkedIn connection note (under 300 characters), Day 2 email, Day 5 follow-up email, Day 9 call talking points, Day 14 final email.
Personalise every message to what the source says the buyer needs; refer to the specific requirement, not generic IT services. Pitch the one Amzur service that fits. Plain, warm, short (emails under 120 words), one clear ask each.
Don't invent facts, results, client names or case studies; if you mention past work, keep it general unless a case study is given below. If the opportunity is a newly appointed C-level person, the first email is congratulations only, with no pitch.
For RFPs, the way in is the procurement contact and the response itself: suggest a short note to the contact (questions, intent to bid) rather than a sales pitch.`;

const ASK_INSTRUCTIONS = `You are the assistant for Amzur Technologies' lead engine dashboard. Answer the question using the opportunities below (and the one opportunity's full details when given). Be specific and short: name the companies, deadlines and services; say when the data doesn't answer the question. "Opportunity" is the team's word for what the dashboard finds; a "lead" is one the team has met.`;

const clip = (text, max) => {
  const value = String(text || '');
  return value.length > max ? `${value.slice(0, max)}…` : value;
};

/** One line per dashboard opportunity, for the general agent. */
function opportunityLine(lead) {
  const s = lead.signals || {};
  const rfp = s.rfp || {};
  const deadline = rfp.deadline || rfp.detectedDeadline;
  const fee = rfp.applicationFee ? 'fee to apply' : rfp.freeToApply ? 'free to apply' : s.rfp ? 'fee not confirmed' : null;
  return [
    lead.companyName,
    LOB_SERVICES[lead.lob] || lead.lob || 'service to be confirmed',
    s.leadType || (s.rfp ? 'rfp' : 'signal'),
    s.requirementBrief?.headline || s.requirement?.headline || s.sourceTitle || lead.intentSignal || '',
    deadline ? `due ${deadline}` : null,
    fee,
    s.location || lead.hq || s.geography || null,
    typeof lead.leadScore === 'number' ? `score ${lead.leadScore}` : null,
    s.workflow?.status ? `status ${s.workflow.status}` : null,
  ]
    .filter(Boolean)
    .map((part) => clip(part, 140))
    .join(' | ');
}

/** The saved facts of one opportunity, for any agent. */
function leadDetails(lead) {
  const s = lead.signals || {};
  const brief = s.requirementBrief;
  return [
    `Opportunity: ${lead.companyName}`,
    `Service on the dashboard: ${LOB_SERVICES[lead.lob] || lead.lob || 'not set'}`,
    `Location: ${s.location || lead.hq || s.geography || 'unknown'}`,
    lead.industry && `Industry: ${lead.industry}`,
    lead.employees && `Employees: ${lead.employees}`,
    `Source title: ${s.sourceTitle || ''}`,
    `Source link: ${s.tavilyUrl || s.articleUrl || ''}`,
    s.postedAt && `Posted: ${String(s.postedAt).slice(0, 10)}`,
    s.rfp && (s.rfp.deadline || s.rfp.detectedDeadline) && `Deadline: ${s.rfp.deadline || s.rfp.detectedDeadline}`,
    brief && `Requirement (agent): ${brief.description}`,
    !brief && s.requirement?.summary && `Requirement (copied from the source): ${s.requirement.summary}`,
    s.eligibility?.summary && `Eligibility check: ${s.eligibility.verdict} – ${s.eligibility.summary}`,
    s.rfp?.freeToApply && `Fee check: free to apply – ${s.rfp.freeToApply.reason}`,
    s.rfp?.feeCheck && !s.rfp.freeToApply && `Fee check: ${s.rfp.feeCheck.reason}`,
    s.workflow?.status && `Team status: ${s.workflow.status}${s.workflow.owner ? `, owner ${s.workflow.owner}` : ''}`,
  ]
    .filter(Boolean)
    .join('\n');
}

const sourceBlock = (lead, source) =>
  `SOURCE TEXT (${source ? source.from : 'saved details only: the page could not be read'}):\n${source ? clip(source.text, MAX_SOURCE) : eligibility.storedText(lead) || '(nothing saved)'}`;

const questionBlock = (question) => (String(question || '').trim() ? `\n\nTHE TEAM'S QUESTION:\n${String(question).trim().slice(0, 2000)}` : '');

/** Why an agent can't run for this choice, or null. */
function unavailableReason(key, lead) {
  const agent = AGENTS.find((a) => a.key === key);
  if (!agent) return 'Unknown agent';
  if (agent.needs && !lead) return `Pick an opportunity first: the ${agent.name} works on one opportunity.`;
  if (agent.needs === 'rfp' && !lead.signals?.rfp) return `${lead.companyName} isn’t an RFP, so there is no fee to check.`;
  if (agent.needs === 'sales' && !isSalesLead(lead)) return `${lead.companyName} isn’t a sales lead: next steps are for people the sales team met.`;
  return null;
}

/**
 * The prompt to paste into Claude.
 * @param {{ key: string, lead?: object|null, leads?: object[], question?: string, source?: {text: string, from: string}|null, today?: string }} input
 */
function buildPrompt({ key, lead = null, leads = [], question = '', source = null, today = new Date().toISOString().slice(0, 10) }) {
  const problem = unavailableReason(key, lead);
  if (problem) return { error: problem };
  const ask = questionBlock(question);
  let prompt;
  if (key === 'ask') {
    const list = leads.slice(0, MAX_LIST).map((l, i) => `${i + 1}. ${opportunityLine(l)}`).join('\n');
    prompt = `${ASK_INSTRUCTIONS}\n\nToday: ${today}\n\nOPPORTUNITIES ON THE DASHBOARD (${leads.length}${leads.length > MAX_LIST ? `, first ${MAX_LIST} shown` : ''}):\n${list || '(none)'}${
      lead ? `\n\nTHE OPPORTUNITY ASKED ABOUT:\n${leadDetails(lead)}\n\n${sourceBlock(lead, source)}` : ''
    }${ask || '\n\nTHE TEAM\'S QUESTION:\n(none given: summarise what needs attention this week)'}`;
  } else if (key === 'requirement') {
    prompt = `${requirement.PROMPT}\n\n${requirement.modelInput({ lead, source })}${ask}`;
  } else if (key === 'eligibility') {
    const rules = eligibility.ruleFindings(lead, Date.parse(`${today}T12:00:00Z`) || Date.now());
    prompt = `${eligibility.PROMPT}\n\n${eligibility.modelInput({ lead, source, rules, today })}${ask}\n\nAfter the JSON, add two plain sentences for the team.`;
  } else if (key === 'rfpFee') {
    prompt = `${RFP_FEE_INSTRUCTIONS}\n\nToday: ${today}\n\n${leadDetails(lead)}\n\n${sourceBlock(lead, source)}${ask}`;
  } else if (key === 'outreach') {
    prompt = `${OUTREACH_INSTRUCTIONS}\n\n${eligibility.AMZUR_PROFILE}\n\n${leadDetails(lead)}\n\n${sourceBlock(lead, source)}${ask}`;
  } else if (key === 'nextSteps') {
    prompt = `${nextStepsPrompt(lead)}${ask}`;
  }
  return { prompt };
}

module.exports = { AGENTS, AGENT_KEYS, buildPrompt, unavailableReason, opportunityLine, leadDetails, RFP_FEE_INSTRUCTIONS };
