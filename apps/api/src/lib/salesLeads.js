// Leads the sales team adds by hand after meeting someone and pitching
// Amzur's services (user, 2026-12-15: "if they randomly meets someone and had
// a conversation and pitch the services"). Each one keeps who they met,
// where, what was pitched and the conversation notes (team notes in the
// activity log). "Ask for next steps" records a request; Claude answers it in
// chat (scripts/next-steps-in-chat.js), as for "Can Amzur apply?": there is no
// AI API budget.
//
// Sales leads have their own dashboard page (/dashboard/sales). They are kept
// out of the found-opportunity lists, and every automatic job (scans, deploy
// cleanups, look-ups, alerts, eligibility) leaves them alone.

const SALES_LEAD = 'sales_meeting';

const MET_AT = ['Meeting', 'Event / conference', 'Phone or video call', 'Referral', 'Other'];

/** A lead added by the sales team after a conversation. */
function isSalesLead(lead) {
  return !!(lead && lead.signals && lead.signals.leadType === SALES_LEAD);
}

const text = (value, max = 200) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);
const longText = (value, max = 4000) => String(value == null ? '' : value).replace(/\r\n/g, '\n').trim().slice(0, max);

function cleanUrl(value) {
  const raw = text(value, 300);
  if (!raw) return null;
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(withScheme);
    return /\./.test(url.hostname) ? url.toString() : null;
  } catch {
    return null;
  }
}

function cleanDate(value, now = new Date()) {
  const raw = text(value, 40);
  const date = raw ? new Date(raw) : now;
  if (Number.isNaN(date.getTime())) return now.toISOString().slice(0, 10);
  // Not in the future: a meeting that already happened.
  return (date > now ? now : date).toISOString().slice(0, 10);
}

// No limit that matters: anyone they met at the company (user, 2026-12-15:
// "we should not limit number people they meet").
const MAX_PEOPLE = 50;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * One person met, from the form. Returns null when every field is empty.
 * @returns {{ error: string } | { person: object|null }}
 */
function cleanPerson(raw = {}) {
  const p = raw && typeof raw === 'object' ? raw : {};
  const email = text(p.email, 160);
  if (email && !EMAIL.test(email)) return { error: `The email address “${email}” doesn’t look right.` };
  const person = {
    name: text(p.name, 100) || null,
    title: text(p.title, 120) || null,
    email: email || null,
    phone: text(p.phone, 40) || null,
    linkedinUrl: cleanUrl(p.linkedinUrl),
  };
  return { person: Object.values(person).some(Boolean) ? person : null };
}

/**
 * Everyone in the form: body.people (any number), or the older single-person fields.
 * @returns {{ error: string } | { people: object[] }}
 */
function cleanPeople(body = {}) {
  const raw = Array.isArray(body.people)
    ? body.people
    : [{ name: body.personName, title: body.personTitle, email: body.email, phone: body.phone, linkedinUrl: body.linkedinUrl }];
  const people = [];
  for (const entry of raw.slice(0, MAX_PEOPLE)) {
    const cleaned = cleanPerson(entry);
    if (cleaned.error) return { error: cleaned.error };
    if (cleaned.person) people.push(cleaned.person);
  }
  return { people };
}

/** The people met at the lead's company (older leads kept one, as sales.person). */
function peopleOf(lead) {
  const sales = (lead && lead.signals && lead.signals.sales) || {};
  if (Array.isArray(sales.people)) return sales.people;
  return sales.person && Object.values(sales.person).some(Boolean) ? [sales.person] : [];
}

/**
 * The lead to save from the "Add lead" form.
 * @param {object} body the form
 * @param {{ email: string, name?: string }} user who is adding it
 * @param {{ lobs: string[], now?: Date }} options the services Amzur offers (lob codes)
 * @returns {{ error: string } | { data: object }}
 */
