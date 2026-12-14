// The "IT Staffing – Final ICP Scoring Model" (user, 2026-12-14), for IT
// Staffing leads only; every other service keeps lib/leadScore.js.
//
//   Hiring intent                25  contract role 10, several openings for one role 5, urgent 5, ongoing hiring 5
//   External staffing / vendor   25  accepts staffing vendors 10, external contractors 5, dedicated team 5, supplier registration 5
//   Technical role & service     25  skills Amzur supplies 10, IT role 5, several technologies 5, senior / specialised 5
//   Company profile & geography  15  USA 5, company size 5, active technology / software operations 5
//   Opportunity recency          10  0-7 days 10, 8-14 days 7, 15-30 days 4, older 0
//
// 80-100 High Priority, 60-79 Qualified, 40-59 Potential, 0-39 Low Priority.
// Rules from the model: evidence only, 0 for anything unverified; industry and
// contact don't count (contact has its own score); a contract role alone is no
// vendor intent; a signal counts once; a direct hire is never a strong
// opportunity; "no agencies" disqualifies.
// Agreed with the user: "ongoing hiring" is 3+ different IT roles open at once;
// size is our IT Staffing band (50-3,000 employees); marketing can tick "Vendor
// use confirmed", which earns the 10 points for accepting staffing vendors.
// CommonJS so scripts and tests can use it.
const { contractPosting, leadPosting, staffingPlatformRole, isItRole, securityStaffingRole } = require('./staffing');
const { statedVacancies, urgentWording } = require('./hiringSignals');
const { softwareCompanyReason } = require('./techCompany');
const { cleanJobTitle } = require('./jobIntent');
const { normalizeRegion } = require('./geography');
const { icpRules } = require('./icp');

const ONGOING_ROLES = 3;
const DIRECT_HIRE_CAP = 39;

const CLASSES = [
  { min: 80, key: 'high', label: 'High Priority', action: 'Immediate sales review' },
  { min: 60, key: 'qualified', label: 'Qualified', action: 'Marketing verification' },
  { min: 40, key: 'potential', label: 'Potential', action: 'Further research' },
  { min: 0, key: 'low', label: 'Low Priority', action: 'Deprioritise' },
];
const classify = (score) => {
  const { key, label, action } = CLASSES.find((c) => score >= c.min);
  return { key, label, action };
};

// Vendor wording lib/hiringType.js finds in the posting: a programme for outside
// contractors is the second signal, everything else says vendors are accepted.
const CONTINGENT = new Set(['Staff / resource augmentation', 'MSP / VMS / contingent workforce program']);

// The role families Amzur supplies (the IT Staffing slide and Amzur's IT job ad,
// 2026-12-11): software, QA, data, DevOps / cloud, AI, business analysis, IT project management.
const AMZUR_SKILL_TITLE =
  /\b(software|full[- ]?stack|front[- ]?end|back[- ]?end|web|mobile|application|developer|programmer|qa|quality (assurance|engineer\w*)|test automation|sdet|data|analytics|devops|sre|site reliability|cloud|platform|ai|ml|machine learning|llm|business (systems? )?analy(st|sis)|(it|technical) (project|program) manager)\b/i;
const SENIOR_TITLE = /\b(senior|sr|lead|principal|staff|architect|specialist|expert)\b/i;
const YEARS = /\b([5-9]|1\d)\+?\s*(-\s*\d+\s*)?(or more )?years\b(?=.{0,60}\bexperience)/i;
// The team hiring builds technology ("Team: Engineering"), or the posting says so.
const TECH_TEAM = /\b(engineering|software|product|platform|technology|development|data|devops|r&d)\b/i;
const TECH_TEAM_TEXT = /\bour (\w+ )?(engineering|product|platform|development|software|data) (team|organi[sz]ation|group|practice)\b/i;

const item = (label, max, earned, evidence) => ({ label, max, points: earned ? max : 0, evidence: earned ? evidence || null : null });
const category = (label, max, signals) => ({ label, max, points: signals.reduce((sum, s) => sum + s.points, 0), signals });
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function recency(signals, now) {
  const at = signals.postedAt ? new Date(signals.postedAt).getTime() : NaN;
  if (!Number.isFinite(at)) return { label: 'Posting date unknown', max: 10, points: 0, evidence: null };
  const days = Math.max(0, Math.floor((now - at) / 86400000));
  const points = days <= 7 ? 10 : days <= 14 ? 7 : days <= 30 ? 4 : 0;
  return { label: `Posted ${plural(days, 'day')} ago`, max: 10, points, evidence: null };
}

