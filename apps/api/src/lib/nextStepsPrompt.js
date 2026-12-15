// The "Get next steps" prompt for a sales lead, shared by the lead page
// ("Get next steps with Claude": copy the prompt into a Claude chat, paste the
// answer back; no API cost, user 2026-12-15) and scripts/next-steps-in-chat.js.
const { conversation, peopleOf, cleanSuggestions } = require('./salesLeads');
const { LOB_SERVICES } = require('../config/lobServices');

const INSTRUCTIONS = `You are helping Amzur Technologies' sales team decide what to do next with someone they met and pitched to.
Amzur is a US technology services company (a US small business). It delivers: NetSuite ERP implementation, integration and support (NetSuite is the only ERP it works on); cloud migration and managed cloud (AWS, Azure); AI services (LLM apps, agents, RAG, ML) and data engineering; application development (web and mobile apps, not websites); legacy modernization (VB6, Oracle Forms, old Java / .NET to modern stacks); process automation / RPA; extended and offshore teams; and IT staffing (contract IT people, USA). It does NOT offer cybersecurity, Salesforce, SAP or other ERPs, Shopify, low-code, websites or hardware.

Read the whole conversation (notes are oldest first; the latest note is where things stand now). Base everything on what was actually said. Don't invent facts about the people, their company or Amzur's past projects; where something is unknown, make finding it out a step or a question.

Keep it short: a salesperson should read it in under a minute (user, 2026-12-15). Plain words, no repetition between the parts, no explaining why a step matters unless it isn't obvious. If the record looks incomplete or odd, say so once in watchOuts, in a few words; don't build the steps around it.

Return JSON:
- summary: ONE sentence (at most 25 words) on where things stand.
- steps: 2-3 next steps in order, each { "title": short action (at most 8 words), "detail": one sentence (at most 20 words) on exactly what to do or send, "when": e.g. "Today", "Within 2 days", "Before the next call", "In 2 weeks" }.
- message: the follow-up to send now, { "channel": "Email" | "LinkedIn" | "Call" | "WhatsApp", "subject": for email, else null, "body": written as the salesperson to the main person met, at most 80 words, referring to what was discussed, ending with one clear ask }. For a call, the body is 3 short talking points.
- questions: 3 short questions for the next conversation to qualify the need (budget, timeline, decision makers, current systems, pain).
- watchOuts: 0-2 short risks (e.g. they asked for a service Amzur doesn't offer, no decision maker yet).`;

/** The facts and conversation Claude reads for one sales lead. */
function factsFor(lead) {
  const s = lead.signals || {};
  const sales = s.sales || {};
  return {
    facts: {
      company: lead.companyName,
      website: lead.website,
      location: lead.hq,
      industry: lead.industry,
      servicePitched: (lead.lob && LOB_SERVICES[lead.lob]) || 'Not chosen',
      // Name and title only: email addresses and phone numbers stay out of the copied prompt.
      people: peopleOf(lead).map((person) => ({ name: person.name || null, title: person.title || null })),
      met: { how: sales.metAt, where: sales.metWhere, on: sales.metOn, by: sales.addedBy },
      leadStatus: s.workflow?.leadStatus || null,
      previousSuggestions: s.nextSteps?.suggestions ? { at: s.nextSteps.suggestions.at, summary: s.nextSteps.suggestions.summary } : null,
    },
    conversation: conversation(lead).map((note) => ({ at: note.at, by: note.name || note.by, note: note.detail })),
  };
}

const ANSWER_SHAPE = {
  summary: '...',
  steps: [{ title: '...', detail: '...', when: '...' }],
  message: { channel: 'Email', subject: '...', body: '...' },
  questions: ['...'],
  watchOuts: ['...'],
};

/** The whole prompt to paste into a Claude chat. */
function promptFor(lead, now = new Date()) {
  const { facts, conversation: notes } = factsFor(lead);
  return [
    INSTRUCTIONS,
    '',
    `Today is ${now.toISOString().slice(0, 10)}.`,
    '',
    'The facts:',
    JSON.stringify(facts, null, 2),
    '',
    'The conversation notes (oldest first):',
    notes.length ? JSON.stringify(notes, null, 2) : '(no notes yet)',
    '',
    'Answer with ONLY the JSON object below, filled in: no other text before or after it, so it can be pasted back into the dashboard.',
    JSON.stringify(ANSWER_SHAPE, null, 2),
  ].join('\n');
}

/** Reads Claude's pasted answer: the JSON object, with or without ``` fences or text around it. */
function parsePastedAnswer(text) {
  const raw = String(text || '').trim();
  if (!raw) return { error: "Paste Claude's answer first." };
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0) return { error: "That doesn't look like Claude's answer: no { ... } found. Copy Claude's whole reply and paste it again." };
  let answer;
  try {
    if (end <= start) throw new Error('cut off');
    answer = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return { error: "The answer couldn't be read (it may be cut off). Copy Claude's whole reply, using the copy button under it, and paste it again." };
  }
  const cleaned = cleanSuggestions(answer);
  if (cleaned.error) return { error: `The answer is missing parts: ${cleaned.error}.` };
  return cleaned;
}

module.exports = { INSTRUCTIONS, factsFor, promptFor, parsePastedAnswer };