function buildSalesLead(body = {}, user, { lobs = [], statuses = [], now = new Date() } = {}) {
  const company = text(body.company, 120);
  if (!company) return { error: 'Enter the company name.' };
  const notes = longText(body.notes, 4000);
  if (notes.length < 10) return { error: 'Write a few lines about the conversation: what they need and what you pitched.' };
  const met = cleanPeople(body);
  if (met.error) return { error: met.error };
  const lob = lobs.includes(body.lob) ? body.lob : null;
  const metAt = MET_AT.includes(body.metAt) ? body.metAt : 'Other';
  const leadStatus = statuses.includes(body.leadStatus) ? body.leadStatus : null;
  const at = now.toISOString();
  const who = user.name || user.email;
  const sales = {
    people: met.people,
    metAt,
    metWhere: text(body.metWhere, 160) || null,
    metOn: cleanDate(body.metOn, now),
    addedBy: who,
    addedByEmail: user.email,
    addedAt: at,
  };
  const location = text(body.location, 120) || null;
  return {
    data: {
      companyName: company,
      website: cleanUrl(body.website),
      hq: location,
      industry: text(body.industry, 80) || null,
      lob,
      intentSignal: `Met by ${who}${sales.metWhere ? ` at ${sales.metWhere}` : ''}`,
      source: 'Sales team',
      leadScore: null,
      signals: {
        leadType: SALES_LEAD,
        // Added by hand: the scan's rules (regions, size, job boards) don't apply.
        addedManually: true,
        sales,
        location,
        postedAt: new Date(`${sales.metOn}T12:00:00Z`).toISOString(),
        // Nothing for the automatic look-ups to fill in.
        postedAtChecked: true,
        requirementChecked: true,
        companyChecked: true,
        // They have met: the follow-up controls (status, call) apply at once.
        workflow: {
          status: 'new',
          verified: true,
          verifiedBy: who,
          verifiedByEmail: user.email,
          verifiedAt: at,
          ...(leadStatus ? { leadStatus, leadStatusBy: who, leadStatusAt: at } : {}),
          updatedAt: at,
        },
        activity: [
          { type: 'sales_lead', detail: `Added after ${metAt === 'Other' ? 'a conversation' : `a ${metAt.toLowerCase()}`}`, by: user.email, name: user.name, at },
          { type: 'note', detail: notes, by: user.email, name: user.name, at },
        ],
      },
    },
  };
}

/** The team's notes, oldest first. */
function conversation(lead) {
  const activity = (lead.signals && Array.isArray(lead.signals.activity) && lead.signals.activity) || [];
  return activity.filter((entry) => entry && entry.type === 'note' && /@/.test(entry.by || ''));
}

/**
 * Where the lead's next-steps request stands: 'none' (never asked), 'asked'
 * (waiting for Claude), 'ready' (suggestions saved, nothing new since),
 * 'outdated' (notes added after the suggestions).
 */
function nextStepsStatus(lead) {
  const ns = (lead.signals && lead.signals.nextSteps) || {};
  const asked = ns.request && ns.request.at ? new Date(ns.request.at).getTime() : 0;
  const answered = ns.suggestions && ns.suggestions.at ? new Date(ns.suggestions.at).getTime() : 0;
  if (asked > answered) return 'asked';
  if (!answered) return 'none';
  const latestNote = Math.max(0, ...conversation(lead).map((note) => new Date(note.at).getTime()));
  return latestNote > answered ? 'outdated' : 'ready';
}

const CHANNELS = ['Email', 'LinkedIn', 'Call', 'Meeting', 'WhatsApp'];

/**
 * Claude's suggestions, checked and trimmed before they are saved.
 * @returns {{ error: string } | { suggestions: object }}
 */
function cleanSuggestions(answer, now = new Date()) {
  if (!answer || typeof answer !== 'object') return { error: 'no answer' };
  const summary = longText(answer.summary, 600);
  const steps = (Array.isArray(answer.steps) ? answer.steps : [])
    .map((step) => ({ title: text(step && step.title, 140), detail: longText(step && step.detail, 600), when: text(step && step.when, 60) || null }))
    .filter((step) => step.title)
    .slice(0, 6);
  if (!summary || !steps.length) return { error: 'a summary and at least one step are needed' };
  const m = answer.message && typeof answer.message === 'object' ? answer.message : null;
  const message = m && longText(m.body, 3000)
    ? { channel: CHANNELS.includes(m.channel) ? m.channel : 'Email', subject: text(m.subject, 160) || null, body: longText(m.body, 3000) }
    : null;
  const list = (value, max) => (Array.isArray(value) ? value : []).map((item) => text(item, 300)).filter(Boolean).slice(0, max);
  return {
    suggestions: {
      at: now.toISOString(),
      by: 'Claude (in chat)',
      summary,
      steps,
      message,
      questions: list(answer.questions, 6),
      watchOuts: list(answer.watchOuts, 4),
    },
  };
}

module.exports = { SALES_LEAD, MET_AT, MAX_PEOPLE, isSalesLead, cleanPerson, cleanPeople, peopleOf, buildSalesLead, conversation, nextStepsStatus, cleanSuggestions, CHANNELS };