/**
 * @param {object} lead an IT Staffing lead
 * @param {object} icp checkIcp(lead)
 * @returns {{ score: number, breakdown: { label: string, points: number, max: number, signals: object[] }[],
 *   classification: { key: string, label: string, action: string }, note: string | null, contactScore: object }}
 */
function scoreStaffing(lead, icp, now = Date.now()) {
  const s = lead.signals && typeof lead.signals === 'object' ? lead.signals : {};
  const posting = leadPosting(lead);
  const title = cleanJobTitle(posting.title || '', lead.companyName || '').trim();
  const text = `${title}. ${posting.text || ''}`;
  const hiring = s.hiringType || {};
  const found = hiring.staffingSignals || {};
  const board = s.openItRoles || {};
  const workflow = s.workflow || {};
  const stack = (s.requirement && s.requirement.stack) || [];
  const asked = s.leadType === 'linkedin_post';

  // 1. Hiring intent
  const contract = ['unclear', 'external_staffing', 'direct_contract'].includes(hiring.type) || contractPosting(posting);
  const same = board.sameRole && board.sameRole.positions >= 2 ? board.sameRole : null;
  const vacancies = statedVacancies(text);
  const urgent = urgentWording(text) || found.urgent || (board.urgentRoles > 0 ? board.urgentWording : null);
  const intent = category('Hiring intent', 25, [
    item('Contract / temporary / contingent IT role', 10, contract, title),
    item('Several openings for the same role', 5, !!same || !!vacancies, same ? `${same.positions} × ${same.title}` : vacancies ? `${vacancies} openings` : null),
    item('Urgent hiring / immediate joining', 5, !!urgent, `"${urgent}"`),
    item('Repeated or ongoing hiring', 5, board.itRoles >= ONGOING_ROLES, `${board.itRoles} different IT roles open`),
  ]);

  // 2. External staffing / vendor intent. The contract role itself doesn't count here.
  const wording = hiring.vendorSignals || [];
  const accepts = wording.find((label) => !CONTINGENT.has(label));
  const outside = wording.find((label) => CONTINGENT.has(label));
  const confirmed = !!workflow.vendorConfirmed;
  const confirmedBy = `Confirmed by ${workflow.vendorConfirmedBy || 'marketing'}`;
  const vendor = category('External staffing / vendor intent', 25, [
    item('Accepts staffing agencies / third-party vendors', 10, confirmed || asked || !!accepts, accepts || (confirmed ? confirmedBy : 'Asked publicly on LinkedIn for a provider')),
    // Another role on their board with vendor wording counts here, once.
    item('External contractors or contingent workforce', 5, !!outside || (!accepts && board.vendorRoles > 0), outside || `${plural(board.vendorRoles, 'other role')} on their job board: ${board.outsideHelp}`),
    item('Dedicated engineering / extended team needed', 5, !!(found.dedicatedTeam || dedicatedTeam(text)), `"${found.dedicatedTeam || dedicatedTeam(text)}"`),
    item('Vendor registration / supplier onboarding', 5, !!(found.supplierRegistration || supplierRegistration(text)), `"${found.supplierRegistration || supplierRegistration(text)}"`),
  ]);

  // 3. Technical role and service match
  const security = securityStaffingRole(title);
  const skills = staffingPlatformRole({ title, text }) || security || AMZUR_SKILL_TITLE.test(title) || stack.length > 0;
  const seniorTitle = SENIOR_TITLE.exec(title);
  const years = YEARS.exec(posting.text || '');
  const role = category('Technical role & service match', 25, [
    item('Skills match what Amzur supplies', 10, skills, stack.length ? stack.slice(0, 4).join(', ') : title),
    item('IT / engineering position', 5, security || isItRole(title, posting.text), title),
    item('Several technologies or skill sets', 5, stack.length >= 2, plural(stack.length, 'technology').replace('technologys', 'technologies')),
    item('Senior / specialised role', 5, !!(seniorTitle || years), seniorTitle ? title : years && `${years[0]} of experience`),
  ]);

  // 4. Company profile and geography
  const size = icp && icp.checks && icp.checks.size;
  const team = ((s.requirement && s.requirement.facts) || []).find((f) => f && /^(team|department)$/i.test(f.label || '') && TECH_TEAM.test(f.value || '') && !/information technology/i.test(f.value));
  const ourTeam = TECH_TEAM_TEXT.exec(posting.text || '');
  const software = softwareCompanyReason(lead);
  const company = category('Company profile & geography', 15, [
    item('Located in the USA', 5, normalizeRegion(s.geography) === 'USA', s.location || 'USA'),
    item('Suitable company size', 5, !!size && size.status === 'match', size && size.reason),
    item('Active technology / software development', 5, !!(team || ourTeam || software), team ? `${team.value} team` : ourTeam ? `"${ourTeam[0]}"` : software),
  ]);

  // 5. Recency
  const recent = category('Opportunity recency', 10, [recency(s, now)]);

  const breakdown = [intent, vendor, role, company, recent];
  let score = breakdown.reduce((sum, c) => sum + c.points, 0);
  let note = null;
  const refusal = board.agencyNotice;
  if (refusal && !confirmed) {
    score = 0;
    note = `Disqualified: the posting refuses agencies ("${String(refusal).slice(0, 120)}")`;
  } else if (['direct_contract', 'direct_permanent'].includes(hiring.type) && vendor.points === 0 && score > DIRECT_HIRE_CAP) {
    score = DIRECT_HIRE_CAP;
    note = `Held at ${DIRECT_HIRE_CAP}: they hire directly, with no sign of staffing vendors`;
  }
  return { score, breakdown, classification: classify(score), note, contactScore: contactScore(lead) };
}

// "We need a dedicated development team", not "work with the extended team".
const DEDICATED =
  /\b(looking for|need(s|ing)?|seeking|want(s|ing)?|require[sd]?|build(ing)? (out )?|hir(e|ing))\s+(an? |our |the )?([\w-]+ ){0,2}?(dedicated|extended|augmented|outsourced|offshore|nearshore)\s+([\w-]+ ){0,2}?team\b/i;
const dedicatedTeam = (text) => (DEDICATED.exec(String(text || '')) || [null])[0];
// An invitation to suppliers, not a duty of the job ("manage vendor onboarding").
const REGISTRATION =
  /\b((become|register (as|to become)|apply to (be|become)) (an? )?((approved|preferred|registered) )?(vendor|supplier|staffing partner)|(vendor|supplier) registration (form|portal|page|is open)|prospective (vendors|suppliers)|(join|apply to) our (approved |preferred )?(vendor|supplier) (list|network|program))\b/i;
const supplierRegistration = (text) => (REGISTRATION.exec(String(text || '')) || [null])[0];

/** Signals only the whole posting shows, kept when it's read (the lead stores an excerpt). */
function staffingSignals(text) {
  return { urgent: urgentWording(text), dedicatedTeam: dedicatedTeam(text), supplierRegistration: supplierRegistration(text) };
}

// Contact readiness (separate score): the best single person found.
const DECISION_TITLE = /\b(director|head|chief|vp|vice president)\b.{0,30}\b(ta|talent|recruiting|engineering|technology|it|procurement|sourcing)\b/i;
const RELEVANT_TITLE =
  /\b(cto|cio|engineer(ing)?|technology|technical|information technology|it|software|product|data|platform|devops|ta|talent|recruit(er|ing|ment)|hiring|people|hr|human resources|procurement|purchasing|sourcing|vendor)\b/i;

function contactScore(lead) {
  const apollo = (lead.signals && lead.signals.apollo) || {};
  const revealed = apollo.contacts || [];
  const people = [...revealed, ...(apollo.candidates || []).filter((c) => !revealed.some((r) => r.id && r.id === c.id))];
  const role = icpRules('Staffing').role;
  const scored = people.map((person) => {
    const title = person.title || '';
    const breakdown = [
      item('Decision-maker identified', 30, role.test(title) || DECISION_TITLE.test(title), title),
      item('Relevant job title', 25, /\bchief (technology|technical|information|product|data|people) officer\b/i.test(title) || RELEVANT_TITLE.test(title), title),
      // Found means we hold it: Apollo saying it has one isn't enough until it's revealed.
      item('Professional email found', 20, !!person.email, person.email),
      item('LinkedIn profile found', 15, !!person.linkedinUrl, person.linkedinUrl),
      item('Email verified', 10, !!person.email && person.emailStatus === 'verified', 'Deliverable, per Apollo'),
    ];
    return { score: breakdown.reduce((sum, b) => sum + b.points, 0), person: [person.name, title].filter(Boolean).join(', '), breakdown };
  });
  const best = scored.sort((a, b) => b.score - a.score)[0];
  return best || { score: 0, person: null, breakdown: [] };
}

module.exports = { scoreStaffing, contactScore, staffingSignals, classify, CLASSES };
